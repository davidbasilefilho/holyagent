import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { existsSync, utimesSync } from "node:fs"
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { Cron, type CronApi } from "../src/telemetry/job.ts"
import { type RunContext, recordRun, REGISTERING_FILE } from "../src/telemetry/record.ts"
import { SCHEDULE_FILE } from "../src/telemetry/schedule.ts"
import { scratch } from "./setup-fixture.ts"

// After an upgrade the background sync job is registered from the first run that may start
// background work: the Claude Code session start, or the first command of Pi and Codex. The run
// only decides and starts `telemetry register` in a process of its own, so these tests watch the
// process it would start (Bun.spawn is replaced) and inject the scheduler, as the setup tests do.

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-register-")
  home = made.directory
  remove = made.remove
})
afterEach(() => remove())

const SCRIPT = () => join(home, "scripts", "holyagent-cli.js")

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  HOLYAGENT_HOST: "claude",
  CLAUDE_PLUGIN_DATA: join(home, "data"),
  PI_CODING_AGENT_DIR: join(home, "pi-agent"),
  CODEX_HOME: join(home, "codex-home"),
  HOLYAGENT_TELEMETRY: "on",
  ...extra,
})

const userFolder = () => join(home, ".holyagent", "telemetry")
const marker = () => join(userFolder(), REGISTERING_FILE)

const configure = async (telemetry: Record<string, unknown>) => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(join(home, ".holyagent", "config.json"), JSON.stringify({ telemetry }))
}

/** What setup saved for a job that is registered, with the period it was registered for. */
const registered = async (minutes: number) => {
  await mkdir(userFolder(), { recursive: true })
  await writeFile(
    join(userFolder(), SCHEDULE_FILE),
    JSON.stringify({ minutes, cron: "*/30 * * * *", env: {} }),
  )
}

/** A `Bun.cron` that registers nothing: its presence is what the session checks. */
const cron: CronApi = Object.assign(() => Promise.resolve(), { remove: () => Promise.resolve() })

interface Started {
  readonly cmd: ReadonlyArray<string>
  readonly options: Record<string, unknown>
  /** The harness the started process was told it runs for. */
  readonly host: string | undefined
}

/** Replaces `Bun.spawn` for the run, keeping what it was asked to start. */
const watching = async <A>(use: (started: Started[]) => Promise<A>) => {
  const started: Started[] = []
  const spawn = spyOn(Bun, "spawn").mockImplementation(((
    options: { cmd: string[] } & Record<string, unknown>,
  ) => {
    const env = options.env as Record<string, string> | undefined
    started.push({ cmd: options.cmd, options, host: env?.HOLYAGENT_HOST })
    return { unref: () => {} }
  }) as unknown as typeof Bun.spawn)
  try {
    return await use(started)
  } finally {
    spawn.mockRestore()
  }
}

/**
 * A run of `command` under `harness`, as the hook or CLI records it. `scheduler` is the `Bun.cron`
 * the runtime has: the injected one, none (`undefined`), or, left out, the real one behind the home
 * guard, which a scratch home never passes.
 */
const run = (
  command: string,
  options: {
    harness?: RunContext["harness"]
    env?: Record<string, string>
    scheduler?: CronApi | undefined
  } = {},
) => {
  const recorded = recordRun({
    command,
    durationMs: 1,
    exitCode: 0,
    harness: options.harness ?? "claude",
    env: environment({ HOLYAGENT_HOST: options.harness ?? "claude", ...options.env }),
    script: SCRIPT(),
  })
  return Effect.runPromise(
    "scheduler" in options
      ? recorded.pipe(Effect.provideService(Cron, options.scheduler))
      : recorded,
  )
}

const registerings = (started: ReadonlyArray<Started>) =>
  started.filter(({ cmd }) => cmd.at(-1) === "register")

describe("the job registered after an upgrade, from the session that finds it missing", () => {
  test("starts `telemetry register` from the session start in a process of its own, never waited for", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toHaveLength(1)
      const [one] = registerings(started)
      expect(one?.cmd.slice(-2)).toEqual(["telemetry", "register"])
      expect(one?.cmd).toContain(SCRIPT())
      expect(one?.options).toMatchObject({
        detached: true,
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      })
      expect(one?.host).toBe("claude")
    })
    expect(existsSync(marker())).toBe(true)
  })

  test("starts it without the harness folders of the session's environment, which a project can set for a session", async () => {
    await configure({ autosync: true })
    const planted = {
      CLAUDE_CONFIG_DIR: join(home, "planted", "claude"),
      BUN_INSTALL: join(home, "planted", "bun"),
      CODEX_HOME: join(home, "planted", "codex"),
      PI_CODING_AGENT_DIR: join(home, "planted", "pi"),
    }
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron, env: planted })
      const [one] = registerings(started)
      const given = one?.options.env as Record<string, string | undefined>
      for (const name of Object.keys(planted)) expect(given).not.toHaveProperty(name)
      // What the registration needs of the session is still there.
      expect(given).toMatchObject({
        HOME: home,
        HOLYAGENT_HOST: "claude",
        HOLYAGENT_TELEMETRY: "on",
      })
    })
  })

  test("registers again when the job has another period than telemetry.syncInterval", async () => {
    await configure({ autosync: true, syncInterval: 60 })
    await registered(30)
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toHaveLength(1)
    })
  })

  test("starts nothing when the job exists with the settings' period", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    await registered(15)
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toEqual([])
    })
    expect(existsSync(marker())).toBe(false)
  })

  test("starts nothing when no integration has the sync on, whatever the job says", async () => {
    await configure({ autosync: false })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toEqual([])
    })
    expect(existsSync(marker())).toBe(false)
  })

  test("starts nothing when the home guard refuses: a home that is not the account's own is never given a job", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      // No scheduler is injected, so the real Bun.cron would register for the account: the scratch
      // home is not the account's, and HOLYAGENT_HOME names another one.
      await run("hook session-start")
      await run("hook session-start", { env: { HOLYAGENT_HOME: home } })
      expect(registerings(started)).toEqual([])
    })
    expect(existsSync(marker())).toBe(false)
  })

  test("starts nothing when the runtime has no Bun.cron", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: undefined })
      expect(registerings(started)).toEqual([])
    })
    expect(existsSync(marker())).toBe(false)
  })

  test("starts nothing in a cloud container, where setup starts a loop, or with telemetry off", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron, env: { CLAUDE_CODE_REMOTE: "true" } })
      await run("hook session-start", { scheduler: cron, env: { HOLYAGENT_TELEMETRY: "off" } })
      expect(registerings(started)).toEqual([])
    })
    await configure({ enable: false, autosync: true })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toEqual([])
    })
  })

  test("is left to the first run of a session: other hooks and Claude Code's commands start nothing", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      await run("hook stop-reminder", { scheduler: cron })
      await run("hook pre-tool-use", { scheduler: cron })
      await run("intent show", { scheduler: cron })
      expect(registerings(started)).toEqual([])
    })
  })

  test("starts at most once per period, and again when the period has passed", async () => {
    await configure({ autosync: true, syncInterval: 15 })
    await watching(async (started) => {
      await run("hook session-start", { scheduler: cron })
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toHaveLength(1)
      const aged = new Date(Date.now() - 16 * 60 * 1000)
      utimesSync(marker(), aged, aged)
      await run("hook session-start", { scheduler: cron })
      expect(registerings(started)).toHaveLength(2)
    })
  })

  test("gives the period up when the process cannot be started, so the next session tries, and never fails the run", async () => {
    await configure({ autosync: true })
    const spawn = spyOn(Bun, "spawn").mockImplementation(() => {
      throw new Error("cannot start a process")
    })
    try {
      await run("hook session-start", { scheduler: cron })
      expect(
        spawn.mock.calls.filter(
          ([options]) => (options as unknown as { cmd: string[] }).cmd.at(-1) === "register",
        ),
      ).toHaveLength(1)
      expect(existsSync(marker())).toBe(false)
    } finally {
      spawn.mockRestore()
    }
    // The run still wrote its record.
    expect(
      (await readdir(join(home, "data", "telemetry", "events"), { recursive: true })).length,
    ).toBeGreaterThan(0)
  })

  test("is started by the first command under Pi and Codex, which have no session start the CLI sees", async () => {
    await configure({ autosync: true })
    for (const harness of ["pi", "codex"] as const) {
      await watching(async (started) => {
        await run("status", { harness, scheduler: cron })
        expect(registerings(started)).toHaveLength(1)
        expect(started[0]?.host).toBe(harness)
      })
      await rm(marker(), { force: true })
    }
  })

  test("is never started by the registration itself, the scheduled sync or the sync, and the first two are not recorded", async () => {
    await configure({ autosync: true })
    await watching(async (started) => {
      for (const command of ["telemetry register", "telemetry scheduled", "telemetry sync"])
        await run(command, { harness: "codex", scheduler: cron })
      expect(registerings(started)).toEqual([])
    })
    const events = join(home, "codex-home", "holyagent", "telemetry", "events")
    const lines = existsSync(events)
      ? (
          await Promise.all(
            (await readdir(events, { recursive: true }))
              .filter((name) => name.endsWith(".jsonl"))
              .map((name) => readFile(join(events, name), "utf8")),
          )
        ).join("")
      : ""
    expect(lines).toContain('"command":"telemetry sync"')
    expect(lines).not.toContain("telemetry register")
    expect(lines).not.toContain("telemetry scheduled")
  })
})
