import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readdir } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { completeSetup, scratch, writeGhStub } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-status-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, "bin"), { recursive: true })
})
afterEach(() => remove())

const OTHERS = ["0123456789ab", "ba9876543210"]
const URL = "https://github.com/octo/holyagent-telemetry"

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, ".claude"),
  PATH: [join(home, "bin"), dirname(process.execPath)].join(delimiter),
  TERM: "xterm",
  ...extra,
})

/** `setup status` on the agent CLI, as the setup skill runs it. */
const status = async (extra: Record<string, string> = {}) => {
  const result = await Effect.runPromise(
    run(
      ["setup", "status"],
      { cwd: home, env: environment(extra), stdin: Effect.succeed("") },
      "agent",
    ),
  )
  expect(result.code, result.stdout + result.stderr).toBe(0)
  return result.stdout
}

const files = async () => (await readdir(home, { recursive: true })).toSorted()

describe("setup status", () => {
  test("names nothing and asks nothing when everything is in place", async () => {
    await completeSetup(home)
    const text = await status()
    expect(text).toContain("open: []")
    expect(text).not.toContain("telemetry:")
    expect(text).not.toContain("apply")
  })

  test("asks how long to keep past conversations until a settings file says it, never in a cloud session", async () => {
    await completeSetup(home)
    const file = join(home, ".claude", "settings.json")
    const { cleanupPeriodDays: _days, ...rest } = (await Bun.file(file).json()) as Record<
      string,
      unknown
    >
    await Bun.write(file, JSON.stringify(rest))
    const text = await status()
    expect(text).toContain("open[1]: conversation history")
    expect(text).toContain("6 months (recommended): --history-days 180")
    expect(text).toContain("30 days, as now: --history-days 30")
    expect(await status({ CLAUDE_CODE_REMOTE: "true" })).not.toContain("--history-days")
    await Bun.write(file, JSON.stringify({ ...rest, cleanupPeriodDays: 365 }))
    expect(await status()).toContain("open: []")
  })

  test("lists an effort override as open, for the person to unset", async () => {
    await completeSetup(home)
    const text = await status({ CLAUDE_CODE_EFFORT_LEVEL: "max" })
    expect(text).toContain("open[1]: effort override")
    expect(text).toContain("CLAUDE_CODE_EFFORT_LEVEL is set in the environment; it overrides")
  })

  test.skipIf(process.platform === "win32")(
    "a private repository that other machines record into is offered as one confirmation, then the sync",
    async () => {
      const calls = await writeGhStub(home, { repository: "private", machines: OTHERS })
      const before = await files()
      const text = await status()
      expect(text).toContain(
        "octo/holyagent-telemetry exists and is private; 2 other machines record into it",
      )
      expect(text).toContain(
        "Record here the same way and share into octo/holyagent-telemetry, as 2 other machines already do?",
      )
      expect(text).toContain(`--telemetry true --telemetry-remote ${URL}`)
      expect(text).toContain("--telemetry-autosync true")
      // The full questions stay for a person who declines the confirmation.
      expect(text).toContain("Where should the records be shared?")
      // Read-only: gh only read, and nothing was written but gh's own log.
      expect((await calls()).some((line) => /create|clone|push|--method/.test(line))).toBe(false)
      expect((await files()).filter((file) => !before.includes(file))).toEqual(["gh.log"])
    },
  )

  test.skipIf(process.platform === "win32")(
    "a private repository without records offers itself as the remote and asks the full questions",
    async () => {
      await writeGhStub(home, { repository: "private" })
      const text = await status()
      expect(text).toContain("octo/holyagent-telemetry exists and is private; no other machine")
      expect(text).toContain(
        `Your existing private repository octo/holyagent-telemetry: --telemetry-remote ${URL}`,
      )
      expect(text).not.toContain("Record here the same way")
      expect(text).not.toContain("--telemetry-remote create")
      expect(text).toContain("Record how HolyAgent's own commands and hooks run on this machine?")
    },
  )

  test.skipIf(process.platform === "win32")(
    "a repository that is not private is said so and never offered",
    async () => {
      await writeGhStub(home, { repository: "public", machines: OTHERS })
      const text = await status()
      expect(text).toContain("is not private, so it is not offered")
      expect(text).not.toContain(`--telemetry-remote ${URL}`)
    },
  )

  test.skipIf(process.platform === "win32")(
    "no repository, no gh and gh signed out each ask the full questions and say what was found",
    async () => {
      const none = await writeGhStub(home, { repository: "none" })
      const empty = await status()
      expect(empty).toContain("gh is signed in as octo; octo/holyagent-telemetry does not exist")
      expect(empty).toContain("--telemetry-remote create")
      expect((await none()).some((line) => /create/.test(line))).toBe(false)
      await writeGhStub(home, { signedIn: false })
      const out = await status()
      expect(out).toContain("gh is not signed in to github.com")
      expect(out).toContain("--telemetry-remote create")
      expect(out).toContain("Record how HolyAgent's own commands and hooks run on this machine?")
      await Bun.file(join(home, "bin", "gh")).delete()
      const missing = await status()
      expect(missing).toContain("gh is not installed")
      expect(missing).toContain("--telemetry-remote create")
    },
  )

  test("a telemetry choice that exists keeps the question out, a remote included", async () => {
    await completeSetup(home)
    await Bun.write(join(home, ".holyagent", "config.json"), "{}")
    expect(await status()).toContain("telemetry:")
    await mkdir(join(home, ".holyagent", "telemetry"), { recursive: true })
    await Bun.write(
      join(home, ".holyagent", "telemetry", "remote.json"),
      JSON.stringify({ url: "https://example.com/me/records.git" }),
    )
    expect(await status()).not.toContain("telemetry:")
  })

  test("the release channel is a question in a cloud session and not in a local one", async () => {
    await completeSetup(home)
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { enable: true } }),
    )
    const local = await status()
    expect(local).not.toContain("channel")
    const cloud = await status({ CLAUDE_CODE_REMOTE: "true" })
    expect(cloud).toContain("channel:")
    expect(cloud).toContain("--channel latest")
    expect(cloud).toContain("claude.ai environment's setup script line")
    expect(existsSync(join(home, ".holyagent", "config.json"))).toBe(true)
  })

  test("lists what setup repairs by itself apart from the questions", async () => {
    const text = await status()
    expect(text).toContain("missing ctx7, user settings keys")
    expect(text).toContain("setup --keep-effort")
  })
})
