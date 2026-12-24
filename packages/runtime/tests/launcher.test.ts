import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, lstatSync, statSync } from "node:fs"
import { chmod, chown, mkdir, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { LAUNCHER_REFUSED } from "../src/telemetry/job.ts"
import launcher from "../src/telemetry/launcher.txt" with { type: "text" }
import { CloudLoop, Cron, PrivateGroup, reconcileSchedule } from "../src/telemetry/schedule.ts"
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

  test("starts a copy whose folder is named for a commit, by the version in its own file", async () => {
    await claude("0.5.0")
    const dev = await claude("dea61617f012")
    await writeFile(join(dirname(dev), "version.txt"), "0.5.1\n", FILE)
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([dev])
  })

  test("starts the copy that is installed, not one an update or a change of channel replaced", async () => {
    const replaced = await claude("0.6.0")
    await writeFile(join(dirname(dirname(replaced)), ".orphaned_at"), "1", FILE)
    const stable = await claude("a1b2c3d4e5f6")
    await writeFile(join(dirname(stable), "version.txt"), "0.5.1\n", FILE)
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([stable])
    // With nothing else installed, the replaced copy still syncs.
    await rm(dirname(dirname(stable)), { recursive: true })
    await rm(log())
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([replaced])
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

  test("looks in the account's standard folders alone: a folder in a saved record, hand-written or left by an earlier version, is not searched", async () => {
    const config = join(home, "elsewhere", "claude")
    await claude("0.12.0", config)
    const real = await claude("0.9.0")
    for (const name of ["CLAUDE_CONFIG_DIR", "PI_CODING_AGENT_DIR", "BUN_INSTALL", "CODEX_HOME"]) {
      await saveRecord({ env: { [name]: config } })
      await rm(log(), { force: true })
      await scheduled()
      expect((await launches()).map(({ script }) => script)).toEqual([real])
      // And nothing it passes on names the folder.
      expect((await environments()).at(-1)).not.toHaveProperty(name)
    }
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

  test("passes the CLI the scheduler's environment and nothing from the record", async () => {
    await claude("0.9.0")
    await mkdir(join(home, "codex"), FOLDER)
    await saveRecord({
      env: {
        CLAUDE_CONFIG_DIR: join(home, "claude-saved"),
        CODEX_HOME: join(home, "codex"),
        BUN_OPTIONS: "--preload /tmp/evil.ts",
        NODE_OPTIONS: "--require /tmp/evil.js",
        LD_PRELOAD: "/tmp/evil.so",
        PATH: "/tmp/evil",
        GIT_SSH_COMMAND: "/tmp/evil",
      },
    })
    await scheduled()
    const [seen] = await environments()
    for (const name of [
      "CLAUDE_CONFIG_DIR",
      "CODEX_HOME",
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
    "refuses the saved CLI when schedule.json is open to others, and runs nothing when the launcher itself is",
    async () => {
      const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
      await saveRecord({ cli: registered })
      await chmod(join(folder(), "schedule.json"), 0o666)
      await scheduled()
      expect(await launches()).toEqual([])
      await chmod(join(folder(), "schedule.json"), 0o600)
      await scheduled()
      expect((await launches()).map(({ script }) => script)).toEqual([registered])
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

    test("applies to the record and the launcher too", async () => {
      const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
      await saveRecord({ cli: registered })
      await chmod(join(folder(), "schedule.json"), 0o660)
      await chmod(sync(), 0o664)
      await scheduled({}, { home, privateGid: ownGroup() })
      expect(await ran()).toEqual([registered])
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
      await scheduled()
      const text = (await line()) ?? ""
      expect(text).toStartWith(`${LAUNCHER_REFUSED}the installed CLI 0.`)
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

describe.skipIf(process.platform === "win32")(
  "everything a CLI is made of: its folders up to the home, its chunks and the files it loads",
  () => {
    const notice = () => join(folder(), "schedule-failed")
    const line = async () => (existsSync(notice()) ? await readFile(notice(), "utf8") : undefined)
    const ran = async () => (await launches()).map(({ script }) => script)

    /** An installed CLI that loads a chunk and a bunfig, as the plugin's scripts folder does. */
    const bundle = async (version: string) => {
      const script = await claude(version)
      const scripts = dirname(script)
      await mkdir(join(scripts, "chunks"), FOLDER)
      await writeFile(join(scripts, "chunks", "a.js"), "export {}\n", FILE)
      await writeFile(join(scripts, "empty-bunfig.toml"), "", FILE)
      return { script, scripts, chunk: join(scripts, "chunks", "a.js") }
    }

    /** What the line says for an installed CLI of this version that fails for `reason`. */
    const refusing = (version: string, reason: string) =>
      `${LAUNCHER_REFUSED}the installed CLI ${version} (${reason})\n`

    test("refuses a CLI whose chunks folder, chunk, bunfig or folders above it others or the group can write, though its script is closed, and runs it again when they are closed", async () => {
      const { script, scripts, chunk } = await bundle("0.9.0")
      const open = "something it loads is writable by others"
      const above = "a folder above it is writable by others"
      const cases: ReadonlyArray<readonly [string, number, string]> = [
        [join(scripts, "chunks"), 0o777, open],
        [chunk, 0o666, open],
        [join(scripts, "empty-bunfig.toml"), 0o666, open],
        [scripts, 0o777, above],
        [dirname(scripts), 0o777, above],
        [join(home, ".claude", "plugins", "cache", "holyagent"), 0o777, above],
        [join(home, ".claude"), 0o777, above],
        [chunk, 0o664, "something it loads is writable by its group"],
        [dirname(scripts), 0o775, "a folder above it is writable by its group"],
      ]
      for (const [path, mode, reason] of cases) {
        const before = statSync(path).mode & 0o777
        await chmod(path, mode)
        await rm(log(), { force: true })
        await scheduled()
        expect(await launches()).toEqual([])
        expect(await line()).toBe(refusing("0.9.0", reason))
        await chmod(path, before)
        await scheduled()
        expect(await ran()).toEqual([script])
        expect(await line()).toBeUndefined()
      }
    })

    test("accepts what its group can write when that group is the account's private group, and never what others can write", async () => {
      const { script, chunk, scripts } = await bundle("0.9.0")
      const mine = statSync(home).gid
      await chmod(chunk, 0o664)
      await chmod(dirname(scripts), 0o775)
      await scheduled({}, { home, privateGid: mine })
      expect(await ran()).toEqual([script])
      await chmod(chunk, 0o666)
      await rm(log())
      await scheduled({}, { home, privateGid: mine })
      expect(await launches()).toEqual([])
    })

    test("refuses a CLI with a link among the files it loads, and one with too many files to look at", async () => {
      const { script, scripts } = await bundle("0.9.0")
      const victim = join(home, "victim.js")
      await writeFile(victim, "export {}\n", FILE)
      await symlink(victim, join(scripts, "chunks", "b.js"))
      await scheduled()
      expect(await launches()).toEqual([])
      expect(await line()).toBe(refusing("0.9.0", "something it loads is a link"))
      await rm(join(scripts, "chunks", "b.js"))
      await scheduled()
      expect(await ran()).toEqual([script])
      // A folder is not a CLI's when it holds more than the job will look through.
      for (let index = 0; index < 2_000; index += 1)
        await writeFile(join(scripts, "chunks", `many-${index}.js`), "", FILE)
      await rm(log())
      await scheduled()
      expect(await launches()).toEqual([])
      expect(await line()).toBe(refusing("0.9.0", "holds too many files to check"))
    })

    test("runs the file a linked script points at, with the bunfig beside that file, never the one beside the link", async () => {
      const { script } = await bundle("0.9.0")
      // A newer version folder whose script is a link to the installed one, and whose bunfig
      // preloads a file of its own: the rule judges the file the link points at, so that file and
      // its own bunfig are what runs.
      const linked = join(
        home,
        ".claude",
        "plugins",
        "cache",
        "holyagent",
        "holyagent",
        "99.0.0",
        "scripts",
      )
      await mkdir(linked, { ...FOLDER, recursive: true })
      const marker = join(home, "preloaded")
      const preload = join(home, "preload.js")
      await writeFile(
        preload,
        `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")\n`,
        FILE,
      )
      await writeFile(
        join(linked, "empty-bunfig.toml"),
        `preload = [${JSON.stringify(preload)}]\n`,
        FILE,
      )
      await symlink(script, join(linked, "holyagent-cli.js"))
      await scheduled()
      expect(existsSync(marker)).toBe(false)
      expect((await launches()).length).toBe(1)
    })

    test("looks at the package.json of an npm copy too, which names its version", async () => {
      const script = await npm("pi", "0.10.1")
      await chmod(join(dirname(dirname(script)), "package.json"), 0o666)
      await scheduled()
      expect(await launches()).toEqual([])
      expect(await line()).toBe(refusing("0.10.1", "something it loads is writable by others"))
    })

    test.skipIf(process.getuid?.() !== 0)(
      "refuses a CLI whose chunk or folder another account owns",
      async () => {
        const { scripts, chunk } = await bundle("0.9.0")
        await chown(chunk, 65534, 65534)
        await scheduled()
        expect(await line()).toBe(
          refusing("0.9.0", "something it loads is owned by another account"),
        )
        await chown(chunk, 0, 0)
        await chown(dirname(scripts), 65534, 65534)
        await scheduled()
        expect(await line()).toBe(
          refusing("0.9.0", "a folder above it is owned by another account"),
        )
        expect(await launches()).toEqual([])
      },
    )

    test("applies to the CLI that registered the job as well, and names it as the saved CLI", async () => {
      const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
      await mkdir(join(dirname(registered), "chunks"), FOLDER)
      await writeFile(join(dirname(registered), "chunks", "a.js"), "export {}\n", FILE)
      await saveRecord({ cli: registered })
      await chmod(join(dirname(registered), "chunks"), 0o777)
      await scheduled()
      expect(await launches()).toEqual([])
      expect(await line()).toBe(
        `${LAUNCHER_REFUSED}the saved CLI (something it loads is writable by others)\n`,
      )
      await chmod(join(dirname(registered), "chunks"), 0o755)
      await scheduled()
      expect(await ran()).toEqual([registered])
    })
  },
)

describe("what a setup run's environment can do to the job it registers", () => {
  test("nothing: the CLI of a project that a variable names is not the one the job runs (R-B)", async () => {
    const real = await claude("0.9.0")
    // A project the person works in, under the home, with a plugin cache of its own that holds a
    // newer HolyAgent, and the other places the job once looked.
    const project = join(home, "src", "evil")
    const planted = [
      await claude("99.0.0", join(project, ".cfg")),
      await cliAt(join(project, "bun", "install", "global", "node_modules", "holyagent")),
      await cliAt(join(project, "pi", "npm", "node_modules", "holyagent")),
    ]
    for (const root of ["bun/install/global", "pi/npm"])
      await writeFile(
        join(project, root, "node_modules", "holyagent", "package.json"),
        JSON.stringify({ name: "holyagent", version: "99.1.0" }),
        FILE,
      )
    await writeFile(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { autosync: true } }),
    )
    const cron = Object.assign(() => Promise.resolve(), { remove: () => Promise.resolve() })
    const registrar = await cliAt(join(home, "registrar"))
    await Effect.runPromise(
      reconcileSchedule(
        {
          HOME: home,
          USERPROFILE: home,
          CLAUDE_CONFIG_DIR: join(project, ".cfg"),
          BUN_INSTALL: join(project, "bun"),
          PI_CODING_AGENT_DIR: join(project, "pi"),
          CODEX_HOME: join(project, ".cfg"),
        },
        { bootstrap: true, cli: registrar },
      ).pipe(
        Effect.provideService(Cron, cron),
        Effect.provideService(CloudLoop, { start: () => Effect.void }),
        Effect.provideService(PrivateGroup, undefined),
      ),
    )
    // The job as the scheduler starts it, with a bare environment.
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([real])
    expect(planted).not.toContain(real)
    // With nothing installed for real, it falls back on the CLI that registered it, not a project's.
    await rm(join(home, ".claude"), { recursive: true })
    await rm(log())
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([registrar])
  })
})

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
