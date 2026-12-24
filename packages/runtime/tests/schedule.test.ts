import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { SYNC_INTERVALS, syncCron } from "@holyagent/core/config/sync-interval.ts"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { inCloud, userTelemetryFolder } from "../src/telemetry/cloud.ts"
import { NOTICE_FILE } from "../src/telemetry/job.ts"
import { scheduleNotice } from "../src/telemetry/notice.ts"
import {
  CloudLoop,
  Cron,
  type CronApi,
  describeSchedule,
  LAUNCHER_FILE,
  LAUNCHER_TEXT,
  loopRefusal,
  type LoopApi,
  reconcileSchedule,
  type ReconcileOptions,
  SCHEDULE_FILE,
  SCHEDULE_TITLE,
} from "../src/telemetry/schedule.ts"
import { scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-schedule-")
  home = made.directory
  remove = made.remove
  // The CLI that runs a setup, and the Claude Code folder its environment names: both inside the
  // home and closed to other accounts, as the job requires of what it saves.
  await mkdir(join(home, "claude"), { recursive: true, mode: 0o755 })
  await mkdir(join(home, "cli"), { recursive: true, mode: 0o755 })
  await writeFile(cli(), "", { mode: 0o644 })
})
afterEach(() => remove())

/**
 * The CLI script that runs the reconcile in these tests (`Bun.main` is a test file outside the
 * home).
 */
const cli = () => join(home, "cli", "holyagent-cli.js")

/** The environment of a machine whose home is a scratch folder, so it is not the account's own. */
const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  ...extra,
})

const userConfig = () => join(home, ".holyagent", "config.json")
const folder = () => join(home, ".holyagent", "telemetry")

const configure = async (telemetry: Record<string, unknown>) => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(userConfig(), JSON.stringify({ telemetry }))
}

type Call =
  | {
      readonly op: "register"
      readonly script: string
      readonly pattern: string
      readonly title: string
    }
  | { readonly op: "remove"; readonly title: string }

/** A `Bun.cron` that writes nothing to the machine and keeps what it was asked. */
const fakeCron = (options: { readonly fail?: string } = {}) => {
  const calls: Call[] = []
  const check = () =>
    options.fail === undefined ? Promise.resolve() : Promise.reject(new Error(options.fail))
  const cron: CronApi = Object.assign(
    (script: string, pattern: string, title: string) => {
      calls.push({ op: "register", script, pattern, title })
      return check()
    },
    {
      remove: (title: string) => {
        calls.push({ op: "remove", title })
        return check()
      },
    },
  )
  return { cron, calls }
}

/** A cloud loop that starts nothing and keeps what it was asked. */
const fakeLoop = () => {
  const starts: Array<{ launcher: string; minutes: number; cli: string | undefined }> = []
  const loop: LoopApi = {
    start: (script, minutes, cli) =>
      Effect.sync(() => {
        starts.push({ launcher: script, minutes, cli })
      }),
  }
  return { loop, starts }
}

const reconcile = (
  options: ReconcileOptions,
  services: { cron?: CronApi | undefined; loop?: LoopApi; env?: Record<string, string> } = {},
) =>
  Effect.runPromise(
    reconcileSchedule(services.env ?? environment(), { cli: cli(), ...options }).pipe(
      Effect.provideService(Cron, "cron" in services ? services.cron : fakeCron().cron),
      Effect.provideService(CloudLoop, services.loop ?? fakeLoop().loop),
    ),
  )

describe("the machine's background sync job", () => {
  test("is registered with Bun.cron when telemetry.autosync is on, to run the launcher in the user telemetry folder", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    const outcome = await reconcile({ bootstrap: true }, { cron })
    expect(outcome).toEqual({ kind: "registered", minutes: 30, pattern: "*/30 * * * *" })
    expect(calls).toEqual([
      {
        op: "register",
        script: join(folder(), LAUNCHER_FILE),
        pattern: "*/30 * * * *",
        title: SCHEDULE_TITLE,
      },
    ])
    // The launcher is the TypeScript this version ships, and the folder holds nothing else of a
    // scheduler: no plist, task XML, systemd unit or crontab line was written by hand.
    expect(await readFile(join(folder(), LAUNCHER_FILE), "utf8")).toBe(LAUNCHER_TEXT)
    expect(JSON.parse(await readFile(join(folder(), SCHEDULE_FILE), "utf8"))).toEqual({
      minutes: 30,
      cron: "*/30 * * * *",
      cli: cli(),
      bun: process.execPath,
    })
    expect(userTelemetryFolder(environment())).toBe(folder())
  })

  for (const minutes of SYNC_INTERVALS)
    test(`follows telemetry.syncInterval ${minutes}: registered with the pattern ${syncCron(minutes)}`, async () => {
      await configure({ autosync: true, syncInterval: minutes })
      const { cron, calls } = fakeCron()
      await reconcile({ bootstrap: true }, { cron })
      expect(calls.map((call) => (call.op === "register" ? call.pattern : call.op))).toEqual([
        syncCron(minutes) ?? "",
      ])
    })

  test("falls back to 30 minutes for a value in the config no scheduler accepts", async () => {
    await configure({ autosync: true, syncInterval: 7 })
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: true }, { cron })).toMatchObject({ minutes: 30 })
    expect(calls).toHaveLength(1)
  })

  test("is left alone when it already matches the settings", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "current", minutes: 15 })
    expect(await reconcile({ bootstrap: false }, { cron })).toEqual({
      kind: "current",
      minutes: 15,
    })
    expect(calls).toHaveLength(1)
  })

  test("is registered again under the same title when telemetry.syncInterval changes, at the next setup or sync", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await configure({ autosync: true, syncInterval: 60 })
    // A scheduled run or a `telemetry sync` (bootstrap off) keeps the job as the settings say.
    expect(await reconcile({ bootstrap: false }, { cron })).toEqual({
      kind: "registered",
      minutes: 60,
      pattern: "0 * * * *",
      previous: 15,
    })
    expect(calls.map((call) => call.op)).toEqual(["register", "register"])
    expect(calls.map((call) => (call.op === "register" ? call.title : ""))).toEqual([
      SCHEDULE_TITLE,
      SCHEDULE_TITLE,
    ])
    expect(JSON.parse(await readFile(join(folder(), SCHEDULE_FILE), "utf8"))).toMatchObject({
      minutes: 60,
    })
  })

  test("is registered again when the launcher on disk is not this version's", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await writeFile(join(folder(), LAUNCHER_FILE), "// an older launcher\n")
    expect(await reconcile({ bootstrap: false }, { cron })).toMatchObject({ kind: "registered" })
    expect(await readFile(join(folder(), LAUNCHER_FILE), "utf8")).toBe(LAUNCHER_TEXT)
    expect(calls).toHaveLength(2)
  })

  test("is registered again when the Bun it was registered with is gone, as after an upgrade", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    const file = join(folder(), SCHEDULE_FILE)
    const { bun: _bun, ...older } = JSON.parse(await readFile(file, "utf8"))
    // The folder of the old version, and a record from before the path was kept.
    for (const record of [{ ...older, bun: join(home, "bun", "1.4.0", "bin", "bun") }, older]) {
      await writeFile(file, JSON.stringify(record))
      expect(await Effect.runPromise(describeSchedule(environment()))).toContain("is gone")
      expect(await reconcile({ bootstrap: false }, { cron })).toMatchObject({ kind: "registered" })
      expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ bun: process.execPath })
    }
    expect(calls).toHaveLength(3)
    expect(await Effect.runPromise(describeSchedule(environment()))).not.toContain("is gone")
  })

  test("is not registered by a scheduled run or a sync, which only keep an existing job: setup does", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: false }, { cron })).toEqual({ kind: "unscheduled" })
    expect(calls).toEqual([])
    expect(existsSync(join(folder(), LAUNCHER_FILE))).toBe(false)
  })

  test("is removed with Bun.cron.remove when the sync is turned off, with its launcher and record", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await configure({ autosync: false })
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "removed" })
    expect(calls.at(-1)).toEqual({ op: "remove", title: SCHEDULE_TITLE })
    expect(existsSync(join(folder(), LAUNCHER_FILE))).toBe(false)
    expect(existsSync(join(folder(), SCHEDULE_FILE))).toBe(false)
    // Nothing is left to remove, so a later run asks the scheduler for nothing.
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "idle" })
    expect(calls.filter((call) => call.op === "remove")).toHaveLength(1)
  })

  test("is removed by setup's undo whatever the settings say, and by opting out of telemetry", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    expect(await reconcile({ bootstrap: true, undo: true }, { cron })).toEqual({ kind: "removed" })
    expect(calls.at(-1)).toEqual({ op: "remove", title: SCHEDULE_TITLE })
    // The setting stays as it was, and a later setup registers the job again.
    expect(await reconcile({ bootstrap: true }, { cron })).toMatchObject({ kind: "registered" })
    expect(
      await reconcile(
        { bootstrap: false },
        { cron, env: environment({ HOLYAGENT_TELEMETRY: "off" }) },
      ),
    ).toEqual({ kind: "removed" })
  })

  test("is wanted while any integration has the sync on, and an integration's own value wins", async () => {
    await configure({ autosync: false })
    await writeFile(
      userConfig(),
      JSON.stringify({ telemetry: { autosync: false }, codex: { telemetry: { autosync: true } } }),
    )
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: true }, { cron })).toMatchObject({ kind: "registered" })
    await writeFile(
      userConfig(),
      JSON.stringify({ telemetry: { autosync: true }, claude: { telemetry: { autosync: false } } }),
    )
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "current", minutes: 30 })
    expect(calls).toHaveLength(1)
  })

  test("with a dry run decides and registers nothing", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: true, dryRun: true }, { cron })).toMatchObject({
      kind: "registered",
    })
    expect(calls).toEqual([])
    expect(existsSync(folder())).toBe(false)
    await reconcile({ bootstrap: true }, { cron })
    expect(await reconcile({ bootstrap: true, undo: true, dryRun: true }, { cron })).toEqual({
      kind: "removed",
    })
    expect(calls.filter((call) => call.op === "remove")).toEqual([])
  })

  test("says the sync needs Bun.cron when the runtime has none, and registers nothing", async () => {
    await configure({ autosync: true })
    const outcome = await reconcile({ bootstrap: true }, { cron: undefined })
    expect(outcome).toMatchObject({ kind: "refused" })
    expect(outcome.kind === "refused" ? outcome.reason : "").toContain("needs Bun")
  })

  test("reports a scheduler that fails without failing the caller, and keeps no record of a job it did not make", async () => {
    await configure({ autosync: true })
    const { cron } = fakeCron({ fail: "crontab: permission denied" })
    const outcome = await reconcile({ bootstrap: true }, { cron })
    expect(outcome).toMatchObject({ kind: "failed" })
    expect(outcome.kind === "failed" ? outcome.detail : "").toContain("crontab: permission denied")
    expect(existsSync(join(folder(), SCHEDULE_FILE))).toBe(false)
  })

  test("never touches the real scheduler for a home that is not the account's own", async () => {
    await configure({ autosync: true })
    // No Cron is provided: the live Bun.cron would be used, if the home were the account's.
    const outcome = await Effect.runPromise(reconcileSchedule(environment(), { bootstrap: true }))
    expect(outcome).toMatchObject({ kind: "refused" })
    const held = await Effect.runPromise(
      reconcileSchedule(environment({ HOLYAGENT_HOME: home }), { bootstrap: true, undo: true }),
    )
    expect(held.kind === "idle" || held.kind === "refused").toBe(true)
    expect(existsSync(join(folder(), LAUNCHER_FILE))).toBe(false)
  })

  test("is described by `telemetry`: off, the job and its period, or on with no job yet", async () => {
    expect(await Effect.runPromise(describeSchedule(environment()))).toBe("off")
    await configure({ autosync: true, syncInterval: 15 })
    // A home that is not the account's own is never given a job, and the line says why.
    expect(await Effect.runPromise(describeSchedule(environment()))).toContain(
      "no job is registered: this run's home is not the account's own",
    )
    expect(
      await Effect.runPromise(
        describeSchedule(environment()).pipe(Effect.provideService(Cron, fakeCron().cron)),
      ),
    ).toContain("no job is registered yet: the next session start registers it")
    await reconcile({ bootstrap: true })
    expect(await Effect.runPromise(describeSchedule(environment()))).toBe(
      `job ${SCHEDULE_TITLE} every 15 minutes (*/15 * * * *)`,
    )
    await configure({ autosync: true, syncInterval: 60 })
    expect(await Effect.runPromise(describeSchedule(environment()))).toContain("every 15 minutes")
    expect(await Effect.runPromise(describeSchedule(environment()))).toContain(
      "the setting says every 60",
    )
  })
})

describe("the home guard", () => {
  const job = new URL("../src/telemetry/job.ts", import.meta.url).pathname

  /**
   * What `ownsHome` says in a process whose own HOME is `processHome`, for a run whose home is
   * `runHome`: a sandbox sets HOME for the process, and Bun's `os.userInfo()` follows it.
   */
  const owns = async (processHome: string, runHome: string, extra: Record<string, string> = {}) => {
    const runner = join(home, "owns.ts")
    await writeFile(
      runner,
      `import { Effect } from "effect"
import { ownsHome } from ${JSON.stringify(job)}
const home = ${JSON.stringify(runHome)}
console.log(await Effect.runPromise(ownsHome({ HOME: home, USERPROFILE: home, ...${JSON.stringify(extra)} })))
`,
    )
    const child = Bun.spawn([process.execPath, "--no-env-file", runner], {
      env: { PATH: process.env.PATH ?? "", HOME: processHome, USERPROFILE: processHome },
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    const [out, err] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    expect(err).toBe("")
    return out.trim() === "true"
  }

  test("refuses a home that is not the account's even when the process itself runs with that HOME", async () => {
    // The sandbox case: the process and the run both have the scratch home, which Bun's own
    // os.userInfo() would then call the account's.
    expect(await owns(home, home)).toBe(false)
    expect(await owns(home, join(home, "other"))).toBe(false)
  })

  test.skipIf(process.platform !== "linux")(
    "accepts the home the account database names, and not with HOLYAGENT_HOME set",
    async () => {
      const uid = process.getuid?.()
      const entry = (await readFile("/etc/passwd", "utf8"))
        .split("\n")
        .map((line) => line.split(":"))
        .find((fields) => fields[2] === String(uid))
      // An account a directory service holds has no line here; the guard then refuses by design.
      if (entry?.[5] === undefined) return
      expect(await owns(home, entry[5])).toBe(true)
      expect(await owns(home, entry[5], { HOLYAGENT_HOME: home })).toBe(false)
    },
  )
})

describe("the CLI the job falls back on", () => {
  const record = async () => JSON.parse(await readFile(join(folder(), SCHEDULE_FILE), "utf8"))

  test("is the CLI that ran the registration, saved beside the launcher", async () => {
    await configure({ autosync: true })
    await reconcile({ bootstrap: true })
    expect(await record()).toMatchObject({ cli: cli() })
  })

  test("is not saved when it lies outside the account's home, where the launcher would refuse it", async () => {
    await configure({ autosync: true })
    // The running script of these tests is a file of the repository, outside the scratch home.
    expect(existsSync(Bun.main)).toBe(true)
    await Effect.runPromise(
      reconcileSchedule(environment(), { bootstrap: true }).pipe(
        Effect.provideService(Cron, fakeCron().cron),
        Effect.provideService(CloudLoop, fakeLoop().loop),
      ),
    )
    expect(await record()).not.toHaveProperty("cli")
  })

  test("is replaced by the next setup run, which registers nothing again for it", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    // A job registered earlier, by a CLI that has gone, or by none that was saved.
    await writeFile(
      join(folder(), SCHEDULE_FILE),
      JSON.stringify({ ...(await record()), cli: "/gone/cli.js" }),
    )
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "current", minutes: 30 })
    expect((await record()).cli).toBe(cli())
    const { cli: _saved, ...older } = await record()
    await writeFile(join(folder(), SCHEDULE_FILE), JSON.stringify(older))
    expect(await reconcile({ bootstrap: true }, { cron })).toEqual({ kind: "current", minutes: 30 })
    expect((await record()).cli).toBe(cli())
    expect(calls).toHaveLength(1)
  })

  test("stays what it was when a sync, not setup, registers the job again", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    const { cron } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await writeFile(
      join(folder(), SCHEDULE_FILE),
      JSON.stringify({ ...(await record()), cli: "/kept/cli.js" }),
    )
    await configure({ autosync: true, syncInterval: 60 })
    expect(await reconcile({ bootstrap: false }, { cron })).toMatchObject({ kind: "registered" })
    expect(await record()).toMatchObject({ minutes: 60, cli: "/kept/cli.js" })
  })
})

describe("a registration that fails", () => {
  const notice = () => join(folder(), NOTICE_FILE)

  test("leaves one line for `telemetry` and the next session start, which a registration that works takes away", async () => {
    await configure({ autosync: true })
    const failing = fakeCron({ fail: "crontab: permission denied\nsecond line" }).cron
    expect(await reconcile({ bootstrap: true }, { cron: failing })).toMatchObject({
      kind: "failed",
    })
    const line = (await readFile(notice(), "utf8")).trimEnd()
    expect(line).toContain("crontab: permission denied second line")
    expect(line).not.toContain("\n")
    expect(await Effect.runPromise(describeSchedule(environment()))).toBe(
      `on, but registering the job failed: ${line}`,
    )
    expect(await Effect.runPromise(scheduleNotice(environment()))).toContain(line)
    // This run could not have tried, so it neither writes nor takes the line away.
    expect(await reconcile({ bootstrap: true }, { cron: undefined })).toMatchObject({
      kind: "refused",
    })
    expect(existsSync(notice())).toBe(true)
    expect(await reconcile({ bootstrap: true }, { cron: fakeCron().cron })).toMatchObject({
      kind: "registered",
    })
    expect(existsSync(notice())).toBe(false)
    expect(await Effect.runPromise(scheduleNotice(environment()))).toBeUndefined()
  })

  test("is not told to a session that has no sync on, no job to register or telemetry off", async () => {
    await configure({ autosync: true })
    await reconcile({ bootstrap: true }, { cron: fakeCron({ fail: "no crontab" }).cron })
    expect(await Effect.runPromise(scheduleNotice(environment()))).toBeDefined()
    expect(
      await Effect.runPromise(scheduleNotice({ ...environment(), HOLYAGENT_TELEMETRY: "off" })),
    ).toBeUndefined()
    expect(
      await Effect.runPromise(scheduleNotice({ ...environment(), CLAUDE_CODE_REMOTE: "true" })),
    ).toBeUndefined()
    await configure({ autosync: false })
    expect(await Effect.runPromise(scheduleNotice(environment()))).toBeUndefined()
  })

  test("is taken away with the job", async () => {
    await configure({ autosync: true })
    await reconcile({ bootstrap: true }, { cron: fakeCron({ fail: "no crontab" }).cron })
    await configure({ autosync: false })
    await reconcile({ bootstrap: true }, { cron: fakeCron().cron })
    expect(existsSync(notice())).toBe(false)
  })
})

describe("the sync of a cloud container", () => {
  const cloud = () => environment({ CLAUDE_CODE_REMOTE: "true" })

  test("is a loop at the interval, started from the launcher, with no job registered", async () => {
    await configure({ autosync: true, syncInterval: 20 })
    const { cron, calls } = fakeCron()
    const { loop, starts } = fakeLoop()
    expect(await reconcile({ bootstrap: true }, { cron, loop, env: cloud() })).toEqual({
      kind: "loop",
      minutes: 20,
    })
    expect(calls).toEqual([])
    expect(starts).toMatchObject([{ launcher: join(folder(), LAUNCHER_FILE), minutes: 20 }])
    expect(await readFile(join(folder(), LAUNCHER_FILE), "utf8")).toBe(LAUNCHER_TEXT)
  })

  test("is refused on Node, whose run of the Bun launcher would start nothing, and allowed on Bun", () => {
    // The Bun global cannot be hidden from a test that runs on Bun, so the decision is checked on
    // its own; the loop's start asks it before anything is written or spawned.
    expect(loopRefusal(false)).toContain("Bun")
    expect(loopRefusal(true)).toBeUndefined()
  })

  test("starts nothing when the sync is off, in a dry run, or for a run that is not setup", async () => {
    const { loop, starts } = fakeLoop()
    await configure({ autosync: false })
    expect(await reconcile({ bootstrap: true }, { loop, env: cloud() })).toEqual({ kind: "idle" })
    await configure({ autosync: true })
    expect(
      await reconcile({ bootstrap: true, dryRun: true }, { loop, env: cloud() }),
    ).toMatchObject({
      kind: "loop",
    })
    expect(await reconcile({ bootstrap: false }, { loop, env: cloud() })).toEqual({ kind: "idle" })
    expect(starts).toEqual([])
  })

  test("is told by the cloud setup line for an environment with no other signal, Codex Cloud's", async () => {
    await configure({ autosync: true })
    const env = environment()
    expect(inCloud(env)).toBe(false)
    const { loop, starts } = fakeLoop()
    await reconcile({ bootstrap: true, cloud: true }, { loop })
    expect(inCloud(env)).toBe(true)
    expect(starts).toHaveLength(1)
    // From then on this home is a cloud one for every run, which registers no job.
    const { cron, calls } = fakeCron()
    expect(await reconcile({ bootstrap: true }, { cron, loop })).toMatchObject({ kind: "loop" })
    expect(calls).toEqual([])
  })

  test("takes the job away nowhere: a container has none to remove", async () => {
    await configure({ autosync: false })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true, undo: true }, { cron, env: cloud() })
    expect(calls).toEqual([])
  })
})

describe("telemetry scheduled and the settings run in process", () => {
  const host = (env: Record<string, string>) => ({
    cwd: home,
    env,
    stdin: Effect.succeed(""),
  })
  const telemetry = (argv: ReadonlyArray<string>, cron: CronApi | undefined) =>
    Effect.runPromise(
      run(argv, host({ ...environment(), HOLYAGENT_TELEMETRY: "on" }), "agent").pipe(
        Effect.provideService(Cron, cron),
        Effect.provideService(CloudLoop, fakeLoop().loop),
      ),
    )

  test("`telemetry sync` registers the job again after telemetry.syncInterval changed, and `telemetry scheduled` does too", async () => {
    await configure({ autosync: true, syncInterval: 30 })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await configure({ autosync: true, syncInterval: 10 })
    expect((await telemetry(["telemetry", "sync"], cron)).code).toBe(0)
    expect(calls.map((call) => (call.op === "register" ? call.pattern : call.op))).toEqual([
      "*/30 * * * *",
      "*/10 * * * *",
    ])
    await configure({ autosync: true, syncInterval: 5 })
    const scheduled = await telemetry(["telemetry", "scheduled"], cron)
    expect(scheduled.code).toBe(0)
    expect(calls.at(-1)).toMatchObject({ op: "register", pattern: "*/5 * * * *" })
  })

  test("`telemetry scheduled` takes the job away once no integration has the sync on, and never registers one", async () => {
    await configure({ autosync: true })
    const { cron, calls } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    await configure({ autosync: false })
    expect((await telemetry(["telemetry", "scheduled"], cron)).code).toBe(0)
    expect(calls.at(-1)).toEqual({ op: "remove", title: SCHEDULE_TITLE })
    await configure({ autosync: true })
    expect((await telemetry(["telemetry", "scheduled"], cron)).code).toBe(0)
    expect(calls.filter((call) => call.op === "register")).toHaveLength(1)
  })

  test("`telemetry register` registers the job, registers it again for a changed period, and takes it away with the sync", async () => {
    await configure({ autosync: true, syncInterval: 30 })
    const { cron, calls } = fakeCron()
    const first = await telemetry(["telemetry", "register"], cron)
    expect(first.code).toBe(0)
    expect(first.stdout).toContain(`job ${SCHEDULE_TITLE} every 30 minutes`)
    await configure({ autosync: true, syncInterval: 20 })
    expect((await telemetry(["telemetry", "register"], cron)).code).toBe(0)
    expect(calls.map((call) => (call.op === "register" ? call.pattern : call.op))).toEqual([
      "*/30 * * * *",
      "*/20 * * * *",
    ])
    await configure({ autosync: false })
    expect((await telemetry(["telemetry", "register"], cron)).code).toBe(0)
    expect(calls.at(-1)).toEqual({ op: "remove", title: SCHEDULE_TITLE })
  })

  test("`telemetry register` exits 0 when the scheduler fails or is missing, and says so in one line", async () => {
    await configure({ autosync: true })
    const missing = await telemetry(["telemetry", "register"], undefined)
    expect(missing.code).toBe(0)
    expect(missing.stdout).toContain("no job is registered: the background sync needs Bun")
    const failing = await telemetry(
      ["telemetry", "register"],
      fakeCron({ fail: "crontab: denied" }).cron,
    )
    expect(failing.code).toBe(0)
    expect(failing.stdout).toContain("on, but registering the job failed: ")
    expect(failing.stdout).toContain("crontab: denied")
  })

  test("`telemetry` shows how the sync is scheduled", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    const { cron } = fakeCron()
    await reconcile({ bootstrap: true }, { cron })
    const shown = await telemetry(["telemetry"], cron)
    expect(shown.stdout).toContain(`job ${SCHEDULE_TITLE} every 15 minutes`)
  })
})
