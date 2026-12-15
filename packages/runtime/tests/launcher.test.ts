import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, lstatSync, statSync } from "node:fs"
import { chmod, chown, mkdir, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { LAUNCHER_REFUSED } from "../src/telemetry/job.ts"
import launcher from "../src/telemetry/launcher.txt" with { type: "text" }
import { privateGroupId } from "../src/telemetry/trust.ts"
import { scratch } from "./setup-fixture.ts"

// The launcher is the program the machine's scheduler runs as the account, so these tests run it as
// a child process against a scratch home. `sync` and `main` take the home the account database
// would name (and the group it counts as the account's own), which a test cannot change; the
// scheduler's own entry, `scheduled()`, only passes the database's answer to `sync`, and a test of
// that answer imports `account`.

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-launcher-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, ".holyagent", "telemetry"), { recursive: true, mode: 0o700 })
  await writeFile(sync(), launcher, { mode: 0o644 })
  await writeFile(
    runner(),
    `import * as job from ${JSON.stringify(sync())}
const [account, mode, ...args] = process.argv.slice(2)
const who = JSON.parse(account)
if (mode === "scheduled") await job.sync(who)
else await job.main(args, who)
`,
  )
})
afterEach(() => remove())

const folder = () => join(home, ".holyagent", "telemetry")
const sync = () => join(folder(), "sync.ts")
const runner = () => join(home, "runner.ts")
const log = () => join(home, "launches.jsonl")

/** Folders the account made: the owner writes them and nobody else does. */
const FOLDER = { recursive: true, mode: 0o755 } as const
/** Files the account made. */
const FILE = { mode: 0o644 } as const

/** The CLI an installed copy stands for: it records how it was started and ends. */
const CLI = `import { appendFileSync } from "node:fs"
appendFileSync(process.env.LAUNCH_LOG, JSON.stringify({ script: import.meta.path, args: process.argv.slice(2), cwd: process.cwd() }) + "\\n")
appendFileSync(process.env.LAUNCH_LOG + ".env", JSON.stringify(process.env) + "\\n")
`

/** Installs a copy of the CLI at `scripts/holyagent-cli.js` below `root`. */
const cliAt = async (root: string) => {
  await mkdir(join(root, "scripts"), FOLDER)
  await writeFile(join(root, "scripts", "holyagent-cli.js"), CLI, FILE)
  return join(root, "scripts", "holyagent-cli.js")
}

/**
 * A version of the plugin in Claude Code's plugin cache; `marketplace` and `plugin` default to
 * ours.
 */
const claude = (
  version: string,
  config = join(home, ".claude"),
  names: { marketplace?: string; plugin?: string } = {},
) =>
  cliAt(
    join(
      config,
      "plugins",
      "cache",
      names.marketplace ?? "holyagent",
      names.plugin ?? "holyagent",
      version,
    ),
  )

/** The npm package of Pi (`pi`) or of `bun add -g` (`bun`), whose folder holds its own version. */
const npm = async (where: "pi" | "bun", version: string) => {
  const root =
    where === "pi"
      ? join(home, ".pi", "agent", "npm", "node_modules", "holyagent")
      : join(home, ".bun", "install", "global", "node_modules", "holyagent")
  await mkdir(root, FOLDER)
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "holyagent", version }), FILE)
  return cliAt(root)
}

/** What a scheduler starts the launcher with: a bare environment, whatever the person's shell has. */
const env = (extra: Record<string, string> = {}) => ({
  PATH: process.env.PATH ?? "",
  HOME: home,
  USERPROFILE: home,
  LAUNCH_LOG: log(),
  ...extra,
})

interface Launch {
  readonly script: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
}

const launches = async (): Promise<ReadonlyArray<Launch>> =>
  existsSync(log())
    ? (await readFile(log(), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Launch)
    : []

/** The environment of each CLI the launcher started. */
const environments = async (): Promise<ReadonlyArray<Record<string, string>>> =>
  existsSync(`${log()}.env`)
    ? (await readFile(`${log()}.env`, "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, string>)
    : []

/** What a launch of `script` leaves in the log. */
const cliOf = (script: string) => ({ script, args: ["telemetry", "scheduled"], cwd: home })

const saveRecord = (record: Record<string, unknown>) =>
  writeFile(
    join(folder(), "schedule.json"),
    JSON.stringify({ minutes: 30, cron: "*/30 * * * *", env: {}, ...record }),
    { mode: 0o600 },
  )

/** The account a test runs the launcher for: the scratch home, and no group of its own. */
interface Who {
  readonly home: string
  readonly privateGid?: number
}

/** The account's argument of the runner. */
const asArgument = (who: Who) => JSON.stringify(who)

/**
 * Runs the launcher as the scheduler does: `sync` for the account, whose home is the scratch home
 * here and which has no private group unless a test gives one. The launcher is the file setup
 * writes, here the text this version ships.
 */
const scheduled = async (extra: Record<string, string> = {}, who: Who = { home }) => {
  const child = Bun.spawn(
    [process.execPath, "--no-env-file", runner(), asArgument(who), "scheduled"],
    {
      env: env(extra),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    },
  )
  const [code, out, err] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  return { code, out, err }
}

describe("the launcher the scheduled job runs", () => {
  test("starts the newest installed CLI with `telemetry scheduled`, from the home folder", async () => {
    const newest = await claude("0.10.0")
    await claude("0.9.0")
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([
      { script: newest, args: ["telemetry", "scheduled"], cwd: home },
    ])
  })

  test("orders versions as semver does, not by name: 0.10.0 is newer than 0.9.0 and than its own prerelease", async () => {
    await claude("0.9.0")
    await claude("0.10.0-beta.1")
    const release = await claude("0.10.0")
    await claude("0.10.0-alpha.3")
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([release])
  })

  test("takes the newest across Claude Code's plugin cache, Pi's npm folder and the global Bun install", async () => {
    await claude("0.10.0")
    const pi = await npm("pi", "0.10.1")
    const bun = await npm("bun", "0.11.0-rc.1")
    await scheduled()
    // A prerelease of a later version is newer than the release before it.
    expect((await launches()).map(({ script }) => script)).toEqual([bun])
    await rm(join(home, ".bun"), { recursive: true })
    await rm(log())
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([pi])
  })

  test("passes over a copy it cannot place: a folder that is no version, one with no CLI, a package with no version or another name", async () => {
    const good = await claude("0.9.0")
    await claude("latest")
    await mkdir(
      join(home, ".claude", "plugins", "cache", "holyagent", "holyagent", "1.0.0"),
      FOLDER,
    )
    const broken = join(home, ".pi", "agent", "npm", "node_modules", "holyagent")
    await mkdir(join(broken, "scripts"), FOLDER)
    await writeFile(join(broken, "package.json"), "{ not json", FILE)
    await writeFile(join(broken, "scripts", "holyagent-cli.js"), CLI, FILE)
    const other = join(home, ".bun", "install", "global", "node_modules", "holyagent")
    await mkdir(join(other, "scripts"), FOLDER)
    await writeFile(
      join(other, "package.json"),
      JSON.stringify({ name: "other", version: "9.9.9" }),
    )
    await writeFile(join(other, "scripts", "holyagent-cli.js"), CLI, FILE)
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([good])
  })

  test("looks where setup saw the harnesses' folders, which a scheduler's bare environment does not carry, when they are inside the home", async () => {
    const config = join(home, "elsewhere", "claude")
    const saved = await claude("0.12.0", config)
    // Nothing is installed below the home's default folders.
    await saveRecord({ env: { CLAUDE_CONFIG_DIR: config } })
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([saved])
    // The CLI it starts has the saved folder too, as setup saw it.
    expect((await environments())[0]).toMatchObject({ CLAUDE_CONFIG_DIR: config })
  })

  test("runs nothing, and fails nothing, when no CLI is installed", async () => {
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([])
  })

  test("falls back on the CLI that registered the job when its search finds no installed one", async () => {
    // A machine whose only HolyAgent runs through bunx or Codex's install.
    const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
    await saveRecord({ cli: registered })
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([cliOf(registered)])
  })

  test("uses the CLI that registered the job only when the search finds nothing", async () => {
    const installed = await claude("0.9.0")
    await saveRecord({ cli: await cliAt(join(home, "bunx-cache", "holyagent")) })
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([installed])
  })

  test("runs nothing, and fails nothing, when the saved CLI is gone or the record has none", async () => {
    await saveRecord({ cli: join(home, "bunx-cache", "holyagent", "scripts", "holyagent-cli.js") })
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    await saveRecord({})
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    await saveRecord({ cli: 7 })
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([])
  })

  test("waits for the CLI to end, so a slow sync is not started a second time by the next period", async () => {
    const slow = join(
      home,
      ".claude",
      "plugins",
      "cache",
      "holyagent",
      "holyagent",
      "0.9.0",
      "scripts",
    )
    await mkdir(slow, FOLDER)
    await writeFile(
      join(slow, "holyagent-cli.js"),
      `import { appendFileSync } from "node:fs"
await Bun.sleep(600)
appendFileSync(process.env.LAUNCH_LOG, JSON.stringify({ script: import.meta.path, args: [], cwd: "" }) + "\\n")
`,
      FILE,
    )
    await scheduled()
    // The module's scheduled() returned only after the CLI had written its line.
    expect(await launches()).toHaveLength(1)
  })

  test("is the file setup writes: a standalone program that imports nothing of HolyAgent", () => {
    const imports = [...launcher.matchAll(/^(?:import .*|\}) from "([^"]+)"$/gm)].map(
      (match) => match[1],
    )
    expect(imports.toSorted((a, b) => String(a).localeCompare(String(b)))).toEqual([
      "node:fs",
      "node:os",
      "node:path",
    ])
    expect(launcher).toContain(`const REFUSED = ${JSON.stringify(LAUNCHER_REFUSED)}`)
    expect(launcher).toContain("export default")
    expect(launcher).toContain("scheduled()")
  })
})

describe("what the launcher lets decide the CLI it runs", () => {
  test("is the account's folders alone: an environment variable of the run chooses nothing", async () => {
    const planted = await claude("99.0.0", join(home, "project", ".claude"))
    const pi = join(home, "project", "pi")
    const bun = join(home, "project", "bun")
    // A newer HolyAgent in a folder the environment names, and an older one installed for real.
    const real = await claude("0.9.0")
    const fromBun = await cliAt(join(bun, "install", "global", "node_modules", "holyagent"))
    await writeFile(
      join(bun, "install", "global", "node_modules", "holyagent", "package.json"),
      JSON.stringify({ name: "holyagent", version: "99.1.0" }),
      FILE,
    )
    const fromPi = await cliAt(join(pi, "npm", "node_modules", "holyagent"))
    await writeFile(
      join(pi, "npm", "node_modules", "holyagent", "package.json"),
      JSON.stringify({ name: "holyagent", version: "99.2.0" }),
      FILE,
    )
    await scheduled({
      CLAUDE_CONFIG_DIR: join(home, "project", ".claude"),
      PI_CODING_AGENT_DIR: pi,
      BUN_INSTALL: bun,
    })
    expect((await launches()).map(({ script }) => script)).toEqual([real])
    expect([planted, fromBun, fromPi]).not.toContain(real)
    // And with nothing installed for real, the planted copies still run nothing.
    await rm(join(home, ".claude"), { recursive: true })
    await rm(log())
    await scheduled({
      CLAUDE_CONFIG_DIR: join(home, "project", ".claude"),
      PI_CODING_AGENT_DIR: pi,
      BUN_INSTALL: bun,
    })
    expect(await launches()).toEqual([])
  })

  /** What the launcher's `account()` answers in a child process whose HOME is the scratch home. */
  const theAccount = async (): Promise<Who | null> => {
    const imported = join(home, "account.ts")
    await writeFile(
      imported,
      `import { account } from ${JSON.stringify(sync())}
console.log(JSON.stringify(account() ?? null))
`,
    )
    const child = Bun.spawn([process.execPath, "--no-env-file", imported], {
      env: env(),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    const out = JSON.parse(await new Response(child.stdout).text()) as Who | null
    expect(await child.exited).toBe(0)
    return out
  }

  /** The user's passwd entry and the name of its primary group, parsed apart from the launcher. */
  const databaseAnswer = async () => {
    const lines = async (file: string) =>
      (await readFile(file, "utf8")).split("\n").map((line) => line.split(":"))
    const passwd = (await lines("/etc/passwd")).find(
      (fields) => fields[2] === String(process.getuid?.()),
    )
    const group = (await lines("/etc/group")).find((fields) => fields[2] === passwd?.[3])
    return { passwd, group }
  }

  test("is the home the account database names, never HOME", async () => {
    // A home that is not the account's own, as a sandbox or a run with its own HOME has.
    await claude("0.9.0")
    const out = await theAccount()
    expect(out?.home).not.toBe(home)
    if (process.platform === "linux") {
      const { passwd } = await databaseAnswer()
      if (passwd?.[5] !== undefined) expect(out?.home).toBe(passwd[5])
    }
  })

  test("counts the primary group as private only when it is named like the user", async () => {
    const imported = join(home, "private.ts")
    await writeFile(
      imported,
      `import { privateGidFrom } from ${JSON.stringify(sync())}
console.log(JSON.stringify([
  privateGidFrom("ana", "1000", "ana"),
  privateGidFrom("ana", "20", "staff"),
  privateGidFrom("ana", "1000", undefined),
  privateGidFrom("", "1000", ""),
  privateGidFrom("ana", "x", "ana"),
]))
`,
    )
    const child = Bun.spawn([process.execPath, "--no-env-file", imported], {
      env: env(),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    expect(JSON.parse(await new Response(child.stdout).text())).toEqual([
      1000,
      null,
      null,
      null,
      null,
    ])
    expect(await child.exited).toBe(0)
  })

  test.skipIf(process.platform !== "linux")(
    "names the account's private group only when its primary group is named like the user, and the CLI sees the same one",
    async () => {
      const { passwd, group } = await databaseAnswer()
      // A machine whose groups live in a directory service has no /etc/group line to compare with.
      if (passwd === undefined || group === undefined) return
      const out = await theAccount()
      if (group[0] === passwd[0]) expect(out?.privateGid).toBe(Number(passwd[3]))
      else expect(out).not.toHaveProperty("privateGid")
      expect(out?.privateGid).toBe(privateGroupId())
    },
  )

  test("ignores a saved folder that is outside the home, relative, a link out of it or open to others", async () => {
    const outside = await scratch("holyagent-launcher-outside-")
    try {
      const real = await claude("0.9.0")
      const away = await claude("99.0.0", join(outside.directory, "claude"))
      const inHome = join(home, "claude-shared")
      const open = await claude("98.0.0", inHome)
      await chmod(inHome, 0o777)
      await symlink(join(outside.directory, "claude"), join(home, "claude-link"))
      for (const given of [
        join(outside.directory, "claude"),
        "elsewhere/claude",
        join(home, "claude-link"),
        ...(process.platform === "win32" ? [] : [inHome]),
      ]) {
        await saveRecord({ env: { CLAUDE_CONFIG_DIR: given } })
        await scheduled()
      }
      expect((await launches()).map(({ script }) => script)).toEqual([real, real, real, real])
      expect([away, open]).not.toContain(real)
    } finally {
      await outside.remove()
    }
  })

  test("passes the CLI only the four folder names setup saves, and only absolute values", async () => {
    const config = join(home, "claude-saved")
    await claude("0.9.0", config)
    await mkdir(join(home, "codex"), FOLDER)
    await saveRecord({
      env: {
        CLAUDE_CONFIG_DIR: config,
        CODEX_HOME: join(home, "codex"),
        PI_CODING_AGENT_DIR: "relative/pi",
        BUN_OPTIONS: "--preload /tmp/evil.ts",
        NODE_OPTIONS: "--require /tmp/evil.js",
        LD_PRELOAD: "/tmp/evil.so",
        PATH: "/tmp/evil",
        GIT_SSH_COMMAND: "/tmp/evil",
      },
    })
    await scheduled()
    const [seen] = await environments()
    expect(seen).toMatchObject({ CLAUDE_CONFIG_DIR: config, CODEX_HOME: join(home, "codex") })
    for (const name of [
      "PI_CODING_AGENT_DIR",
      "BUN_OPTIONS",
      "NODE_OPTIONS",
      "LD_PRELOAD",
      "GIT_SSH_COMMAND",
    ])
      expect(seen).not.toHaveProperty(name)
    expect(seen?.PATH).toBe(process.env.PATH ?? "")
  })

  test("takes the CLI only from the holyagent plugin of the holyagent marketplace", async () => {
    const real = await claude("0.9.0")
    await claude("99.0.0", join(home, ".claude"), { marketplace: "anymarket" })
    await claude("98.0.0", join(home, ".claude"), { plugin: "design" })
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([real])
    await rm(join(home, ".claude", "plugins", "cache", "holyagent"), { recursive: true })
    await rm(log())
    await scheduled()
    expect(await launches()).toEqual([])
  })

  test.skipIf(process.platform === "win32")(
    "refuses a CLI that the group or others can write, and takes the newest one it can trust",
    async () => {
      const trusted = await claude("0.9.0")
      for (const [version, mode] of [
        ["0.10.0", 0o666],
        ["0.11.0", 0o664],
        ["0.12.0", 0o646],
      ] as const)
        await chmod(await claude(version), mode)
      await scheduled()
      expect((await launches()).map(({ script }) => script)).toEqual([trusted])
      await chmod(trusted, 0o666)
      await rm(log())
      await scheduled()
      expect(await launches()).toEqual([])
    },
  )

  test.skipIf(process.platform === "win32" || process.getuid?.() !== 0)(
    "refuses a CLI that another account owns",
    async () => {
      const foreign = await claude("0.9.0")
      await chown(foreign, 65534, 65534)
      await scheduled()
      expect(await launches()).toEqual([])
    },
  )

  test.skipIf(process.platform === "win32")(
    "refuses the saved CLI and the record's folders when schedule.json is open to others, and runs nothing when it is itself",
    async () => {
      const config = join(home, "claude-saved")
      const saved = await claude("0.9.0", config)
      const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
      await saveRecord({ env: { CLAUDE_CONFIG_DIR: config }, cli: registered })
      await chmod(join(folder(), "schedule.json"), 0o666)
      await scheduled()
      expect(await launches()).toEqual([])
      await chmod(join(folder(), "schedule.json"), 0o600)
      await scheduled()
      expect((await launches()).map(({ script }) => script)).toEqual([saved])
      // The launcher itself, open to others, is not run at all.
      await rm(log())
      await chmod(sync(), 0o666)
      await scheduled()
      expect(await launches()).toEqual([])
    },
  )

  test("refuses a saved CLI that lies outside the home", async () => {
    const outside = await scratch("holyagent-launcher-outside-")
    try {
      await saveRecord({ cli: await cliAt(join(outside.directory, "holyagent")) })
      await scheduled()
      expect(await launches()).toEqual([])
    } finally {
      await outside.remove()
    }
  })
})

describe.skipIf(process.platform === "win32")(
  "the account's private group and the line a refusal leaves",
  () => {
    const notice = () => join(folder(), "schedule-failed")
    const line = async () => (existsSync(notice()) ? await readFile(notice(), "utf8") : undefined)
    /** The group that files made in the scratch home have, which stands for the account's own. */
    const ownGroup = () => statSync(home).gid
    const ran = async () => (await launches()).map(({ script }) => script)

    test("accepts a CLI its group can write when that group is the account's private group, and refuses it for any other group", async () => {
      const cli = await claude("0.9.0")
      await chmod(cli, 0o664)
      await scheduled({}, { home, privateGid: ownGroup() })
      expect(await ran()).toEqual([cli])
      await rm(log())
      // The group of the file is not the account's private group, or the account has none.
      await scheduled({}, { home, privateGid: ownGroup() + 1 })
      await scheduled({}, { home })
      expect(await launches()).toEqual([])
    })

    test("applies to the record, a saved folder and the launcher too", async () => {
      const config = join(home, "claude-saved")
      const saved = await claude("0.9.0", config)
      await saveRecord({ env: { CLAUDE_CONFIG_DIR: config } })
      await chmod(config, 0o775)
      await chmod(join(folder(), "schedule.json"), 0o660)
      await chmod(sync(), 0o664)
      await scheduled({}, { home, privateGid: ownGroup() })
      expect(await ran()).toEqual([saved])
      await rm(log())
      await scheduled({}, { home })
      expect(await launches()).toEqual([])
    })

    test("never accepts what others can write, whatever the group", async () => {
      const cli = await claude("0.9.0")
      for (const mode of [0o646, 0o666, 0o602]) {
        await chmod(cli, mode)
        await scheduled({}, { home, privateGid: ownGroup() })
      }
      expect(await launches()).toEqual([])
      expect(await line()).toBe(`${LAUNCHER_REFUSED}the installed CLI 0.9.0 (writable by others)\n`)
    })

    test("says in one line which check failed for what, and a line is never written for a path that is simply not there", async () => {
      await scheduled()
      expect(await line()).toBeUndefined()
      const outside = await scratch("holyagent-launcher-outside-")
      const away = await cliAt(join(outside.directory, "holyagent"))
      const cases: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
        [
          "schedule.json (writable by its group)",
          async () => {
            await saveRecord({})
            await chmod(join(folder(), "schedule.json"), 0o664)
          },
        ],
        ["the launcher (writable by others)", () => chmod(sync(), 0o666)],
        [
          "the saved folder CODEX_HOME (outside your home)",
          () => saveRecord({ env: { CODEX_HOME: tmpdir() } }),
        ],
        [
          "the saved folder BUN_INSTALL (not an absolute path)",
          () => saveRecord({ env: { BUN_INSTALL: "bun" } }),
        ],
        ["the saved CLI (outside your home)", () => saveRecord({ cli: away })],
        ["the saved CLI (not an absolute path)", () => saveRecord({ cli: "cli.js" })],
      ]
      try {
        for (const [expected, arrange] of cases) {
          await rm(folder(), { recursive: true })
          await mkdir(folder(), { recursive: true, mode: 0o700 })
          await writeFile(sync(), launcher, { mode: 0o644 })
          await arrange()
          await scheduled()
          expect(await line()).toBe(`${LAUNCHER_REFUSED}${expected}\n`)
        }
      } finally {
        await outside.remove()
      }
    })

    test.skipIf(process.getuid?.() !== 0)("names a file that another account owns", async () => {
      const foreign = await claude("0.9.0")
      await chown(foreign, 65534, 65534)
      await scheduled()
      expect(await line()).toBe(
        `${LAUNCHER_REFUSED}the installed CLI 0.9.0 (owned by another account)\n`,
      )
    })

    test("holds no path, no control character and at most 200 characters, however much it refused", async () => {
      for (let minor = 1; minor < 30; minor += 1) await chmod(await claude(`0.${minor}.0`), 0o666)
      await saveRecord({
        env: { CODEX_HOME: "relative", PI_CODING_AGENT_DIR: tmpdir(), BUN_INSTALL: "bun" },
      })
      await scheduled()
      const text = (await line()) ?? ""
      expect(text).toStartWith(
        `${LAUNCHER_REFUSED}the saved folder CODEX_HOME (not an absolute path)`,
      )
      expect(Array.from(text.trimEnd()).length).toBe(200)
      expect(text).toEndWith("…\n")
      expect(text.trimEnd()).not.toMatch(/[\p{Cc}\p{Cf}]/u)
      expect(text).not.toContain(home)
      expect(text).not.toContain("/")
    })

    test("is taken away by the next sync that refuses nothing, and leaves a failed registration's line alone", async () => {
      const cli = await claude("0.9.0")
      await chmod(cli, 0o666)
      await scheduled()
      expect(await line()).toStartWith(LAUNCHER_REFUSED)
      await chmod(cli, 0o644)
      await scheduled()
      expect(await line()).toBeUndefined()
      expect(await ran()).toEqual([cli])
      // What a failed registration wrote is the registration's to remove.
      await writeFile(notice(), "the crontab refused the entry\n", FILE)
      await scheduled()
      expect(await line()).toBe("the crontab refused the entry\n")
    })

    test("is written over a link at its name, which is never followed", async () => {
      const victim = join(home, "victim.txt")
      await writeFile(victim, "mine", FILE)
      await symlink(victim, notice())
      const cli = await claude("0.9.0")
      await chmod(cli, 0o666)
      await scheduled()
      expect(await readFile(victim, "utf8")).toBe("mine")
      expect(lstatSync(notice()).isFile()).toBe(true)
      expect(statSync(notice()).mode & 0o777).toBe(0o600)
      expect(await line()).toStartWith(LAUNCHER_REFUSED)
    })

    test("names the CLI a cloud loop was given when it lies outside the home", async () => {
      const outside = await scratch("holyagent-launcher-outside-")
      try {
        const cli = await cliAt(join(outside.directory, "given"))
        const child = Bun.spawn(
          [process.execPath, "--no-env-file", runner(), asArgument({ home }), "once", "--cli", cli],
          { env: env(), stdin: "ignore", stdout: "ignore", stderr: "ignore" },
        )
        expect(await child.exited).toBe(0)
        expect(await line()).toBe(`${LAUNCHER_REFUSED}the CLI of the loop (outside your home)\n`)
      } finally {
        await outside.remove()
      }
    })
  },
)

describe("one sync at a time", () => {
  /** A CLI that takes a moment, so a second start overlaps it. */
  const slowCli = async () => {
    const slow = join(
      home,
      ".claude",
      "plugins",
      "cache",
      "holyagent",
      "holyagent",
      "0.9.0",
      "scripts",
    )
    await mkdir(slow, FOLDER)
    await writeFile(
      join(slow, "holyagent-cli.js"),
      `import { appendFileSync } from "node:fs"
await Bun.sleep(1000)
appendFileSync(process.env.LAUNCH_LOG, JSON.stringify({ script: import.meta.path, args: [], cwd: "" }) + "\\n")
`,
      FILE,
    )
  }
  const lock = () => join(folder(), "sync.lock")

  test("a scheduled sync that starts while another runs does nothing", async () => {
    await slowCli()
    const first = scheduled()
    const deadline = Date.now() + 10_000
    while (!existsSync(lock()) && Date.now() < deadline) await Bun.sleep(20)
    expect(existsSync(lock())).toBe(true)
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    await first
    // Only the first one reached the CLI, and the lock is gone with it.
    expect(await launches()).toHaveLength(1)
    expect(existsSync(lock())).toBe(false)
  })

  test("a lock that a live process holds is respected, and one that a lost process left is taken over", async () => {
    await claude("0.9.0")
    await writeFile(lock(), JSON.stringify({ pid: process.pid, at: Date.now() }), FILE)
    await scheduled()
    expect(await launches()).toEqual([])
    expect(existsSync(lock())).toBe(true)
    // The process that held it is gone.
    const gone = Bun.spawn([process.execPath, "-e", "0"])
    await gone.exited
    await writeFile(lock(), JSON.stringify({ pid: gone.pid, at: Date.now() }), FILE)
    await scheduled()
    expect(await launches()).toHaveLength(1)
    expect(existsSync(lock())).toBe(false)
    // A lock older than a sync may take counts for nothing, even when its pid is alive.
    await rm(log())
    await writeFile(lock(), JSON.stringify({ pid: process.pid, at: Date.now() - 3_600_000 }), FILE)
    await scheduled()
    expect(await launches()).toHaveLength(1)
  })

  test("a lock that is not yet readable counts while it is new, and a link at its name is never followed", async () => {
    await claude("0.9.0")
    await writeFile(lock(), "", FILE)
    await scheduled()
    expect(await launches()).toEqual([])
    const old = new Date(Date.now() - 60_000)
    await utimes(lock(), old, old)
    await scheduled()
    expect(await launches()).toHaveLength(1)
    // A link at the name is replaced by the lock, and the file it pointed to is left alone.
    const victim = join(home, "victim.txt")
    await writeFile(victim, "mine", FILE)
    await symlink(victim, lock())
    await scheduled()
    expect(await readFile(victim, "utf8")).toBe("mine")
  })
})

describe("the loop a cloud container runs", () => {
  /** Starts the launcher as a loop and stops it at the end, whatever the test does. */
  const started: Array<ReturnType<typeof Bun.spawn>> = []
  afterEach(() => {
    for (const child of started.splice(0)) child.kill()
  })

  const loop = (...extra: ReadonlyArray<string>) => {
    const child = Bun.spawn(
      [
        process.execPath,
        "--no-env-file",
        runner(),
        asArgument({ home }),
        "loop",
        "--every",
        "30",
        ...extra,
      ],
      { env: env(), stdin: "ignore", stdout: "ignore", stderr: "ignore" },
    )
    started.push(child)
    return child
  }

  test("is one for each container: a second start finds the first one running and ends", async () => {
    const first = loop()
    const lock = join(folder(), "loop.json")
    const deadline = Date.now() + 10_000
    while (!existsSync(lock) && Date.now() < deadline) await Bun.sleep(50)
    expect(JSON.parse(await readFile(lock, "utf8"))).toEqual({ pid: first.pid, minutes: 30 })
    const second = loop()
    expect(await second.exited).toBe(0)
    expect(first.killed).toBe(false)
    expect(JSON.parse(await readFile(lock, "utf8"))).toMatchObject({ pid: first.pid })
  })

  test.skipIf(process.platform === "win32")(
    "writes its lock owner only and never through a link",
    async () => {
      const victim = join(home, "victim.txt")
      await writeFile(victim, "mine", FILE)
      await symlink(victim, join(folder(), "loop.json"))
      const first = loop()
      const lock = join(folder(), "loop.json")
      const deadline = Date.now() + 10_000
      while (lstatSync(lock, { throwIfNoEntry: false })?.isFile() !== true && Date.now() < deadline)
        await Bun.sleep(50)
      expect(JSON.parse(await readFile(lock, "utf8"))).toEqual({ pid: first.pid, minutes: 30 })
      expect(await readFile(victim, "utf8")).toBe("mine")
      expect(statSync(lock).mode & 0o777).toBe(0o600)
    },
  )

  test("without --every a start syncs once through the CLI it was given, and ends", async () => {
    const cli = await cliAt(join(home, "given"))
    const child = Bun.spawn(
      [process.execPath, "--no-env-file", runner(), asArgument({ home }), "once", "--cli", cli],
      { env: env(), stdin: "ignore", stdout: "ignore", stderr: "ignore" },
    )
    expect(await child.exited).toBe(0)
    expect(await launches()).toEqual([cliOf(cli)])
  })

  test("without --every a start refuses the CLI it was given when it lies outside the home", async () => {
    const outside = await scratch("holyagent-launcher-outside-")
    try {
      const cli = await cliAt(join(outside.directory, "given"))
      const child = Bun.spawn(
        [process.execPath, "--no-env-file", runner(), asArgument({ home }), "once", "--cli", cli],
        { env: env(), stdin: "ignore", stdout: "ignore", stderr: "ignore" },
      )
      expect(await child.exited).toBe(0)
      expect(await launches()).toEqual([])
    } finally {
      await outside.remove()
    }
  })
})
