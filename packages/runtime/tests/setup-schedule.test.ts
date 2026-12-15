import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import launcher from "../src/telemetry/launcher.txt" with { type: "text" }
import { CloudLoop, Cron, type CronApi, type LoopApi } from "../src/telemetry/schedule.ts"
import { scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-schedule-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, "bin"), { recursive: true })
})
afterEach(() => remove())

const userConfig = () => join(home, ".holyagent", "config.json")
const launcherFile = () => join(home, ".holyagent", "telemetry", "sync.ts")
const readConfig = async (): Promise<Record<string, unknown>> =>
  existsSync(userConfig()) ? (JSON.parse(await readFile(userConfig(), "utf8")) as never) : {}
const configure = async (config: unknown) => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(userConfig(), JSON.stringify(config))
}

/** What the scheduler and the cloud loop were asked, with the machine's own left alone. */
const services = (options: { cron?: "none" | "fails" } = {}) => {
  const calls: string[] = []
  const starts: Array<{ launcher: string; minutes: number }> = []
  const cron: CronApi = Object.assign(
    (script: string, pattern: string, title: string) => {
      calls.push(`register ${title} ${pattern} ${script}`)
      return options.cron === "fails"
        ? Promise.reject(new Error("crontab refused"))
        : Promise.resolve()
    },
    {
      remove: (title: string) => {
        calls.push(`remove ${title}`)
        return Promise.resolve()
      },
    },
  )
  const loop: LoopApi = {
    start: (script, minutes) =>
      Effect.sync(() => {
        starts.push({ launcher: script, minutes })
      }),
  }
  return { cron: options.cron === "none" ? undefined : cron, loop, calls, starts }
}

/** The public entry, with the scheduler and the cloud loop of `fake` in place of the machine's. */
const setup = (
  argv: ReadonlyArray<string>,
  fake: ReturnType<typeof services>,
  extra: Record<string, string> = {},
) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: home,
        env: {
          HOME: home,
          USERPROFILE: home,
          CLAUDE_CONFIG_DIR: join(home, "claude"),
          CODEX_HOME: join(home, "codex"),
          PATH: [join(home, "bin"), dirname(process.execPath)].join(delimiter),
          TERM: "xterm",
          GIT_CONFIG_GLOBAL: join(home, "no-gitconfig"),
          GIT_CONFIG_NOSYSTEM: "1",
          ...extra,
        },
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("setup must not read stdin"),
        setupTui: () => Effect.die("setup must not open the TUI"),
      },
      "public",
    ).pipe(Effect.provideService(Cron, fake.cron), Effect.provideService(CloudLoop, fake.loop)),
  )

const CLAUDE = ["setup", "claude", "--non-interactive", "--skip-ctx7"] as const
const TITLE = "holyagent-telemetry-sync"

describe("setup and the background sync job", () => {
  test("registers the machine's job with Bun.cron when it turns telemetry.autosync on", async () => {
    const fake = services()
    const result = await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("+ telemetry: background sync is on (telemetry.autosync true)")
    expect(result.stdout).toContain(
      "+ telemetry: registered the background sync job with Bun.cron, every 30 minutes (cron */30 * * * *)",
    )
    expect(fake.calls).toEqual([`register ${TITLE} */30 * * * * ${launcherFile()}`])
    expect(await readFile(launcherFile(), "utf8")).toBe(launcher)
  })

  test("a later setup applies a changed telemetry.syncInterval, and says nothing new when the job is current", async () => {
    const fake = services()
    await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    await configure({ telemetry: { autosync: true, syncInterval: 10 } })
    const changed = await setup([...CLAUDE], fake)
    expect(changed.stdout).toContain(
      "+ telemetry: registered the background sync job again with Bun.cron, every 10 minutes instead of every 30 minutes (cron */10 * * * *)",
    )
    const current = await setup([...CLAUDE], fake)
    expect(current.stdout).toContain(
      "= telemetry: background sync job already runs every 10 minutes",
    )
    expect(fake.calls).toEqual([
      `register ${TITLE} */30 * * * * ${launcherFile()}`,
      `register ${TITLE} */10 * * * * ${launcherFile()}`,
    ])
  })

  test("removes the job with Bun.cron.remove when it turns telemetry.autosync off", async () => {
    const fake = services()
    await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    const off = await setup([...CLAUDE, "--telemetry-autosync", "false"], fake)
    expect(off.stdout).toContain("- telemetry: removed the background sync job (Bun.cron.remove)")
    expect(fake.calls.at(-1)).toBe(`remove ${TITLE}`)
    expect(existsSync(launcherFile())).toBe(false)
  })

  test("--undo removes the job and leaves the telemetry settings as they are", async () => {
    const fake = services()
    await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    const undone = await setup(["setup", "claude", "--undo", "--non-interactive"], fake)
    expect(undone.code, undone.stdout + undone.stderr).toBe(0)
    expect(undone.stdout).toContain(
      "- telemetry: removed the background sync job (Bun.cron.remove)",
    )
    expect(fake.calls.at(-1)).toBe(`remove ${TITLE}`)
    expect(await readConfig()).toEqual({ telemetry: { autosync: true } })
    // The setting still wants it, so setup registers it again.
    const again = await setup([...CLAUDE], fake)
    expect(again.stdout).toContain("registered the background sync job with Bun.cron")
  })

  test("a dry run says what it would do and registers nothing", async () => {
    const fake = services()
    const choice = await setup([...CLAUDE, "--dry-run", "--telemetry-autosync", "true"], fake)
    expect(choice.stdout).toContain("~ telemetry: would turn the background sync on")
    await configure({ telemetry: { autosync: true } })
    const wanted = await setup([...CLAUDE, "--dry-run"], fake)
    expect(wanted.stdout).toContain(
      "+ telemetry: would register the background sync job with Bun.cron",
    )
    expect(fake.calls).toEqual([])
    expect(existsSync(launcherFile())).toBe(false)
  })

  test("says the background sync needs Bun when Bun.cron is not there, and still succeeds", async () => {
    const fake = services({ cron: "none" })
    const result = await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain(
      "~ telemetry: background sync is not scheduled: the background sync needs Bun with Bun.cron to schedule its job",
    )
    expect(existsSync(launcherFile())).toBe(false)
  })

  test("reports a scheduler that fails with a `!` line and exits 1", async () => {
    const fake = services({ cron: "fails" })
    const result = await setup([...CLAUDE, "--telemetry-autosync", "true"], fake)
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("! telemetry: background sync job: crontab refused")
  })

  test("with the sync off and no job, says nothing about a job", async () => {
    const fake = services()
    const result = await setup([...CLAUDE], fake)
    expect(result.stdout).not.toMatch(/background sync/)
    expect(fake.calls).toEqual([])
  })

  test("in a container with no scheduler it starts the loop at the interval, with no job and the Claude Code line", async () => {
    await configure({ telemetry: { syncInterval: 20 } })
    const fake = services()
    const result = await setup([...CLAUDE, "--cloud", "--telemetry-autosync", "true"], fake, {
      CLAUDE_CODE_REMOTE: "true",
    })
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain(
      "+ telemetry: started the background sync loop of this cloud container, every 20 minutes",
    )
    expect(fake.calls).toEqual([])
    expect(fake.starts).toEqual([{ launcher: launcherFile(), minutes: 20 }])
  })

  test("the Codex cloud line marks the home as a cloud one and starts the loop", async () => {
    const fake = services()
    const result = await setup(
      [
        "setup",
        "codex",
        "--cloud",
        "--non-interactive",
        "--skip-ctx7",
        "--telemetry-autosync",
        "true",
      ],
      fake,
    )
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readFile(join(home, ".holyagent", "telemetry", "cloud.json"), "utf8")).toContain(
      "cloud",
    )
    expect(fake.calls).toEqual([])
    expect(fake.starts).toEqual([{ launcher: launcherFile(), minutes: 30 }])
  })
})
