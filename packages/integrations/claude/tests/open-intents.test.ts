import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { openIntentsNotice, otherOpenIntents } from "../../../core/src/domain/reminder.ts"
import {
  after,
  assignment,
  intent,
  PROCESS_TIMEOUT_MS,
  running,
  succeeded,
} from "../../../runtime/tests/fixtures.ts"
import { completeSetup } from "../../../runtime/tests/setup-fixture.ts"
import { freshPlugin } from "./built.ts"
import { BUN_FOLDER, pathEnv } from "./host.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

let home: string
let data: string
let plugin: string

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "holyagent-open-home-"))
  data = await mkdtemp(join(tmpdir(), "holyagent-open-data-"))
  await completeSetup(home)
  plugin = await freshPlugin()
})
afterAll(() =>
  Promise.all([
    rm(home, { recursive: true, force: true }),
    rm(data, { recursive: true, force: true }),
  ]),
)

const run = async (
  script: string,
  args: ReadonlyArray<string>,
  stdin: string,
  cwd: string,
  env: Record<string, string> = {},
) => {
  const result =
    await $`${process.execPath} --no-env-file ${join(plugin, "scripts", script)} ${args} < ${new Response(stdin)}`
      .cwd(cwd)
      .env({
        ...pathEnv([BUN_FOLDER]),
        HOME: home,
        USERPROFILE: home,
        CLAUDE_PLUGIN_DATA: data,
        HOLYAGENT_TELEMETRY: "on",
        ...env,
      })
      .quiet()
      .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

const createIntent = async (cwd: string, objective: string, env: Record<string, string> = {}) => {
  const made = await run(
    "holyagent.js",
    ["intent", "create"],
    JSON.stringify({ objective }),
    cwd,
    env,
  )
  expect(made.code).toBe(0)
  const id = /id: (\S+)/.exec(made.stdout)?.[1]
  expect(id).toBeDefined()
  return id ?? ""
}

const sessionStart = async (cwd: string, session: string) => {
  const result = await run(
    "hook.js",
    ["hook", "session-start"],
    JSON.stringify({
      hook_event_name: "SessionStart",
      source: "startup",
      session_id: session,
      agent_type: "holyagent",
    }),
    cwd,
  )
  expect(result).toMatchObject({ stderr: "", code: 0 })
  return result.stdout === ""
    ? ""
    : (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
        .hookSpecificOutput.additionalContext
}

/** Every file below a folder with its content, for a before and after comparison. */
const snapshot = async (folder: string): Promise<Record<string, string>> => {
  const names = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) =>
    entry.isFile(),
  )
  return Object.fromEntries(
    await Promise.all(
      names.map(async (entry) => {
        const path = join(entry.parentPath, entry.name)
        return [path, await readFile(path, "utf8")] as const
      }),
    ),
  )
}

const NOTICE = "Open Intents from other sessions"

describe("the open Intents notice of the session-start hook", () => {
  test("marks an Intent idle for 7 days or more as stale and recommends closing or parking it, through the real hooks", async () => {
    const project = await mkdtemp(join(tmpdir(), "holyagent-open-stale-"))
    try {
      const old = await createIntent(project, "Left behind")
      const young = await createIntent(project, "Still warm")
      await createIntent(project, "In use")
      const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
      for (const [id, days] of [
        [old, 10],
        [young, 2],
      ] as const) {
        const file = (await readdir(join(project, ".holyagent", "intents"))).find((name) =>
          name.endsWith(id.replace(/^intent-/, "")),
        )
        const path = join(project, ".holyagent", "intents", file ?? "", "intent.json")
        const stored = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>
        await Bun.write(path, JSON.stringify({ ...stored, createdAt: ago(days) }, null, 2))
      }
      const text = await sessionStart(project, "stale")
      const lines = text.split("\n")
      expect(lines.find((line) => line.startsWith(`- ${old}:`))).toMatch(/, stale: idle 10 days$/)
      expect(lines.find((line) => line.startsWith(`- ${young}:`))).toMatch(
        /: last activity \d{4}-\d\d-\d\dT[\d:.]+Z$/,
      )
      // The status holds each objective, so the notice does not say it again.
      expect(text.split("Left behind")).toHaveLength(2)
      expect(lines).toContain(
        "1 stale (idle 7 days or more): close each that is done, or ask the user whether to park it.",
      )
    } finally {
      await rm(project, { recursive: true, force: true })
    }
  })

  test("leaves out the Intents this session opened or used, and reads without changing anything", async () => {
    const project = await mkdtemp(join(tmpdir(), "holyagent-open-used-"))
    try {
      const env = { CLAUDE_CODE_SESSION_ID: "session-own" }
      const own = await createIntent(project, "Mine", env)
      await createIntent(project, "Also mine", env)
      const before = await snapshot(project)
      expect(await sessionStart(project, "session-own")).not.toContain(NOTICE)
      const other = await sessionStart(project, "session-other")
      expect(other).toContain(NOTICE)
      expect(other).toContain(own)
      expect(await snapshot(project)).toEqual(before)
    } finally {
      await rm(project, { recursive: true, force: true })
    }
  })
})

describe("the telemetry of the built hooks", () => {
  test("records in CLAUDE_PLUGIN_DATA, never in the plugin folder or the project", async () => {
    const project = await mkdtemp(join(tmpdir(), "holyagent-open-telemetry-"))
    try {
      const pluginBefore = (await readdir(plugin, { recursive: true })).toSorted()
      await sessionStart(project, "session-t")
      const events = join(data, "telemetry", "events")
      // One folder for the machine, with the day files in it.
      const [file] = (await readdir(events, { recursive: true })).filter((name) =>
        name.endsWith(".jsonl"),
      )
      expect(file).toMatch(/^[0-9a-f]{12}\/\d{4}-\d\d-\d\d\.jsonl$/)
      const lines = (await readFile(join(events, file ?? ""), "utf8")).split("\n").filter(Boolean)
      const record = JSON.parse(lines.at(-1) ?? "{}") as Record<string, unknown>
      expect(record).toMatchObject({ command: "hook session-start", exit: 0, harness: "claude" })
      expect(Object.keys(record).toSorted()).toEqual(
        ["at", "command", "exit", "harness", "machine", "ms", "os", "version"].toSorted(),
      )
      expect(record["machine"]).toBe(file?.split("/")[0])
      expect((await readdir(plugin, { recursive: true })).toSorted()).toEqual(pluginBefore)
      expect(existsSync(join(project, ".claude"))).toBe(false)
      expect(JSON.stringify(await snapshot(project))).not.toContain("hook session-start")
    } finally {
      await rm(project, { recursive: true, force: true })
    }
  })
})

describe("the open Intents of other sessions", () => {
  const none = { branches: [], pulls: [] }
  const rows = (
    intents: Parameters<typeof otherOpenIntents>[0]["intents"],
    assignments: Parameters<typeof otherOpenIntents>[0]["assignments"] = [],
    links: Parameters<typeof otherOpenIntents>[1] = none,
    used: ReadonlyArray<string> = [],
  ) => otherOpenIntents({ intents, assignments }, links, new Set(used))

  test("skips closed Intents and the ones in use, and says nothing when none is left", () => {
    const closed = intent({ id: "intent-c", state: "Closed", closeReason: "done" })
    expect(rows([closed, intent()], [], none, ["intent-a"])).toEqual([])
    expect(openIntentsNotice([])).toBeUndefined()
    expect(rows([closed, intent()]).map(({ id }) => id)).toEqual(["intent-a"])
  })

  test("takes the last activity from the Assignments, commits and pull requests of the Intent", () => {
    const a = intent({ id: "intent-a" })
    const b = intent({ id: "intent-b", createdAt: after(-60) })
    const c = intent({ id: "intent-c", createdAt: after(-120) })
    const found = rows(
      [a, b, c],
      [
        succeeded({ id: "assignment-1", intentId: "intent-b" }),
        running({ id: "assignment-2", intentId: "intent-a", createdAt: after(1) }),
        assignment({ id: "assignment-3", intentId: "intent-c", createdAt: after(-100) }),
      ],
      {
        branches: [],
        pulls: [
          {
            id: "pull-1",
            intentId: "intent-c",
            number: 4,
            url: "https://example.test/pull/4",
            branch: "x",
            created: true,
            recordedAt: after(30),
          },
        ],
      },
    )
    expect(found.map(({ id, lastActivity }) => [id, lastActivity])).toEqual([
      ["intent-c", after(30)],
      ["intent-b", after(5)],
      ["intent-a", after(1)],
    ])
  })
})
