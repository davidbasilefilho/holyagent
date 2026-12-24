import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { Effect, Option, Result } from "effect"

import {
  isCaretBoundary,
  isMiseVersion,
  isPypiRange,
  parseMiseTools,
  parseNpmCliPin,
  type ReleaseGate,
} from "./dependency-pins.ts"
import {
  checkMiseLock,
  CommandError,
  execute,
  FileError,
  LockStale,
  lockPlatforms,
  main,
  manifestFiles,
  MISE_SOURCES,
  NPM_CLI_WORKFLOW,
  parseHkSchema,
  PI_PACKAGE_PINS,
  type Pin,
  PinsBehind,
  PYPI_PACKAGE_PINS,
  pypiReleaseOf,
  readReleaseGate,
  releaseOf,
  renderPiPins,
  renderPypiPins,
  renderWorkflows,
  rewriteHkSchema,
  SourceError,
  type Steps,
  type Survey,
  surveyNpmCli,
  surveyPiPackages,
  surveyPypiPackages,
  Usage,
  withoutNpmMise,
} from "./update-dependencies.ts"

const pin = (current: string, next: string): Pin => ({
  kind: "mise",
  name: "bun",
  file: "mise.toml",
  current,
  next,
})

const survey = (...pins: ReadonlyArray<Pin>): Survey => ({
  pins,
  skipped: [],
  actions: new Map(),
  mise: new Map(),
  packages: new Map(),
  piPackages: new Map(),
  pypiPackages: new Map(),
})

/**
 * Steps that read a fixed survey and count the writes asked for. `stale` is what the lock check
 * reports (a current `mise.lock` when empty); `order` lists the writes in the order they happened.
 */
const steps = (found: Survey, stale: ReadonlyArray<string> = []) => {
  const calls = { survey: 0, apply: 0 }
  const lock = { checks: 0, refreshes: 0 }
  const order: Array<string> = []
  const stand: Steps = {
    survey: () => Effect.sync(() => ((calls.survey += 1), found)),
    apply: () => Effect.sync(() => void ((calls.apply += 1), order.push("apply"))),
    checkLock: () =>
      Effect.suspend(() => {
        lock.checks += 1
        return stale.length === 0 ? Effect.void : Effect.fail(new LockStale({ problems: stale }))
      }),
    refreshLock: () => Effect.sync(() => void ((lock.refreshes += 1), order.push("refreshLock"))),
  }
  return { calls, lock, order, stand }
}

let root = ""
let logged: Array<string> = []
let failed: Array<string> = []
const restores: Array<() => void> = []

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-update-"))
  logged = []
  failed = []
  const log = spyOn(console, "log").mockImplementation((...parts: Array<unknown>) => {
    logged.push(parts.join(" "))
  })
  const error = spyOn(console, "error").mockImplementation((...parts: Array<unknown>) => {
    failed.push(parts.join(" "))
  })
  restores.push(
    () => log.mockRestore(),
    () => error.mockRestore(),
  )
})

afterEach(async () => {
  for (const restore of restores.splice(0)) restore()
  await rm(root, { recursive: true, force: true })
})

const files = () => Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: root, dot: true }))

describe("--check", () => {
  test("fails with PinsBehind, counting the pins that are behind, and writes nothing", async () => {
    const { calls, stand } = steps(survey(pin("1.0.0", "1.1.0"), pin("2.0.0", "2.0.0")))
    const error = await Effect.runPromise(Effect.flip(execute(["--check", root], stand)))
    expect(error).toBeInstanceOf(PinsBehind)
    expect((error as PinsBehind).count).toBe(1)
    expect(calls).toEqual({ survey: 1, apply: 0 })
    expect(await files()).toEqual([])
  })

  test("passes when no pin is behind and mise.lock is current", async () => {
    const { calls, lock, stand } = steps(survey(pin("1.0.0", "1.0.0")))
    await Effect.runPromise(execute(["--check", root], stand))
    expect(calls).toEqual({ survey: 1, apply: 0 })
    expect(lock).toEqual({ checks: 1, refreshes: 0 })
    expect(logged.join("\n")).toContain("mise.lock is current")
  })

  test("fails with LockStale and lists the problems when only mise.lock is behind", async () => {
    const problems = ["bun@2 is not in the lockfile", "hk@3 is not in the lockfile"]
    const { calls, lock, stand } = steps(survey(pin("1.0.0", "1.0.0")), problems)
    const error = await Effect.runPromise(Effect.flip(execute(["--check", root], stand)))
    expect(error).toBeInstanceOf(LockStale)
    expect((error as LockStale).problems).toEqual(problems)
    expect(calls).toEqual({ survey: 1, apply: 0 })
    expect(lock).toEqual({ checks: 1, refreshes: 0 })
    expect(logged).toContain("mise.lock: bun@2 is not in the lockfile")
    expect(logged).toContain("mise.lock: hk@3 is not in the lockfile")
    expect(await files()).toEqual([])
  })

  test("lists the lock problems and fails with PinsBehind when a pin is behind too", async () => {
    const { stand } = steps(survey(pin("1.0.0", "1.1.0")), ["bun@2 is not in the lockfile"])
    const error = await Effect.runPromise(Effect.flip(execute(["--check", root], stand)))
    expect(error).toBeInstanceOf(PinsBehind)
    expect(logged).toContain("mise.lock: bun@2 is not in the lockfile")
  })

  test("lets a failure of the lock check itself through, not reading it as a stale lock", async () => {
    const { stand } = steps(survey())
    const unreadable = new FileError({ file: "mise.toml", cause: "no platform" })
    const error = await Effect.runPromise(
      Effect.flip(
        execute(["--check", root], { ...stand, checkLock: () => Effect.fail(unreadable) }),
      ),
    )
    expect(error).toBe(unreadable)
  })

  test("main turns the failure into a failing exit code", async () => {
    const { stand } = steps(survey(pin("1.0.0", "1.1.0")))
    await Effect.runPromise(main(["--check", root], stand))
    const code = process.exitCode
    // The runner would otherwise end with this exit code.
    process.exitCode = 0
    expect(code).toBe(1)
    expect(failed.join("\n")).toContain("PinsBehind")
  })

  test("main turns a stale mise.lock into a failing exit code", async () => {
    const { stand } = steps(survey(pin("1.0.0", "1.0.0")), ["bun@2 is not in the lockfile"])
    await Effect.runPromise(main(["--check", root], stand))
    const code = process.exitCode
    process.exitCode = 0
    expect(code).toBe(1)
    expect(failed.join("\n")).toContain("LockStale")
  })
})

describe("--dry-run", () => {
  test("lists every pin, succeeds when pins are behind, and never applies or writes", async () => {
    const { calls, lock, stand } = steps(survey(pin("1.0.0", "1.1.0"), pin("2.0.0", "2.0.0")))
    await Effect.runPromise(execute(["--dry-run", root], stand))
    expect(calls).toEqual({ survey: 1, apply: 0 })
    expect(lock).toEqual({ checks: 0, refreshes: 0 })
    expect(logged.join("\n")).toContain("1.0.0 -> 1.1.0")
    expect(logged.join("\n")).toContain("2.0.0 -> 2.0.0")
    expect(await files()).toEqual([])
  })
})

describe("without a flag", () => {
  test("applies the survey once, then refreshes mise.lock from the mise.toml it wrote", async () => {
    const { calls, lock, order, stand } = steps(survey(pin("1.0.0", "1.1.0")))
    await Effect.runPromise(execute([root], stand))
    expect(calls).toEqual({ survey: 1, apply: 1 })
    expect(lock).toEqual({ checks: 0, refreshes: 1 })
    expect(order).toEqual(["apply", "refreshLock"])
  })

  test("refreshes mise.lock even when every pin is current, so a tool moves within its prefix", async () => {
    const { lock, stand } = steps(survey(pin("1.0.0", "1.0.0")))
    await Effect.runPromise(execute([root], stand))
    expect(lock.refreshes).toBe(1)
  })

  test("leaves mise.lock alone when applying the survey fails", async () => {
    const { lock, stand } = steps(survey(pin("1.0.0", "1.1.0")))
    const failure = new CommandError({ command: "bun update", exitCode: 1 })
    const error = await Effect.runPromise(
      Effect.flip(execute([root], { ...stand, apply: () => Effect.fail(failure) })),
    )
    expect(error).toBe(failure)
    expect(lock.refreshes).toBe(0)
  })

  test("refuses an unknown flag before it surveys anything", async () => {
    const { calls, stand } = steps(survey())
    const error = await Effect.runPromise(Effect.flip(execute(["--force", root], stand)))
    expect(error).toBeInstanceOf(Usage)
    expect(calls).toEqual({ survey: 0, apply: 0 })
  })
})

describe("manifestFiles", () => {
  test("lists the root and the workspace packages, never anything under node_modules", async () => {
    const write = (file: string, text: string) => Bun.write(join(root, file), text)
    await write("package.json", JSON.stringify({ workspaces: ["packages/*", "packages/x/*"] }))
    await write("packages/a/package.json", "{}")
    await write("packages/a/node_modules/dep/package.json", "{}")
    await write("packages/x/b/package.json", "{}")
    await write("node_modules/top/package.json", "{}")
    await write("elsewhere/package.json", "{}")
    expect(await Effect.runPromise(manifestFiles(root))).toEqual([
      "package.json",
      "packages/a/package.json",
      "packages/x/b/package.json",
    ])
  })

  test("accepts catalog-bearing workspace objects and respects exclusion globs", async () => {
    const write = (file: string, text: string) => Bun.write(join(root, file), text)
    await write(
      "package.json",
      JSON.stringify({
        workspaces: { packages: ["packages/*", "!packages/excluded"], catalog: { x: "^1.0.0" } },
      }),
    )
    await write("packages/a/package.json", "{}")
    await write("packages/excluded/package.json", "{}")
    expect(await Effect.runPromise(manifestFiles(root))).toEqual([
      "package.json",
      "packages/a/package.json",
    ])
  })
})

describe("the mise tools of this repository", () => {
  const tools = async () =>
    parseMiseTools(await Bun.file(join(import.meta.dir, "..", "mise.toml")).text())

  test("keeps the hk Pkl import on a release inside the hk version of mise.toml", async () => {
    const prefix = (await tools()).find(({ name }) => name === "hk")?.version ?? ""
    expect(isMiseVersion(prefix)).toBe(true)
    const config = await Bun.file(join(import.meta.dir, "..", "hk.pkl")).text()
    // A Pkl package URL cannot name a range, so the import is an exact release of that line.
    const release = parseHkSchema(config) ?? ""
    expect(release).toMatch(/^\d+\.\d+\.\d+$/)
    expect(config).toContain(`/download/v${release}/hk@${release}#/Config.pkl`)
    expect(release === prefix || release.startsWith(`${prefix}.`)).toBe(true)
    expect(rewriteHkSchema(config, "99.2.0")).toContain("/download/v99.2.0/hk@99.2.0#/Config.pkl")
    expect(parseHkSchema(rewriteHkSchema(config, "99.2.0"))).toBe("99.2.0")
  })

  test("have a release source for every versioned tool, so the updater moves them", async () => {
    const versioned = (await tools()).filter(({ version }) => /^\d/.test(version))
    expect(versioned.length).toBeGreaterThanOrEqual(2)
    for (const { name } of versioned) expect(MISE_SOURCES[name]).toBeDefined()
  })
})

describe("mise.lock", () => {
  const repository = join(import.meta.dir, "..")
  const miseToml = (tool: string, platforms: string) =>
    `[tools]\nnode = "${tool}"\n\n[settings]\nlockfile = true\nlockfile_platforms = ${platforms}\n\n[tasks.build]\nrun = ["a", { task = "b" }]\n`
  // `mise lock --check` reads only the lockfile, so a made-up download is enough for it.
  const lockfile = `[[tools.node]]
version = "24.0.0"
backend = "core:node"
specifiers = ["24"]

[tools.node."platforms.linux-x64"]
checksum = "sha256:${"0".repeat(64)}"
url = "https://example.invalid/node-v24.0.0-linux-x64.tar.gz"
`
  const write = (toml: string) => Bun.write(join(root, "mise.toml"), toml)

  /**
   * The stale lock `checkMiseLock` finds in a fixture of `toml` and the lockfile above, or
   * `undefined` when it is current. Mise has to trust the fixture: it is a fresh temporary folder.
   */
  const check = async (toml: string) => {
    await write(toml)
    await Bun.write(join(root, "mise.lock"), lockfile)
    const before = process.env["MISE_TRUSTED_CONFIG_PATHS"]
    process.env["MISE_TRUSTED_CONFIG_PATHS"] =
      before === undefined ? root : [before, root].join(delimiter)
    try {
      return await Effect.runPromise(
        checkMiseLock(root).pipe(
          Effect.as(undefined),
          Effect.catchTag("LockStale", Effect.succeed),
        ),
      )
    } finally {
      if (before === undefined) delete process.env["MISE_TRUSTED_CONFIG_PATHS"]
      else process.env["MISE_TRUSTED_CONFIG_PATHS"] = before
    }
  }

  test("lockPlatforms reads lockfile_platforms of [settings], whatever else mise.toml holds", async () => {
    await write(miseToml("24", '["linux-x64", "windows-x64"]'))
    expect(await Effect.runPromise(lockPlatforms(root))).toEqual(["linux-x64", "windows-x64"])
  })

  test("lockPlatforms fails with a FileError when no platform is named or the file is not TOML", async () => {
    for (const toml of [
      '[tools]\nnode = "24"\n',
      "[settings]\nlockfile = true\n",
      miseToml("24", "[]"),
      "[tools\nnode = ",
    ]) {
      await write(toml)
      expect(await Effect.runPromise(Effect.flip(lockPlatforms(root)))).toBeInstanceOf(FileError)
    }
  })

  test("the committed mise.lock is current with mise.toml, on every platform of CI", async () => {
    await Effect.runPromise(checkMiseLock(repository))
  })

  test("checkMiseLock passes for a lock that matches mise.toml", async () => {
    expect(await check(miseToml("24", '["linux-x64"]'))).toBeUndefined()
  })

  test("checkMiseLock fails with LockStale when a request has no matching locked version", async () => {
    const stale = await check(miseToml("26", '["linux-x64"]'))
    expect(stale).toBeInstanceOf(LockStale)
    expect(stale?.problems.join("\n")).toContain("node@26")
  })

  test("checkMiseLock fails with LockStale when a platform of mise.toml is not locked", async () => {
    const stale = await check(miseToml("24", '["linux-x64", "macos-arm64"]'))
    expect(stale).toBeInstanceOf(LockStale)
    expect(stale?.problems.join("\n")).toContain("macos-arm64")
  })
})

describe("releaseOf", () => {
  test("fails with a SourceError when the registry does not answer in time", async () => {
    const stalled = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) })
    try {
      const error = await Effect.runPromise(
        Effect.flip(releaseOf("left-pad", `http://127.0.0.1:${stalled.port}`, 50)),
      )
      expect(error).toBeInstanceOf(SourceError)
      expect(error.source).toBe(`http://127.0.0.1:${stalled.port}/left-pad`)
    } finally {
      await stalled.stop(true)
    }
  })
})

describe("releaseOf major cap", () => {
  /** The registry's answer for one package, with versions and a latest tag. */
  const packument = (latest: string, versions: ReadonlyArray<string>) =>
    JSON.stringify({
      "dist-tags": { latest },
      versions: Object.fromEntries(versions.map((version) => [version, {}])),
    })

  const registry = (answers: Record<string, string>) =>
    Bun.serve({
      port: 0,
      fetch: (request) => {
        const answer = answers[new URL(request.url).pathname.slice(1)]
        return answer === undefined ? new Response("", { status: 404 }) : new Response(answer)
      },
    })

  test("a capped package moves to the newest release within the capped line, not the newer line", async () => {
    // solid-js is capped at major 1: even though latest is 2.0.0, the newest 1.x is selected.
    const server = registry({
      "solid-js": packument("2.0.0", ["1.9.18", "1.9.19", "2.0.0"]),
    })
    try {
      const release = await Effect.runPromise(
        releaseOf("solid-js", `http://127.0.0.1:${server.port}`),
      )
      expect(release).toBe("1.9.19")
    } finally {
      await server.stop(true)
    }
  })

  test("an uncapped package still moves to the newest release at or below latest", async () => {
    const server = registry({
      effect: packument("4.2.0", ["4.1.0", "4.2.0", "5.0.0-rc.1"]),
    })
    try {
      const release = await Effect.runPromise(
        releaseOf("effect", `http://127.0.0.1:${server.port}`),
      )
      expect(release).toBe("4.2.0")
    } finally {
      await server.stop(true)
    }
  })
})

describe("the release-age gate", () => {
  const DAY = 86_400_000
  const NOW = Date.UTC(2026, 11, 14, 12)
  const ago = (ms: number) => new Date(NOW - ms).toISOString()
  const gate = (excludes: ReadonlyArray<string> = []): ReleaseGate => ({
    minimumAgeMs: DAY,
    excludes,
    now: NOW,
  })

  /** A packument with `time`, where `time` is the publish date by version, as the registry sends it. */
  const packument = (latest: string, time: unknown, versions: ReadonlyArray<string>) =>
    JSON.stringify({
      "dist-tags": { latest },
      versions: Object.fromEntries(versions.map((version) => [version, {}])),
      ...(time === undefined ? {} : { time }),
    })

  const serve = (answer: string) => Bun.serve({ port: 0, fetch: () => new Response(answer) })

  const pick = async (
    name: string,
    answer: string,
    gated: ReleaseGate = gate(),
  ): Promise<string> => {
    const server = serve(answer)
    try {
      return await Effect.runPromise(
        releaseOf(name, `http://127.0.0.1:${server.port}`, 5000, gated),
      )
    } finally {
      await server.stop(true)
    }
  }

  const FRESH = packument("1.2.0", { "1.1.0": ago(3 * DAY), "1.2.0": ago(DAY / 2) }, [
    "1.1.0",
    "1.2.0",
  ])

  test("skips a release younger than the gate, even when it is the latest tag", async () => {
    expect(await pick("pkg", FRESH)).toBe("1.1.0")
  })

  test("takes a release that is exactly as old as the gate", async () => {
    const exact = packument("1.2.0", { "1.1.0": ago(3 * DAY), "1.2.0": ago(DAY) }, [
      "1.1.0",
      "1.2.0",
    ])
    expect(await pick("pkg", exact)).toBe("1.2.0")
  })

  test("an excluded package takes the young release anyway", async () => {
    expect(await pick("pkg", FRESH, gate(["pkg"]))).toBe("1.2.0")
  })

  test("a version-only exclusion exempts that version and no other", async () => {
    const two = packument(
      "1.3.0",
      { "1.1.0": ago(3 * DAY), "1.2.0": ago(DAY / 4), "1.3.0": ago(DAY / 2) },
      ["1.1.0", "1.2.0", "1.3.0"],
    )
    expect(await pick("pkg", two, gate(["pkg@1.2.0"]))).toBe("1.2.0")
    expect(await pick("pkg", two, gate(["@scope/pkg@1.2.0"]))).toBe("1.1.0")
    expect(await pick("@scope/pkg", two, gate(["@scope/pkg@1.0.0 || 1.3.0"]))).toBe("1.3.0")
  })

  test("a package without a time field passes, as in Bun", async () => {
    expect(await pick("pkg", packument("1.2.0", undefined, ["1.1.0", "1.2.0"]))).toBe("1.2.0")
  })

  test("a version missing from time passes, one with a malformed time is refused", async () => {
    const versions = ["1.1.0", "1.2.0", "1.3.0"]
    const missing = packument("1.3.0", { "1.1.0": ago(3 * DAY), "1.2.0": ago(2 * DAY) }, versions)
    expect(await pick("pkg", missing)).toBe("1.3.0")
    for (const bad of ["not a date", "", 1_700_000_000, null, { at: "now" }]) {
      const malformed = packument("1.3.0", { "1.2.0": ago(2 * DAY), "1.3.0": bad }, versions)
      expect(await pick("pkg", malformed)).toBe("1.2.0")
    }
  })

  test("a time that is not a map leaves every version without a date", async () => {
    expect(await pick("pkg", packument("1.2.0", "yesterday", ["1.1.0", "1.2.0"]))).toBe("1.2.0")
  })

  test("fails with a SourceError when no release passes the gate", async () => {
    const server = serve(packument("1.0.0", { "1.0.0": ago(DAY / 2) }, ["1.0.0"]))
    try {
      const error = await Effect.runPromise(
        Effect.flip(releaseOf("pkg", `http://127.0.0.1:${server.port}`, 5000, gate())),
      )
      expect(error).toBeInstanceOf(SourceError)
    } finally {
      await server.stop(true)
    }
  })

  describe("read from bunfig.toml", () => {
    const bunfig = (text: string) => Bun.write(join(root, "bunfig.toml"), text)

    test("takes the age in seconds and the excludes from the [install] table", async () => {
      await bunfig(
        `[install]\nminimumReleaseAge = 86400\nminimumReleaseAgeExcludes = ["a", "@b/c"]\n\n[test]\npreload = []\n`,
      )
      expect(await Effect.runPromise(readReleaseGate(root, NOW))).toEqual({
        minimumAgeMs: DAY,
        excludes: ["a", "@b/c"],
        now: NOW,
      })
    })

    test("leaves the gate off without a file or without an age", async () => {
      expect((await Effect.runPromise(readReleaseGate(root, NOW))).minimumAgeMs).toBe(0)
      await bunfig(`[test]\npreload = []\n`)
      expect(await Effect.runPromise(readReleaseGate(root, NOW))).toEqual({
        minimumAgeMs: 0,
        excludes: [],
        now: NOW,
      })
    })

    test("fails with a FileError on a file that is not valid TOML or has a wrong type", async () => {
      await bunfig("[install\n")
      expect(await Effect.runPromise(Effect.flip(readReleaseGate(root, NOW)))).toBeInstanceOf(
        FileError,
      )
      await bunfig(`[install]\nminimumReleaseAge = "a day"\n`)
      expect(await Effect.runPromise(Effect.flip(readReleaseGate(root, NOW)))).toBeInstanceOf(
        FileError,
      )
    })

    test("steers the Pi pins: a young release is skipped unless its package is excluded", async () => {
      const now = Date.now()
      const young = new Date(now - 3_600_000).toISOString()
      const old = new Date(now - 3 * DAY).toISOString()
      const answers = {
        "pi-web-kit": packument("0.6.0", { "0.5.0": old, "0.6.0": young }, ["0.5.0", "0.6.0"]),
        "@scope%2Fext": packument("1.3.0", { "1.2.0": old, "1.3.0": young }, ["1.2.0", "1.3.0"]),
      }
      await Bun.write(
        join(root, PI_PACKAGE_PINS),
        JSON.stringify({ "pi-web-kit": "^0.4.0", "@scope/ext": "^1.0.0" }),
      )
      const server = Bun.serve({
        port: 0,
        fetch: (request) =>
          new Response(answers[new URL(request.url).pathname.slice(1) as keyof typeof answers]),
      })
      try {
        await bunfig(
          `[install]\nminimumReleaseAge = 86400\nminimumReleaseAgeExcludes = ["@scope/ext"]\n`,
        )
        const { latest } = await Effect.runPromise(
          surveyPiPackages(root, `http://127.0.0.1:${server.port}`),
        )
        // pi-web-kit 0.6.0 is a few hours old, so the newest release that passes is 0.5.0; the
        // excluded @scope/ext takes 1.3.0 although it is as young.
        expect(Object.fromEntries(latest)).toEqual({
          "pi-web-kit": "^0.5.0",
          "@scope/ext": "^1.0.0",
        })
      } finally {
        await server.stop(true)
      }
    })
  })

  test("the repository's bunfig.toml gates at one day and excludes every @earendil-works package", async () => {
    const repository = join(import.meta.dir, "..")
    const found = await Effect.runPromise(readReleaseGate(repository, NOW))
    expect(found.minimumAgeMs).toBe(DAY)
    const locked = new Set(
      (await Bun.file(join(repository, "bun.lock")).text())
        .match(/"@earendil-works\/[a-z-]+"(?=: \[)/g)
        ?.map((quoted) => quoted.slice(1, -1)),
    )
    expect(locked.size).toBeGreaterThan(0)
    expect([...locked].filter((name) => !found.excludes.includes(name))).toEqual([])
  })
})

describe("Pi package pins", () => {
  const write = (file: string, text: string) => Bun.write(join(root, file), text)

  /** The registry's answer for one package: its versions, with `latest` and some deprecated. */
  const packument = (latest: string, versions: ReadonlyArray<string>, deprecated: string[] = []) =>
    JSON.stringify({
      "dist-tags": { latest },
      versions: Object.fromEntries(
        versions.map((version) => [
          version,
          deprecated.includes(version) ? { deprecated: "do not use" } : {},
        ]),
      ),
    })

  /** A registry serving fixtures by package path; the scoped name's slash is escaped as %2F. */
  const registry = (answers: Record<string, string>) =>
    Bun.serve({
      port: 0,
      fetch: (request) => {
        const answer = answers[new URL(request.url).pathname.slice(1)]
        return answer === undefined ? new Response("", { status: 404 }) : new Response(answer)
      },
    })

  const FIXTURE = {
    "pi-web-kit": packument("0.6.0", ["0.5.0", "0.6.0", "0.7.0-rc.1", "0.7.0"]),
    "@scope%2Fext": packument("1.3.0", ["1.2.0", "1.3.0", "1.4.0", "1.3.1"], ["1.3.1"]),
    "old-line": packument("1.0.0", ["1.0.0", "2.0.0"]),
    "exact-old": packument("0.4.2", ["0.4.0", "0.4.2"]),
  }

  const seed = () =>
    write(
      PI_PACKAGE_PINS,
      JSON.stringify({
        "pi-web-kit": "^0.5.0",
        "@scope/ext": "^1.0.0",
        "old-line": "^3.0.0",
        "exact-old": "0.4.0",
      }),
    )

  test("moves each range to the line of the newest stable, non-deprecated release at or below latest", async () => {
    await seed()
    const server = registry(FIXTURE)
    try {
      const { pins, latest } = await Effect.runPromise(
        surveyPiPackages(root, `http://127.0.0.1:${server.port}`),
      )
      expect(pins.map(({ kind, name, current, next }) => ({ kind, name, current, next }))).toEqual([
        { kind: "pi", name: "pi-web-kit", current: "^0.5.0", next: "^0.6.0" },
        // 1.4.0 is above latest and 1.3.1 is deprecated: the range stays on its line.
        { kind: "pi", name: "@scope/ext", current: "^1.0.0", next: "^1.0.0" },
        // The registry's latest is behind the range: the range stays.
        { kind: "pi", name: "old-line", current: "^3.0.0", next: "^3.0.0" },
        // An exact version of an older table becomes the range of its line.
        { kind: "pi", name: "exact-old", current: "0.4.0", next: "^0.4.0" },
      ])
      expect(Object.fromEntries(latest)).toEqual({
        "pi-web-kit": "^0.6.0",
        "@scope/ext": "^1.0.0",
        "old-line": "^3.0.0",
        "exact-old": "^0.4.0",
      })
      expect(pins.every(({ file }) => file === PI_PACKAGE_PINS)).toBe(true)
    } finally {
      await server.stop(true)
    }
  })

  test("--check fails when a Pi pin is behind and passes once it is current", async () => {
    await seed()
    const server = registry(FIXTURE)
    try {
      const found = await Effect.runPromise(
        surveyPiPackages(root, `http://127.0.0.1:${server.port}`),
      )
      const behind = survey(...found.pins)
      const error = await Effect.runPromise(
        Effect.flip(execute(["--check", root], steps(behind).stand)),
      )
      expect(error).toBeInstanceOf(PinsBehind)
      expect((error as PinsBehind).count).toBe(2)
      expect(logged.join("\n")).toContain("pi-web-kit")

      const current = survey(...found.pins.map((pin) => ({ ...pin, current: pin.next })))
      await Effect.runPromise(execute(["--check", root], steps(current).stand))
    } finally {
      await server.stop(true)
    }
  })

  test("a package the registry does not know fails the survey", async () => {
    await seed()
    const server = registry({})
    try {
      const error = await Effect.runPromise(
        Effect.flip(surveyPiPackages(root, `http://127.0.0.1:${server.port}`)),
      )
      expect(error).toBeInstanceOf(SourceError)
    } finally {
      await server.stop(true)
    }
  })

  test("a pin file that is not a table of strings fails with a FileError", async () => {
    await write(PI_PACKAGE_PINS, JSON.stringify({ "pi-web-kit": 5 }))
    const error = await Effect.runPromise(Effect.flip(surveyPiPackages(root, "http://127.0.0.1:1")))
    expect(error._tag).toBe("FileError")
  })

  test("renders the moved ranges into the file text, in the file's key order", async () => {
    await seed()
    const text = await Effect.runPromise(
      renderPiPins(
        root,
        new Map([
          ["@scope/ext", "^2.0.0"],
          ["pi-web-kit", "^0.6.0"],
        ]),
      ),
    )
    expect(JSON.parse(text)).toEqual({
      "pi-web-kit": "^0.6.0",
      "@scope/ext": "^2.0.0",
      "old-line": "^3.0.0",
      "exact-old": "0.4.0",
    })
    expect(Object.keys(JSON.parse(text) as object)).toEqual([
      "pi-web-kit",
      "@scope/ext",
      "old-line",
      "exact-old",
    ])
    expect(text.endsWith("}\n")).toBe(true)
  })

  test("the repository's own table holds minimum versions in the form the updater writes", async () => {
    const repository = join(import.meta.dir, "..")
    const text = await Bun.file(join(repository, PI_PACKAGE_PINS)).text()
    for (const range of Object.values(JSON.parse(text) as Record<string, string>))
      expect(isCaretBoundary(range)).toBe(true)
    expect(await Effect.runPromise(renderPiPins(repository, new Map()))).toBe(text)
  })
})

describe("PyPI package pins", () => {
  const write = (file: string, text: string) => Bun.write(join(root, file), text)

  /** The JSON API's answer for one project: each version with its files, some yanked. */
  const project = (releases: Record<string, ReadonlyArray<boolean>>) =>
    JSON.stringify({
      info: { name: "browser-use", version: "1.2.0" },
      urls: [],
      releases: Object.fromEntries(
        Object.entries(releases).map(([version, yanked]) => [
          version,
          yanked.map((flag) => ({ filename: `${version}.whl`, yanked: flag })),
        ]),
      ),
    })

  /** An index serving fixtures by project; the path is `/pypi/<name>/json`. */
  const index = (answers: Record<string, string>) =>
    Bun.serve({
      port: 0,
      fetch: (request) => {
        const answer = answers[new URL(request.url).pathname]
        return answer === undefined ? new Response("", { status: 404 }) : new Response(answer)
      },
    })

  const FIXTURE = {
    "/pypi/browser-use/json": project({
      "1.0.0": [false],
      "1.1.0": [false],
      "1.2.0": [true],
      "1.3.0rc1": [false],
      "1.2.1.post1": [false],
      "2.0.0.dev4": [false],
      "2.1.0": [false],
    }),
    "/pypi/old-line/json": project({ "1.0.0": [false], "2.0.0": [false] }),
    "/pypi/exact-old/json": project({ "1.0.0": [false], "1.2.0": [false] }),
  }

  const seed = () =>
    write(
      PYPI_PACKAGE_PINS,
      JSON.stringify({
        "browser-use": ">=1.0.0,<2.0.0",
        "old-line": ">=3.0.0,<4.0.0",
        "exact-old": "1.0.0",
      }),
    )

  test("the repository's table holds minimum versions in the form the updater writes", async () => {
    const repository = join(import.meta.dir, "..")
    const text = await Bun.file(join(repository, PYPI_PACKAGE_PINS)).text()
    const range = expect.stringMatching(/^>=\d+\.\d+\.\d+,<\d+\.\d+\.\d+$/)
    expect(JSON.parse(text)).toEqual({ "browser-use": range, "minimax-coding-plan-mcp": range })
    for (const value of Object.values(JSON.parse(text) as Record<string, string>))
      expect(isPypiRange(value)).toBe(true)
    expect(await Effect.runPromise(renderPypiPins(repository, new Map()))).toBe(text)
  })

  test("moves each range to the line of the newest stable release that is not yanked, never down", async () => {
    await seed()
    const server = index(FIXTURE)
    try {
      const { pins, latest } = await Effect.runPromise(
        surveyPypiPackages(root, `http://127.0.0.1:${server.port}`),
      )
      expect(pins.map(({ kind, name, current, next }) => ({ kind, name, current, next }))).toEqual([
        // 1.2.0 is yanked; 1.3.0rc1, 1.2.1.post1 and 2.0.0.dev4 are not stable; 2.1.0 is.
        {
          kind: "pypi",
          name: "browser-use",
          current: ">=1.0.0,<2.0.0",
          next: ">=2.0.0,<3.0.0",
        },
        // The newest release is on an older line than the range: the range stays.
        { kind: "pypi", name: "old-line", current: ">=3.0.0,<4.0.0", next: ">=3.0.0,<4.0.0" },
        // An exact version of an older table becomes the range of its line.
        { kind: "pypi", name: "exact-old", current: "1.0.0", next: ">=1.0.0,<2.0.0" },
      ])
      expect(Object.fromEntries(latest)).toEqual({
        "browser-use": ">=2.0.0,<3.0.0",
        "old-line": ">=3.0.0,<4.0.0",
        "exact-old": ">=1.0.0,<2.0.0",
      })
      expect(pins.every(({ file }) => file === PYPI_PACKAGE_PINS)).toBe(true)
    } finally {
      await server.stop(true)
    }
  })

  test("--check fails when a PyPI pin is behind and passes once it is current", async () => {
    await seed()
    const server = index(FIXTURE)
    try {
      const found = await Effect.runPromise(
        surveyPypiPackages(root, `http://127.0.0.1:${server.port}`),
      )
      const error = await Effect.runPromise(
        Effect.flip(execute(["--check", root], steps(survey(...found.pins)).stand)),
      )
      expect(error).toBeInstanceOf(PinsBehind)
      expect((error as PinsBehind).count).toBe(2)
      expect(logged.join("\n")).toContain("browser-use")

      const current = survey(...found.pins.map((pin) => ({ ...pin, current: pin.next })))
      await Effect.runPromise(execute(["--check", root], steps(current).stand))
    } finally {
      await server.stop(true)
    }
  })

  test("a project with no stable, installable release fails the survey", async () => {
    const server = index({
      "/pypi/browser-use/json": project({ "1.0.0": [true], "1.1.0rc1": [false] }),
    })
    try {
      const error = await Effect.runPromise(
        Effect.flip(pypiReleaseOf("browser-use", `http://127.0.0.1:${server.port}`)),
      )
      expect(error).toBeInstanceOf(SourceError)
      expect(error.message).toContain("no stable release that is not yanked")
    } finally {
      await server.stop(true)
    }
  })

  test("an unknown project, an answer of another shape and a stalled index fail with a SourceError", async () => {
    const server = index({ "/pypi/odd/json": JSON.stringify({ releases: [] }) })
    const stalled = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) })
    try {
      const base = `http://127.0.0.1:${server.port}`
      expect(await Effect.runPromise(Effect.flip(pypiReleaseOf("missing", base)))).toBeInstanceOf(
        SourceError,
      )
      expect(await Effect.runPromise(Effect.flip(pypiReleaseOf("odd", base)))).toBeInstanceOf(
        SourceError,
      )
      expect(
        await Effect.runPromise(
          Effect.flip(pypiReleaseOf("browser-use", `http://127.0.0.1:${stalled.port}`, 50)),
        ),
      ).toBeInstanceOf(SourceError)
    } finally {
      await server.stop(true)
      await stalled.stop(true)
    }
  })

  test("a pin file that is not a table of strings fails with a FileError", async () => {
    await write(PYPI_PACKAGE_PINS, JSON.stringify({ "browser-use": 1 }))
    const error = await Effect.runPromise(
      Effect.flip(surveyPypiPackages(root, "http://127.0.0.1:1")),
    )
    expect(error._tag).toBe("FileError")
  })

  test("renders the moved ranges into the file text, keeping the key order", async () => {
    await seed()
    const text = await Effect.runPromise(
      renderPypiPins(root, new Map([["browser-use", ">=2.0.0,<3.0.0"]])),
    )
    expect(JSON.parse(text)).toEqual({
      "browser-use": ">=2.0.0,<3.0.0",
      "old-line": ">=3.0.0,<4.0.0",
      "exact-old": "1.0.0",
    })
    expect(Object.keys(JSON.parse(text) as object)).toEqual([
      "browser-use",
      "old-line",
      "exact-old",
    ])
    expect(text.endsWith("}\n")).toBe(true)
  })
})

describe("the npm CLI of the preview workflow", () => {
  const OLD = `${"A".repeat(86)}==`
  const NEW = `${"B".repeat(86)}==`
  const workflow = (version: string, sha512: string) => `      - name: Verify the npm CLI
        env:
          NPM_CLI_VERSION: ${version}
          NPM_CLI_SHA512: ${sha512}
        run: echo "$NPM_CLI_VERSION"
      - uses: actions/checkout@${"a".repeat(40)} # v1.0.0
`
  const seed = (text: string) => Bun.write(join(root, NPM_CLI_WORKFLOW), text)

  /** A registry whose newest npm is `latest`, published with `integrity`. */
  const registry = (latest: string, integrity: string) =>
    Bun.serve({
      port: 0,
      fetch: (request) => {
        const { pathname } = new URL(request.url)
        if (pathname === "/npm")
          return Response.json({
            "dist-tags": { latest },
            versions: { "11.21.0": {}, [latest]: {} },
          })
        return pathname === `/npm/${latest}`
          ? Response.json({ version: latest, dist: { integrity } })
          : new Response("", { status: 404 })
      },
    })

  const look = async (latest: string, integrity: string) => {
    const server = registry(latest, integrity)
    try {
      return await Effect.runPromise(
        surveyNpmCli(root, `http://127.0.0.1:${server.port}`).pipe(Effect.result),
      )
    } finally {
      await server.stop(true)
    }
  }

  test("moves the version and its checksum together, and leaves the rest of the workflow", async () => {
    await seed(workflow("11.21.0", OLD))
    const { pin, next } = Result.getOrThrow(await look("12.2.3", `sha512-${NEW}`))
    expect(pin).toEqual({
      kind: "npm",
      name: "npm CLI",
      file: NPM_CLI_WORKFLOW,
      current: "11.21.0",
      next: "12.2.3",
    })
    const rendered = await Effect.runPromise(
      renderWorkflows(root, { ...survey(pin), npmCli: next }),
    )
    expect(rendered).toEqual([[NPM_CLI_WORKFLOW, workflow("12.2.3", NEW)]])
  })

  test("keeps the version and the checksum when the registry has nothing newer", async () => {
    await seed(workflow("12.2.3", OLD))
    expect(Result.getOrThrow(await look("12.2.3", `sha512-${NEW}`)).next).toEqual({
      version: "12.2.3",
      sha512: OLD,
    })
    await seed(workflow("13.0.0", OLD))
    expect(Result.getOrThrow(await look("12.2.3", `sha512-${NEW}`)).next.version).toBe("13.0.0")
  })

  test("fails on a release without a sha512, so a version never moves without its checksum", async () => {
    await seed(workflow("11.21.0", OLD))
    const error = Result.getFailure(await look("12.2.3", "sha1-abc"))
    expect(Option.getOrThrow(error)).toBeInstanceOf(SourceError)
  })

  test("fails when the workflow has no version beside its checksum", async () => {
    await seed("        run: echo npm\n")
    const error = Result.getFailure(await look("12.2.3", `sha512-${NEW}`))
    expect(Option.getOrThrow(error)).toBeInstanceOf(FileError)
  })

  test("the repository's workflow names the version and the checksum once, where the updater reads them", async () => {
    const text = await Bun.file(join(import.meta.dir, "..", NPM_CLI_WORKFLOW)).text()
    const pin = parseNpmCliPin(text)
    expect(pin).toBeDefined()
    expect(text.split(pin?.version ?? "").length).toBe(2)
    expect(text.split(pin?.sha512 ?? "").length).toBe(2)
  })
})

describe("the native mise toolchain", () => {
  test("removes the unsupported npm wrapper through the updater without dropping other dependencies", () => {
    const original = {
      devDependencies: { mise: "^2026.0.0", oxlint: "^1.0.0" },
      trustedDependencies: ["mise", "eslint-plugin-jsdoc"],
      private: true,
    }
    expect(withoutNpmMise(original)).toEqual({
      devDependencies: { oxlint: "^1.0.0" },
      trustedDependencies: ["eslint-plugin-jsdoc"],
      private: true,
    })
    expect(original.devDependencies.mise).toBe("^2026.0.0")
    expect(withoutNpmMise(withoutNpmMise(original))).toEqual(withoutNpmMise(original))
  })
})

describe("workspace-only lock refresh", () => {
  test("adds a workspace without changing locked external packages", async () => {
    const repository = join(import.meta.dir, "..")
    for (const file of [
      "package.json",
      "bun.lock",
      "packages/core/package.json",
      "packages/designbench-app/package.json",
      "packages/runtime/package.json",
      "packages/integrations/claude/package.json",
      "packages/integrations/pi/package.json",
    ]) {
      await Bun.write(join(root, file), Bun.file(join(repository, file)))
    }
    await Bun.write(
      join(root, "packages/new-fixture/package.json"),
      JSON.stringify({ name: "@holyagent/new-fixture", version: "0.3.4", private: true }),
    )
    const before = Bun.JSONC.parse(await Bun.file(join(root, "bun.lock")).text()) as {
      packages: Record<string, unknown>
    }
    await Effect.runPromise(execute(["--workspace-lock-only", root]))
    const after = Bun.JSONC.parse(await Bun.file(join(root, "bun.lock")).text()) as {
      packages: Record<string, unknown>
      workspaces: Record<string, unknown>
    }
    expect(after.workspaces["packages/new-fixture"]).toBeDefined()
    const external = (packages: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(packages).filter(([name]) => !name.startsWith("@holyagent/")),
      )
    expect(external(after.packages)).toEqual(external(before.packages))
  })
})
