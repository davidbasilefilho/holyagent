import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { PLUGIN_VERSION_FILE } from "../packages/core/src/setup/plugin-copy.ts"
import { SKILL_CATEGORIES } from "../packages/runtime/src/instructions/skills.ts"
import {
  type BumpKind,
  bumpVersion,
  bumpVersions,
  compareVersions,
  formatVersion,
  InvalidVersion,
  LOCKFILE,
  ManifestError,
  parseVersion,
  syncVersions,
  VERSION_COPIES,
  VERSION_SOURCE,
} from "./bump-version.ts"

const repository = join(import.meta.dir, "..")
/** The version file of the built Claude Code plugin, whose manifest names none. */
const CLAUDE_VERSION = `packages/integrations/claude/dist/holyagent/${PLUGIN_VERSION_FILE}`
/**
 * The Pi package that holds the standalone skills, which the Pi build writes as a sibling of the
 * main package's `dist`.
 */
const PI_STANDALONE_MANIFEST = "packages/integrations/pi/dist-standalone/package.json"
/**
 * The versions of every Codex plugin manifest (the HolyAgent plugin and each category plugin) that
 * the sources below `root` generate, which read the root package.json when they load, so a fresh
 * process shows the version a bump left.
 */
const codexManifestVersions = async (root: string): Promise<ReadonlyArray<string>> => {
  const printed = await $`${process.execPath} -e ${`
    const { codexMarketplaceFiles } = await import(${JSON.stringify(join(root, "packages/runtime/src/setup/codex/assets.ts"))})
    const versions = codexMarketplaceFiles().filter(({ path }) => path.endsWith(".codex-plugin/plugin.json")).map(({ content }) => JSON.parse(content).version)
    console.log(JSON.stringify(versions))
  `}`
    .cwd(root)
    .quiet()
  return JSON.parse(printed.text()) as ReadonlyArray<string>
}
const readJson = async <T>(file: string): Promise<T> =>
  (await Bun.file(join(repository, file)).json()) as T
interface Versioned {
  readonly version: string
}
/**
 * The versions in the two manifests of each published Codex plugin below `root`, the portable
 * `plugin.json` and the `.codex-plugin/plugin.json` overlay, which the Codex build writes from the
 * root package.json.
 */
const publishedCodexVersions = async (root: string): Promise<ReadonlyArray<string>> =>
  Promise.all(
    SKILL_CATEGORIES.flatMap(({ name }) =>
      ["plugin.json", ".codex-plugin/plugin.json"].map(
        async (file) =>
          (
            (await Bun.file(
              join(root, `packages/integrations/codex/dist/${name}`, file),
            ).json()) as Versioned
          ).version,
      ),
    ),
  )

const bump = (input: string, kind: BumpKind) =>
  Effect.runSync(
    parseVersion(input).pipe(Effect.map((version) => formatVersion(bumpVersion(version, kind)))),
  )

describe("bumpVersion", () => {
  test.each([
    ["0.1.0", "minor", "0.2.0"],
    ["0.1.0", "patch", "0.1.1"],
    ["0.3.2-1", "patch", "0.3.3"],
    ["0.3.2-1", "minor", "0.4.0"],
    ["0.9.9", "minor", "0.10.0"],
    ["0.0.9", "patch", "0.0.10"],
  ] as const)("%s bumped by %s is %s", (from, kind, to) => {
    expect(bump(from, kind)).toBe(to)
  })

  test.each([
    "",
    "1.2.3",
    "0.1",
    "0.1.0.0",
    "0.1.0-",
    "0.1.0-0",
    "0.1.0-1-2",
    "0.1.0-beta",
    "0.01.0",
    "0.1.0-01",
    "v0.1.0",
    "0.1.0\n",
  ])("rejects %j with InvalidVersion", (input) => {
    const error = Effect.runSync(Effect.flip(parseVersion(input)))
    expect(error).toBeInstanceOf(InvalidVersion)
    expect(error.input).toBe(input)
  })
})

describe("compareVersions", () => {
  const sign = (a: string, b: string) =>
    Math.sign(
      Effect.runSync(
        Effect.all([parseVersion(a), parseVersion(b)]).pipe(
          Effect.map(([x, y]) => compareVersions(x, y)),
        ),
      ),
    )

  test.each([
    ["0.2.1", "0.2.0", 1],
    ["0.3.0", "0.2.9", 1],
    ["0.10.0", "0.9.0", 1],
    ["0.2.10", "0.2.9", 1],
    ["0.2.1", "0.2.1", 0],
    ["0.2.1-3", "0.2.1", 0],
    ["0.2.0", "0.2.1", -1],
    ["0.2.9", "0.3.0", -1],
  ] as const)("%s compared with %s is %d", (a, b, expected) => {
    expect(sign(a, b)).toBe(expected)
  })
})

/** A lockfile in Bun's style: a root workspace without a version, two with, and a package entry. */
const lockfile = (version: string) => `{
  "lockfileVersion": 2,
  "workspaces": {
    "": {
      "name": "root",
      "devDependencies": {
        "effect": "^4.0.0",
      },
    },
    "packages/integrations/claude": {
      "name": "@scope/claude",
      "version": "${version}",
      "dependencies": {
        "effect": "^4.0.0",
      },
    },
    "packages/runtime": {
      "name": "@scope/runtime",
      "version": "${version}",
    },
  },
  "packages": {
    "effect": ["effect@4.0.4", "", {}, "sha512-x"],
  },
}
`

/** Manifest text in the repository's style, with fields before and after `version`. */
const manifest = (file: string, version: string) =>
  `${JSON.stringify(
    { name: file, version, description: "kept", scripts: { build: "x" }, license: "MIT" },
    null,
    2,
  )}\n`

let root = ""
const read = (file: string) => readFileSync(join(root, file), "utf8")
const write = (file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), text)
}
const FILES = [VERSION_SOURCE, ...VERSION_COPIES, LOCKFILE]
const state = () => FILES.map(read)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "holyagent-bump-"))
  write(VERSION_SOURCE, manifest(VERSION_SOURCE, "0.3.2-1"))
  for (const file of VERSION_COPIES) write(file, manifest(file, "0.3.2-1"))
  write(LOCKFILE, lockfile("0.3.2-1"))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe("bumpVersions", () => {
  test.each([
    ["minor", "0.4.0"],
    ["patch", "0.3.3"],
  ] as const)("a %s bump writes %s to the source only", async (kind, to) => {
    const before = state()
    expect(await Effect.runPromise(bumpVersions(root, kind))).toEqual({ from: "0.3.2-1", to })
    expect(read(VERSION_SOURCE)).toBe(
      before[0]!.replace(`"version": "0.3.2-1"`, `"version": "${to}"`),
    )
    expect(state().slice(1)).toEqual(before.slice(1))
  })

  test.each([
    ["is missing", undefined],
    ["has no version", `{ "name": "x" }\n`],
    ["has a non-string version", `{ "version": 1 }\n`],
    ["is not JSON", "nope"],
  ])("fails with ManifestError when the source %s", async (_name, text) => {
    if (text === undefined) rmSync(join(root, VERSION_SOURCE))
    else write(VERSION_SOURCE, text)
    const error = await Effect.runPromise(Effect.flip(bumpVersions(root, "patch")))
    expect(error).toBeInstanceOf(ManifestError)
    expect(error.message).toContain(VERSION_SOURCE)
  })
})

describe("syncVersions", () => {
  test("writes the source version to every copy and workspace entry and nothing else", async () => {
    write(VERSION_SOURCE, manifest(VERSION_SOURCE, "0.4.0"))
    const before = state()
    expect(await Effect.runPromise(syncVersions(root))).toBe("0.4.0")
    VERSION_COPIES.forEach((file, index) => {
      expect(read(file)).toBe(
        before[index + 1]!.replace(`"version": "0.3.2-1"`, `"version": "0.4.0"`),
      )
    })
    expect(read(VERSION_SOURCE)).toBe(before[0]!)
    expect(read(LOCKFILE)).toBe(lockfile("0.4.0"))
  })

  test("rewrites the repository's own manifests keeping their formatting", async () => {
    for (const file of FILES) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      cpSync(join(repository, file), join(root, file))
    }
    const before = state()
    const { to } = await Effect.runPromise(bumpVersions(root, "minor"))
    await Effect.runPromise(syncVersions(root))
    const after = state()
    const from = (await readJson<Versioned>(VERSION_SOURCE)).version
    before.forEach((text, index) => {
      expect(after[index]).toBe(
        text.replace(new RegExp(`("version": ")${from}(")`, "g"), `$1${to}$2`),
      )
    })
  })

  test("fails with InvalidVersion and writes nothing when the source is malformed", async () => {
    write(VERSION_SOURCE, manifest(VERSION_SOURCE, "1.0"))
    const before = state()
    const error = await Effect.runPromise(Effect.flip(syncVersions(root)))
    expect(error).toBeInstanceOf(InvalidVersion)
    expect(state()).toEqual(before)
  })

  test("fails with ManifestError naming a copy that is missing, writing nothing", async () => {
    write(VERSION_SOURCE, manifest(VERSION_SOURCE, "0.4.0"))
    rmSync(join(root, "packages/integrations/claude/package.json"))
    const written = [VERSION_SOURCE, "packages/runtime/package.json", LOCKFILE]
    const before = written.map(read)
    const error = await Effect.runPromise(Effect.flip(syncVersions(root)))
    expect(error).toBeInstanceOf(ManifestError)
    expect(error.message).toContain("packages/integrations/claude/package.json")
    expect(written.map(read)).toEqual(before)
  })

  test("syncs a lockfile with CRLF line endings, keeping them", async () => {
    write(VERSION_SOURCE, manifest(VERSION_SOURCE, "0.4.0"))
    write(LOCKFILE, lockfile("0.3.2-1").replaceAll("\n", "\r\n"))
    await Effect.runPromise(syncVersions(root))
    expect(read(LOCKFILE)).toBe(lockfile("0.4.0").replaceAll("\n", "\r\n"))
  })

  test.each([
    ["is missing", undefined],
    ["has no workspace version", `{ "workspaces": { "": { "name": "root" } } }\n`],
  ])("fails with ManifestError and writes nothing when bun.lock %s", async (_name, text) => {
    write(VERSION_SOURCE, manifest(VERSION_SOURCE, "0.4.0"))
    if (text === undefined) rmSync(join(root, LOCKFILE))
    else write(LOCKFILE, text)
    const before = [VERSION_SOURCE, ...VERSION_COPIES].map(read)
    const error = await Effect.runPromise(Effect.flip(syncVersions(root)))
    expect(error).toBeInstanceOf(ManifestError)
    expect(error.message).toContain(LOCKFILE)
    expect([VERSION_SOURCE, ...VERSION_COPIES].map(read)).toEqual(before)
  })
})

describe("the command line", () => {
  const run = async (...args: string[]) => {
    const result = await $`${process.execPath} ${join(import.meta.dir, "bump-version.ts")} ${args}`
      .nothrow()
      .quiet()
    return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() }
  }

  test("a bump prints the old and new version, exits 0 and edits only the source", async () => {
    const { code, out } = await run("patch", root)
    expect(code).toBe(0)
    expect(out.trim()).toBe("0.3.2-1 -> 0.3.3")
    expect(read(VERSION_SOURCE)).toContain(`"version": "0.3.3"`)
    for (const file of VERSION_COPIES) expect(read(file)).toContain(`"version": "0.3.2-1"`)
    expect(read(LOCKFILE)).toBe(lockfile("0.3.2-1"))
  })

  test("sync prints the version, exits 0 and writes the copies", async () => {
    await run("minor", root)
    const { code, out } = await run("sync", root)
    expect(code).toBe(0)
    expect(out.trim()).toBe("0.4.0")
    for (const file of VERSION_COPIES) expect(read(file)).toContain(`"version": "0.4.0"`)
    expect(read(LOCKFILE)).toBe(lockfile("0.4.0"))
  })

  test("prints the tagged error and exits 1 when the source is unreadable", async () => {
    write(VERSION_SOURCE, "nope")
    const { code, err } = await run("patch", root)
    expect(code).toBe(1)
    expect(err).toContain("error: ManifestError")
    expect(err).toContain(VERSION_SOURCE)
  })

  test.each(["major", "hotfix"])(
    "prints usage and exits 2 on the unknown bump %s",
    async (kind) => {
      const { code, err } = await run(kind, root)
      expect(code).toBe(2)
      expect(err).toContain("error: Usage")
    },
  )
})

describe("the repository's versions", () => {
  test("every copy equals the version in the root package.json", async () => {
    const source = (await readJson<Versioned>(VERSION_SOURCE)).version
    expect(() => Effect.runSync(parseVersion(source))).not.toThrow()
    const lock = Bun.JSONC.parse(await Bun.file(join(repository, LOCKFILE)).text()) as {
      workspaces: Record<string, { version?: string }>
    }
    const copyVersions = await Promise.all(
      VERSION_COPIES.map(
        async (file) => [file, (await readJson<Versioned>(file)).version] as const,
      ),
    )
    const copies: Record<string, string | ReadonlyArray<string | undefined>> = {
      ...Object.fromEntries(copyVersions),
      "bun.lock workspaces": [
        ...new Set(
          Object.values(lock.workspaces).flatMap(({ version }) => (version ? [version] : [])),
        ),
      ],
      "Claude Code version.txt": await Bun.file(join(repository, CLAUDE_VERSION)).text(),
      "Pi package.json": (await readJson<Versioned>("packages/integrations/pi/dist/package.json"))
        .version,
      "Pi standalone package.json": (await readJson<Versioned>(PI_STANDALONE_MANIFEST)).version,
      "Codex plugin.json": await codexManifestVersions(repository),
      "published Codex plugin.json": await publishedCodexVersions(repository),
    }
    const expected: typeof copies = {
      ...Object.fromEntries(VERSION_COPIES.map((file) => [file, source])),
      "bun.lock workspaces": [source],
      "Claude Code version.txt": `${source}\n`,
      "Pi package.json": source,
      "Pi standalone package.json": source,
      "Codex plugin.json": [source, ...SKILL_CATEGORIES.map(() => source)],
      "published Codex plugin.json": SKILL_CATEGORIES.flatMap(() => [source, source]),
    }
    expect(copies).toEqual(expected)
  })

  test("the bundled plugin CLI reports the version in the root package.json", async () => {
    const source = (await readJson<Versioned>(VERSION_SOURCE)).version
    const bundle = join(
      repository,
      "packages/integrations/claude/dist/holyagent/scripts/holyagent.js",
    )
    expect((await $`${process.execPath} ${bundle} --version`.quiet()).text()).toBe(`${source}\n`)
  })
})
