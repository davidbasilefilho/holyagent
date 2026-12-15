import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, lstatSync, statSync } from "node:fs"
import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { holyagentHome, userConfigFile } from "@holyagent/core/config/user-file.ts"
import { Effect } from "effect"

import { userTelemetryFolder } from "../src/telemetry/cloud.ts"
import { boundedLine, LAUNCHER_REFUSED, NOTICE_FILE } from "../src/telemetry/job.ts"
import { scheduleNotice } from "../src/telemetry/notice.ts"
import { markSent } from "../src/telemetry/repository.ts"
import {
  CloudLoop,
  Cron,
  type CronApi,
  describeSchedule,
  LAUNCHER_FILE,
  LAUNCHER_TEXT,
  type LoopApi,
  loopCommand,
  PrivateGroup,
  reconcileSchedule,
  type ReconcileOptions,
  SCHEDULE_FILE,
  SCHEDULE_TITLE,
} from "../src/telemetry/schedule.ts"
import { scheduledRun } from "../src/telemetry/scheduled.ts"
import { privateGidFrom, privateGroupId, trustedPath } from "../src/telemetry/trust.ts"
import { scratch } from "./setup-fixture.ts"

// What may decide, alter or read what the scheduled job runs: the environment of a run, a project,
// another marketplace or another account. Each test reproduces one way in, against a fake
// scheduler and a scratch home; none touches a real crontab or the real home.

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-security-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, "cli"), FOLDER)
  await writeFile(cli(), "", FILE)
})
afterEach(() => remove())

/** A folder the account made: it writes it and nobody else does. */
const FOLDER = { recursive: true, mode: 0o755 } as const
/** A file the account made. */
const FILE = { mode: 0o644 } as const
const posixOnly = { skip: process.platform === "win32" }

/** The CLI script that runs the reconcile (`Bun.main` is a test file outside the scratch home). */
const cli = () => join(home, "cli", "holyagent-cli.js")
const folder = () => join(home, ".holyagent", "telemetry")
const record = async () => JSON.parse(await readFile(join(folder(), SCHEDULE_FILE), "utf8"))
const modeOf = (path: string) => lstatSync(path).mode & 0o777

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  ...extra,
})

const configure = async (telemetry: Record<string, unknown>) => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(join(home, ".holyagent", "config.json"), JSON.stringify({ telemetry }))
}

/** A `Bun.cron` that writes nothing to the machine and keeps what it was asked. */
const fakeCron = (options: { readonly fail?: string } = {}) => {
  const calls: string[] = []
  const check = () =>
    options.fail === undefined ? Promise.resolve() : Promise.reject(new Error(options.fail))
  const cron: CronApi = Object.assign(
    (_script: string, pattern: string) => {
      calls.push(`register ${pattern}`)
      return check()
    },
    {
      remove: (title: string) => {
        calls.push(`remove ${title}`)
        return check()
      },
    },
  )
  return { cron, calls }
}

const fakeLoop = () => {
  const starts: Array<{ launcher: string; cli: string | undefined }> = []
  const loop: LoopApi = {
    start: (launcher, _minutes, started) =>
      Effect.sync(() => {
        starts.push({ launcher, cli: started })
      }),
  }
  return { loop, starts }
}

const reconcile = (
  options: ReconcileOptions,
  services: {
    cron?: CronApi | undefined
    loop?: LoopApi
    env?: Record<string, string>
    /** The group id the account counts as its own: none, unless a test gives one. */
    privateGid?: number | undefined
  } = {},
) =>
  Effect.runPromise(
    reconcileSchedule(services.env ?? environment(), { cli: cli(), ...options }).pipe(
      Effect.provideService(Cron, "cron" in services ? services.cron : fakeCron().cron),
      Effect.provideService(CloudLoop, services.loop ?? fakeLoop().loop),
      Effect.provideService(PrivateGroup, services.privateGid),
    ),
  )

/** A folder of the account's, as a harness's own folder is. */
const folderOfTheAccount = async (name: string) => {
  const path = join(home, name)
  await mkdir(path, FOLDER)
  return path
}

describe("the folders and the CLI a registration saves", () => {
  test("keep only a folder that is absolute, inside the home, owned and closed to others", async () => {
    await configure({ autosync: true })
    const outside = await scratch("holyagent-security-outside-")
    try {
      const claude = await folderOfTheAccount("claude")
      const bun = await folderOfTheAccount("bun")
      const open = await folderOfTheAccount("pi")
      await chmod(open, 0o777)
      const linked = join(home, "codex-link")
      await symlink(outside.directory, linked)
      const saved = async (env: Record<string, string>) => {
        await reconcile({ bootstrap: true, undo: true })
        await reconcile({ bootstrap: true }, { env: environment(env) })
        return (await record()).env
      }
      // A variable that points outside the home, at a folder that does not exist, is relative, is a
      // link out of the home or is open to others, is not saved.
      expect(
        await saved({
          CLAUDE_CONFIG_DIR: outside.directory,
          BUN_INSTALL: "relative/bun",
          CODEX_HOME: linked,
          PI_CODING_AGENT_DIR: join(home, "missing"),
        }),
      ).toEqual({})
      if (process.platform !== "win32")
        expect(await saved({ PI_CODING_AGENT_DIR: open })).toEqual({})
      expect(await saved({ CLAUDE_CONFIG_DIR: claude, BUN_INSTALL: bun })).toEqual({
        CLAUDE_CONFIG_DIR: claude,
        BUN_INSTALL: bun,
      })
    } finally {
      await outside.remove()
    }
  })

  test("are the same after a run that does not set the job up, whatever its environment says", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    const claude = await folderOfTheAccount("claude")
    await reconcile({ bootstrap: true }, { cron, env: environment({ CLAUDE_CONFIG_DIR: claude }) })
    const before = await readFile(join(folder(), SCHEDULE_FILE), "utf8")
    // A `telemetry sync`, a scheduled run or a session's CLI run with other folders, and another
    // CLI script, which a project could have set for the run.
    const planted = await folderOfTheAccount("planted")
    const other = join(planted, "holyagent-cli.js")
    await writeFile(other, "", FILE)
    const env = environment({
      CLAUDE_CONFIG_DIR: planted,
      BUN_INSTALL: planted,
      CODEX_HOME: planted,
    })
    for (let run = 0; run < 3; run += 1)
      expect(await reconcile({ bootstrap: false, cli: other }, { cron, env })).toEqual({
        kind: "current",
        minutes: 30,
      })
    expect(await readFile(join(folder(), SCHEDULE_FILE), "utf8")).toBe(before)
    // The scheduler is not asked again either, so the crontab is not rewritten by a stray run.
    expect(calls).toHaveLength(1)
    // A run that sets the job up does take the folders it sees.
    await reconcile({ bootstrap: true }, { cron, env })
    expect((await record()).env).toMatchObject({ CLAUDE_CONFIG_DIR: planted })
    expect(calls).toHaveLength(2)
  })

  test("keep the period a later run registers again for, with the folders and the CLI as they were", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    const { cron } = fakeCron()
    const claude = await folderOfTheAccount("claude")
    await reconcile({ bootstrap: true }, { cron, env: environment({ CLAUDE_CONFIG_DIR: claude }) })
    const planted = await folderOfTheAccount("planted")
    await configure({ autosync: true, syncInterval: 60 })
    await reconcile(
      { bootstrap: false },
      { cron, env: environment({ CLAUDE_CONFIG_DIR: planted }) },
    )
    expect(await record()).toEqual({
      minutes: 60,
      cron: "0 * * * *",
      env: { CLAUDE_CONFIG_DIR: claude },
      cli: cli(),
    })
  })

  test("are given to the cloud loop only when the CLI is inside the home", async () => {
    await configure({ autosync: true })
    const { loop, starts } = fakeLoop()
    const cloud = environment({ CLAUDE_CODE_REMOTE: "true" })
    await reconcile({ bootstrap: true }, { loop, env: cloud })
    // Left to itself the reconcile names the running script, a test file outside the home.
    await Effect.runPromise(
      reconcileSchedule(cloud, { bootstrap: true }).pipe(
        Effect.provideService(Cron, fakeCron().cron),
        Effect.provideService(CloudLoop, loop),
      ),
    )
    expect(starts.map(({ cli: started }) => started)).toEqual([cli(), undefined])
  })
})

describe("the cloud loop's command", () => {
  test("uses the CLI's own empty bunfig, no env file and the home as its working directory", async () => {
    await writeFile(join(home, "cli", "empty-bunfig.toml"), "", FILE)
    const { cmd, cwd } = loopCommand(join(folder(), LAUNCHER_FILE), 20, cli(), environment())
    expect(cwd).toBe(home)
    expect(cmd).toEqual([
      process.execPath,
      "--no-env-file",
      `--config=${join(home, "cli", "empty-bunfig.toml")}`,
      join(folder(), LAUNCHER_FILE),
      "--every",
      "20",
      "--cli",
      cli(),
    ])
    // Without that file, or without a CLI, no config is named, and the directory is still the home.
    const bare = loopCommand(join(folder(), LAUNCHER_FILE), 20, undefined, environment())
    expect(bare.cmd).toEqual([
      process.execPath,
      "--no-env-file",
      join(folder(), LAUNCHER_FILE),
      "--every",
      "20",
    ])
    expect(bare.cwd).toBe(home)
  })
})

describe("the files the job writes", () => {
  test.skipIf(posixOnly.skip)(
    "are owner only whatever the umask: the folder 0700, the launcher, record, failure line and cloud marker 0600",
    async () => {
      const umask = process.umask(0)
      try {
        await configure({ autosync: true })
        await reconcile({ bootstrap: true })
        expect(modeOf(folder())).toBe(0o700)
        expect(modeOf(join(folder(), LAUNCHER_FILE))).toBe(0o600)
        expect(modeOf(join(folder(), SCHEDULE_FILE))).toBe(0o600)
        await reconcile({ bootstrap: true }, { cron: fakeCron({ fail: "crontab: denied" }).cron })
        // A failed registration leaves its line, which has the same mode.
        await reconcile({ bootstrap: true, undo: true })
        await reconcile({ bootstrap: true }, { cron: fakeCron({ fail: "crontab: denied" }).cron })
        expect(modeOf(join(folder(), NOTICE_FILE))).toBe(0o600)
        const { loop } = fakeLoop()
        await reconcile({ bootstrap: true, cloud: true }, { loop })
        expect(modeOf(join(folder(), "cloud.json"))).toBe(0o600)
        expect(modeOf(folder())).toBe(0o700)
      } finally {
        process.umask(umask)
      }
    },
  )

  test.skipIf(posixOnly.skip)(
    "that an earlier run or another program left open are tightened, and a link in the folder is left alone",
    async () => {
      await configure({ autosync: true })
      const { cron, calls } = fakeCron()
      await reconcile({ bootstrap: true }, { cron })
      const victim = join(home, "victim.txt")
      await writeFile(victim, "mine", { mode: 0o666 })
      await chmod(victim, 0o666)
      await symlink(victim, join(folder(), "linked"))
      await writeFile(join(folder(), "machine.json"), "{}", { mode: 0o644 })
      await chmod(folder(), 0o777)
      await chmod(join(folder(), LAUNCHER_FILE), 0o666)
      await chmod(join(folder(), SCHEDULE_FILE), 0o644)
      // The job is current, and a run that finds it so still closes what was open.
      expect(await reconcile({ bootstrap: false }, { cron })).toEqual({
        kind: "current",
        minutes: 30,
      })
      expect(modeOf(folder())).toBe(0o700)
      for (const name of [LAUNCHER_FILE, SCHEDULE_FILE, "machine.json"])
        expect(modeOf(join(folder(), name))).toBe(0o600)
      expect(modeOf(victim)).toBe(0o666)
      expect(await readFile(victim, "utf8")).toBe("mine")
      expect(calls).toHaveLength(1)
    },
  )

  test("replace a link at their name and never write through it", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    await mkdir(folder(), { recursive: true, mode: 0o700 })
    const victim = join(home, "victim.txt")
    await writeFile(victim, "mine", FILE)
    for (const name of [LAUNCHER_FILE, SCHEDULE_FILE, NOTICE_FILE])
      await symlink(victim, join(folder(), name))
    await reconcile({ bootstrap: true })
    // A registration that works takes the failure line away, and a link at its name with it.
    expect(existsSync(join(folder(), NOTICE_FILE))).toBe(false)
    for (const name of [LAUNCHER_FILE, SCHEDULE_FILE])
      expect(lstatSync(join(folder(), name)).isSymbolicLink()).toBe(false)
    // One that fails writes the line over a link.
    await symlink(victim, join(folder(), NOTICE_FILE))
    await configure({ autosync: true, syncInterval: 60 })
    await reconcile({ bootstrap: true }, { cron: fakeCron({ fail: "crontab: denied" }).cron })
    expect(lstatSync(join(folder(), NOTICE_FILE)).isSymbolicLink()).toBe(false)
    expect(await readFile(join(folder(), NOTICE_FILE), "utf8")).toContain("crontab: denied")
    // The cloud marker, in a container.
    await symlink(victim, join(folder(), "cloud.json"))
    await reconcile({ bootstrap: true, cloud: true }, { loop: fakeLoop().loop })
    expect(lstatSync(join(folder(), "cloud.json")).isSymbolicLink()).toBe(false)
    expect(await readFile(victim, "utf8")).toBe("mine")
  })

  test("include the sent marker, which the sync replaces and never writes through a link", async () => {
    const data = await folderOfTheAccount("data")
    const victim = join(home, "victim.txt")
    await writeFile(victim, "mine", FILE)
    await symlink(victim, join(data, "sent"))
    const startedAt = Date.UTC(2026, 0, 2, 3, 4, 5)
    await Effect.runPromise(markSent(data, startedAt))
    expect(await readFile(victim, "utf8")).toBe("mine")
    expect(lstatSync(join(data, "sent")).isSymbolicLink()).toBe(false)
    expect(statSync(join(data, "sent")).mtimeMs).toBe(startedAt)
    // A marker that is not a link is written again, with the time of the new sync.
    await Effect.runPromise(markSent(data, startedAt + 60_000))
    expect(statSync(join(data, "sent")).mtimeMs).toBe(startedAt + 60_000)
    if (process.platform !== "win32") expect(modeOf(join(data, "sent"))).toBe(0o600)
  })
})

describe("HOLYAGENT_HOME", () => {
  test("a blank value is no value, the same for the config file and the telemetry folder", async () => {
    for (const blank of ["", "   ", "\t "]) {
      const env = environment({ HOLYAGENT_HOME: blank })
      expect(holyagentHome(env)).toBeUndefined()
      expect(userConfigFile(env)).toBe(join(home, ".holyagent", "config.json"))
      expect(userTelemetryFolder(env)).toBe(folder())
    }
    expect(holyagentHome(environment({ HOLYAGENT_HOME: ` ${home} ` }))).toBe(home)
    // The job registers below the home, not below a folder named with spaces in the working directory.
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron, env: environment({ HOLYAGENT_HOME: "   " }) })
    expect(calls).toHaveLength(1)
    expect(existsSync(join(folder(), LAUNCHER_FILE))).toBe(true)
    expect(existsSync(join(process.cwd(), "   "))).toBe(false)
  })

  test("a value that is not an absolute path gets no telemetry folder, so nothing is written for it", async () => {
    const env = environment({ HOLYAGENT_HOME: "relative/home" })
    expect(userTelemetryFolder(env)).toBeUndefined()
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: true }, { cron, env })).toEqual({ kind: "idle" })
    expect(calls).toEqual([])
    expect(existsSync(join(process.cwd(), "relative"))).toBe(false)
  })
})

describe("a failure the job reports", () => {
  const notice = () => join(folder(), NOTICE_FILE)

  const failure = [
    "\u001b[31mred\u001b[0m\u0007 bell\r\nsecond line\u2028third\u0000end",
    `cannot write @HOME@/.holyagent/telemetry/schedule.json: ${"x".repeat(5000)}`,
  ].join("\n")

  test("is one short line without control characters, with the home folder shown as ~", async () => {
    await configure({ autosync: true })
    const detailed = failure.replaceAll("@HOME@", home)
    const outcome = await reconcile(
      { bootstrap: true },
      { cron: fakeCron({ fail: detailed }).cron },
    )
    expect(outcome.kind).toBe("failed")
    const detail = outcome.kind === "failed" ? outcome.detail : ""
    const line = await readFile(notice(), "utf8")
    expect(line.endsWith("\n")).toBe(true)
    for (const text of [detail, line.trimEnd()]) {
      expect(text.length).toBeLessThanOrEqual(200)
      expect(text).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u)
      expect(text).not.toContain(home)
    }
    expect(line.trimEnd()).toBe(detail)
    expect(await Effect.runPromise(describeSchedule(environment()))).toBe(
      `on, but registering the job failed: ${detail}`,
    )
  })

  test("is bounded again when it is read, whatever wrote the file", async () => {
    await configure({ autosync: true })
    await mkdir(folder(), { recursive: true })
    await writeFile(notice(), `\u001b]0;title\u0007 first\r\n${"y".repeat(900)}\n`)
    const shown = await Effect.runPromise(describeSchedule(environment()))
    const line = shown.replace("on, but registering the job failed: ", "")
    expect(line.length).toBeLessThanOrEqual(200)
    expect(line).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u)
  })

  test("is cut on a character, not in the middle of one", () => {
    const line = boundedLine("😀".repeat(500))
    expect(Array.from(line)).toHaveLength(200)
    expect(line.endsWith("…")).toBe(true)
    expect(boundedLine("a\tb\n\nc  d")).toBe("a b c d")
    expect(boundedLine("/home/a/x /home/a/y", "/home/a")).toBe("~/x ~/y")
  })
})

describe("an undo", () => {
  test("asks the scheduler to remove the entry even when its record and launcher are gone", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    // The entry outlived the files that setup made, which a person deleted.
    expect(await reconcile({ bootstrap: true, undo: true }, { cron })).toEqual({ kind: "idle" })
    expect(calls).toEqual([`remove ${SCHEDULE_TITLE}`])
    // A run that is no undo, with nothing wanted and nothing there, asks the scheduler for nothing.
    const quiet = fakeCron()
    await configure({ autosync: false })
    expect(await reconcile({ bootstrap: true }, { cron: quiet.cron })).toEqual({ kind: "idle" })
    expect(quiet.calls).toEqual([])
  })

  test("does not fail, or say anything, when the scheduler has nothing to remove or cannot be used", async () => {
    await configure({ autosync: true })
    const failing = fakeCron({ fail: "crontab: no crontab for someone" })
    expect(await reconcile({ bootstrap: true, undo: true }, { cron: failing.cron })).toEqual({
      kind: "idle",
    })
    expect(failing.calls).toEqual([`remove ${SCHEDULE_TITLE}`])
    expect(await reconcile({ bootstrap: true, undo: true }, { cron: undefined })).toEqual({
      kind: "idle",
    })
    // With a dry run it asks nothing.
    const dry = fakeCron()
    expect(
      await reconcile({ bootstrap: true, undo: true, dryRun: true }, { cron: dry.cron }),
    ).toEqual({ kind: "idle" })
    expect(dry.calls).toEqual([])
  })

  test("says the job was removed when a record was there, as before", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    expect(await reconcile({ bootstrap: true, undo: true }, { cron })).toEqual({ kind: "removed" })
    expect(calls.at(-1)).toBe(`remove ${SCHEDULE_TITLE}`)
  })
})

describe("the launcher an older HolyAgent finds", () => {
  const launcherFile = () => join(folder(), LAUNCHER_FILE)
  const withVersion = (version: string) =>
    LAUNCHER_TEXT.replace(/^\/\/ HolyAgent \S+ launcher/, `// HolyAgent ${version} launcher`)

  test("is left alone when a newer HolyAgent wrote it, and the job stays current", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    const newer = withVersion("999.0.0")
    await writeFile(launcherFile(), newer, { mode: 0o600 })
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "current", minutes: 30 })
    expect(await reconcile({ bootstrap: false }, { cron })).toEqual({
      kind: "current",
      minutes: 30,
    })
    expect(await readFile(launcherFile(), "utf8")).toBe(newer)
    expect(calls).toHaveLength(1)
  })

  test("is replaced when an older HolyAgent or none that names itself wrote it", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await writeFile(launcherFile(), withVersion("0.0.1"), { mode: 0o600 })
    expect(await reconcile({ bootstrap: false }, { cron })).toMatchObject({ kind: "registered" })
    expect(await readFile(launcherFile(), "utf8")).toBe(LAUNCHER_TEXT)
    await writeFile(launcherFile(), "// no header\n", { mode: 0o600 })
    expect(await reconcile({ bootstrap: false }, { cron })).toMatchObject({ kind: "registered" })
    expect(await readFile(launcherFile(), "utf8")).toBe(LAUNCHER_TEXT)
    expect(calls).toHaveLength(3)
  })
})

describe.skipIf(process.platform === "win32")("the account's private group", () => {
  /** The group that files made in the scratch home have, which stands for the account's own. */
  const ownGroup = () => statSync(home).gid

  test("is the only group whose write bit trustedPath accepts, and never together with the write bit of others", async () => {
    const shared = join(home, "shared")
    await mkdir(shared, FOLDER)
    const gid = ownGroup()
    await chmod(shared, 0o775)
    expect(trustedPath(shared, home, gid)).toBe(true)
    // Another group, or none: the group's write bit counts.
    expect(trustedPath(shared, home, gid + 1)).toBe(false)
    expect(trustedPath(shared, home)).toBe(false)
    // The group's own bit set or not, others writing is never accepted.
    for (const mode of [0o757, 0o777, 0o702]) {
      await chmod(shared, mode)
      expect(trustedPath(shared, home, gid)).toBe(false)
    }
    await chmod(shared, 0o755)
    expect(trustedPath(shared, home)).toBe(true)
  })

  test("decides which folders and which CLI a setup run saves for the job", async () => {
    await configure({ autosync: true })
    const claude = await folderOfTheAccount("claude")
    await chmod(claude, 0o775)
    await chmod(cli(), 0o664)
    const saved = async (privateGid: number | undefined) => {
      await reconcile({ bootstrap: true, undo: true })
      await reconcile(
        { bootstrap: true },
        { env: environment({ CLAUDE_CONFIG_DIR: claude }), privateGid },
      )
      return await record()
    }
    expect(await saved(ownGroup())).toMatchObject({
      env: { CLAUDE_CONFIG_DIR: claude },
      cli: cli(),
    })
    // Shared with another group, or the account has none: neither is saved.
    for (const privateGid of [ownGroup() + 1, undefined]) {
      const kept = await saved(privateGid)
      expect(kept.env).toEqual({})
      expect(kept).not.toHaveProperty("cli")
    }
  })

  test("counts the primary group as private only when it is named like the user", () => {
    expect(privateGidFrom("ana", "1000", "ana")).toBe(1000)
    // A shared group, a group the database does not know, a user with no name or a gid that is no number.
    expect(privateGidFrom("ana", "20", "staff")).toBeUndefined()
    expect(privateGidFrom("ana", "1000", undefined)).toBeUndefined()
    expect(privateGidFrom("", "1000", "")).toBeUndefined()
    expect(privateGidFrom("ana", "x", "ana")).toBeUndefined()
  })

  test.skipIf(process.platform !== "linux")(
    "is read from the account database: the primary group counts only when it is named like the user",
    async () => {
      const lines = async (file: string) =>
        (await readFile(file, "utf8")).split("\n").map((line) => line.split(":"))
      const passwd = (await lines("/etc/passwd")).find(
        (fields) => fields[2] === String(process.getuid?.()),
      )
      const group = (await lines("/etc/group")).find((fields) => fields[2] === passwd?.[3])
      // A machine whose accounts or groups live in a directory service has no file to compare.
      if (passwd === undefined || group === undefined) return
      expect(privateGroupId()).toBe(group[0] === passwd[0] ? Number(passwd[3]) : undefined)
    },
  )
})

describe.skipIf(process.platform === "win32")("what the launcher refused", () => {
  const notice = () => join(folder(), NOTICE_FILE)
  const refusal = `${LAUNCHER_REFUSED}the saved CLI (writable by its group)`

  test("stays through a setup run that registers nothing new, one that changes the period and one that fails, until the launcher or a failed registration replaces it", async () => {
    await configure({ autosync: true })
    expect(await reconcile({ bootstrap: true })).toMatchObject({ kind: "registered" })
    await writeFile(notice(), `${refusal}\n`, { mode: 0o600 })
    // A job that is current, a new period, a stray run: the line is about the last sync.
    expect(await reconcile({ bootstrap: true })).toMatchObject({ kind: "current" })
    expect(await readFile(notice(), "utf8")).toBe(`${refusal}\n`)
    await configure({ autosync: true, syncInterval: 60 })
    expect(await reconcile({ bootstrap: true })).toMatchObject({ kind: "registered" })
    expect(await readFile(notice(), "utf8")).toBe(`${refusal}\n`)
    expect(await reconcile({ bootstrap: false })).toMatchObject({ kind: "current" })
    expect(await readFile(notice(), "utf8")).toBe(`${refusal}\n`)
    // A registration that fails writes its own line, which a registration that works removes.
    await configure({ autosync: true, syncInterval: 30 })
    const failing = fakeCron({ fail: "no crontab" }).cron
    expect(await reconcile({ bootstrap: true }, { cron: failing })).toMatchObject({
      kind: "failed",
    })
    expect(await readFile(notice(), "utf8")).toBe("no crontab\n")
    expect(await reconcile({ bootstrap: true })).toMatchObject({ kind: "registered" })
    expect(existsSync(notice())).toBe(false)
  })

  test("is shown by `telemetry` beside the job and by the session start notice, which says it was refused, not that registering failed", async () => {
    await configure({ autosync: true })
    await reconcile({ bootstrap: true })
    await writeFile(notice(), `${refusal}\n`, { mode: 0o600 })
    const described = await Effect.runPromise(describeSchedule(environment()))
    expect(described).toStartWith(`job ${SCHEDULE_TITLE} every 30 minutes`)
    expect(described).toEndWith(`; ${refusal}`)
    const text = await Effect.runPromise(scheduleNotice(environment()))
    expect(text).toContain("the saved CLI (writable by its group)")
    expect(text).toContain("refused")
    expect(text).not.toContain("could not be registered")
    // A failed registration beside a job that is registered is named as that.
    await writeFile(notice(), "no crontab\n", { mode: 0o600 })
    expect(await Effect.runPromise(describeSchedule(environment()))).toEndWith(
      "; the last registration failed: no crontab",
    )
  })
})

describe("a scheduled run", () => {
  const data = () => join(home, "data")
  const env = (extra: Record<string, string> = {}) =>
    environment({ CLAUDE_PLUGIN_DATA: data(), HOLYAGENT_TELEMETRY: "on", ...extra })
  const run = (extra: Record<string, string> = {}) =>
    Effect.runPromise(
      scheduledRun(env(extra), join(home, "cli", "holyagent-cli.js")).pipe(
        Effect.provideService(Cron, fakeCron().cron),
        Effect.provideService(CloudLoop, fakeLoop().loop),
      ),
    )

  test("syncs a harness that has the sync on and recording on", async () => {
    await mkdir(join(data(), "telemetry"), { recursive: true })
    await configure({ autosync: true })
    expect((await run()).synced).toEqual([{ harness: "claude", result: "synced" }])
  })

  test("refuses to sync when the user config turns telemetry off, whatever telemetry.autosync says", async () => {
    await mkdir(join(data(), "telemetry"), { recursive: true })
    await configure({ enable: false, autosync: true })
    expect((await run()).synced).toEqual([])
    // One harness's own value turns only that harness off.
    await writeFile(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { autosync: true }, claude: { telemetry: { enable: false } } }),
    )
    expect((await run()).synced).toEqual([])
    // The environment's opt-out reaches only a run that has it.
    await configure({ autosync: true })
    expect((await run({ HOLYAGENT_TELEMETRY: "off" })).synced).toEqual([])
    expect((await run()).synced).toEqual([{ harness: "claude", result: "synced" }])
  })
})
