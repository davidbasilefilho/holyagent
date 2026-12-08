import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { runWith } from "../src/cli/engine.ts"
import { HOOK_PROFILE } from "../src/cli/hook-commands.ts"
import { run } from "../src/cli/program.ts"
import type { CliSurface, Host } from "../src/cli/types.ts"
import { contextMeter, renderMeterJson, renderMeterText } from "../src/instructions/meter.ts"
import { PI_ROOT_PLACEHOLDER } from "../src/pi/bun-flags.ts"
import { loadRecords } from "../src/telemetry/load.ts"
import { renderReportJson, renderReportText, telemetryReport } from "../src/telemetry/report.ts"
import { loadSessions } from "../src/usage/load.ts"
import { renderUsageJson, renderUsageText, usageReport } from "../src/usage/report.ts"

const SECRET = "sk-ant-api03-SECRET-TOKEN"
const TEXT = "please deploy with password hunter2"

const jsonl = (...rows: ReadonlyArray<unknown>) => rows.map((row) => JSON.stringify(row)).join("\n")

let home: string
let data: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "holyagent-usage-cli-"))
  data = join(home, "data")
})
afterEach(() => rm(home, { recursive: true, force: true }))

const host = (over: Partial<Host> = {}): Host => ({
  cwd: home,
  env: { HOME: home, CLAUDE_PLUGIN_DATA: data, HOLYAGENT_TELEMETRY: "off" },
  stdin: Effect.succeed(""),
  ...over,
})

const full = (
  argv: ReadonlyArray<string>,
  over: Partial<Host> = {},
  surface: CliSurface = "host",
) => Effect.runPromise(run(argv, host(over), surface))

/** The stdout the agent CLI wraps in its TOON result. */
const agentStdout = async (argv: ReadonlyArray<string>, over: Partial<Host> = {}) => {
  const result = await Effect.runPromise(runWith(argv, host(over), "agent", AGENT_PROFILE))
  expect(result.code).toBe(0)
  const fields = decode(result.stdout) as { exitCode: number; stdout: string; stderr: string }
  expect(fields).toMatchObject({ exitCode: 0, stderr: "" })
  return fields.stdout
}

const record = (command: string, ms: number, over: Record<string, unknown> = {}) => ({
  at: "2026-03-01T10:00:00.000Z",
  command,
  ms,
  exit: 0,
  version: "0.4.0",
  harness: "claude",
  os: "linux",
  ...over,
})

const writeRecords = async () => {
  const events = join(data, "telemetry", "events")
  await mkdir(events, { recursive: true })
  await writeFile(
    join(events, "2026-03-01.jsonl"),
    [
      ...Array.from({ length: 12 }, (_, index) => record("intent show", index + 1)),
      record("intent show", 90, { version: "0.5.0" }),
      record("hook session-start", 300),
      record("hook stop", 40),
      record("status", 5, { exit: 4 }),
      "this line is not json",
    ]
      .map((row) => (typeof row === "string" ? row : JSON.stringify(row)))
      .join("\n"),
  )
}

describe("telemetry report through the CLI", () => {
  test("prints the library's text, JSON and --top rendering on the full CLI and the agent CLI", async () => {
    await writeRecords()
    const loaded = await Effect.runPromise(loadRecords(join(data, "telemetry")))
    expect(loaded.skipped).toBe(1)
    const text = renderReportText(telemetryReport(loaded.records, { skipped: loaded.skipped }))
    const json = renderReportJson(telemetryReport(loaded.records, { skipped: loaded.skipped }))
    const one = renderReportText(telemetryReport(loaded.records, { skipped: 1, top: 1 }))
    // Not vacuous: the fixture's own numbers are in the output, and --top changes it.
    expect(text).toContain("intent show")
    expect(text).toContain("hook session-start")
    expect(one).not.toBe(text)
    expect(JSON.parse(json)).toMatchObject({ skipped: 1 })

    expect(await full(["telemetry", "report"])).toEqual({
      stdout: `${text}\n`,
      stderr: "",
      code: 0,
    })
    expect((await full(["telemetry", "report", "--json"])).stdout).toBe(`${json}\n`)
    expect((await full(["telemetry", "report", "--top", "1"])).stdout).toBe(`${one}\n`)
    expect((await full(["telemetry", "report", "--top=1"])).stdout).toBe(`${one}\n`)

    expect(await agentStdout(["telemetry", "report"])).toBe(`${text}\n`)
    expect(await agentStdout(["telemetry", "report", "--json"])).toBe(`${json}\n`)
    expect(await agentStdout(["telemetry", "report", "--top", "1"])).toBe(`${one}\n`)
  })

  test("the hook profile answers the report like the full CLI, and an empty folder says so", async () => {
    for (const argv of [
      ["telemetry", "report"],
      ["telemetry", "report", "--json"],
    ]) {
      const lean = await Effect.runPromise(runWith(argv, host(), "host", HOOK_PROFILE))
      expect(lean).toEqual(await full(argv))
      expect(lean.code).toBe(0)
    }
    expect((await full(["telemetry", "report"])).stdout).toContain("No telemetry runs recorded.")
  })

  test("refuses a --top that is not a whole number of one or more", async () => {
    for (const top of ["0", "-1", "2.5", "ten", ""]) {
      const result = await full(["telemetry", "report", "--top", top])
      expect(result.code).toBe(2)
      expect(result.stdout).toBe("")
      expect(result.stderr).toContain("--top needs a whole number")
    }
    expect((await full(["telemetry", "report", "extra"])).code).toBe(2)
  })
})

describe("usage through the CLI", () => {
  const plant = async () => {
    const project = join(home, ".claude", "projects", "-work")
    await mkdir(project, { recursive: true })
    await writeFile(
      join(project, "s1.jsonl"),
      jsonl(
        { type: "queue-operation", operation: "enqueue", content: SECRET },
        {
          type: "user",
          uuid: "u1",
          timestamp: "2026-03-01T10:00:00.000Z",
          cwd: `/work/${SECRET}`,
          message: { role: "user", content: [{ type: "text", text: TEXT }] },
        },
        {
          type: "assistant",
          uuid: "a1",
          timestamp: "2026-03-01T10:00:05.000Z",
          message: {
            id: "msg_1",
            model: "claude-opus-5-5",
            content: [
              { type: "thinking", thinking: TEXT },
              { type: "tool_use", input: { token: SECRET } },
            ],
            usage: {
              input_tokens: 2,
              output_tokens: 604,
              cache_read_input_tokens: 57_228,
              cache_creation_input_tokens: 36_009,
            },
          },
        },
        {
          type: "assistant",
          uuid: "a2",
          timestamp: "2026-03-01T10:01:00.000Z",
          message: {
            id: "msg_2",
            model: `${SECRET} ${TEXT}`,
            usage: { input_tokens: 1, output_tokens: 1 },
          },
        },
      ),
    )
    const sessions = join(home, ".pi", "agent", "sessions", "--work--")
    await mkdir(sessions, { recursive: true })
    await writeFile(
      join(sessions, "2026_s1.jsonl"),
      jsonl(
        {
          type: "session",
          version: 3,
          id: "s1",
          timestamp: "2026-03-01T09:00:00.000Z",
          cwd: `/work/${SECRET}`,
        },
        {
          type: "message",
          id: "p1",
          timestamp: "2026-03-01T09:00:02.000Z",
          message: {
            role: "assistant",
            content: [
              { type: "text", text: TEXT },
              { type: "toolCall", arguments: { key: SECRET } },
            ],
            provider: "openai-codex",
            model: "gpt-6.2-sol",
            usage: { input: 100, output: 50, cacheRead: 400, cacheWrite: 10, totalTokens: 560 },
            stopReason: "stop",
            timestamp: 1,
          },
        },
      ),
    )
  }

  test("prints the library's text and JSON on the full CLI and the agent CLI, from the user's own session files", async () => {
    await plant()
    const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
    expect(loaded.sessions).toHaveLength(2)
    const made = usageReport(loaded.sessions, loaded.unreadable)
    const text = renderUsageText(made)
    const json = renderUsageJson(made)
    // Not vacuous: both hosts' models and counts reach the output.
    for (const wanted of ["claude-opus-5-5", "gpt-6.2-sol", "openai-codex", "57,228"])
      expect(text).toContain(wanted)

    expect(await full(["telemetry", "usage"])).toEqual({ stdout: `${text}\n`, stderr: "", code: 0 })
    expect((await full(["telemetry", "usage", "--json"])).stdout).toBe(`${json}\n`)
    expect(await agentStdout(["telemetry", "usage"])).toBe(`${text}\n`)
    expect(await agentStdout(["telemetry", "usage", "--json"])).toBe(`${json}\n`)
  })

  test("holds only counts, timestamps and provider and model names: a planted secret and message text never appear", async () => {
    await plant()
    const outputs = [
      (await full(["telemetry", "usage"])).stdout,
      (await full(["telemetry", "usage", "--json"])).stdout,
      await agentStdout(["telemetry", "usage"]),
      await agentStdout(["telemetry", "usage", "--json"]),
    ]
    for (const output of outputs) {
      expect(output).toContain("claude-opus-5-5")
      for (const planted of [SECRET, TEXT, "hunter2", "SECRET-TOKEN", "/work/"])
        expect(output).not.toContain(planted)
    }
  })

  test("a machine with neither host reports no usage and exits 0", async () => {
    const result = await full(["telemetry", "usage"])
    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(result.stdout).toContain("No token usage found")
  })

  test("takes no argument and refuses an unknown flag", async () => {
    expect((await full(["telemetry", "usage", "extra"])).code).toBe(2)
    expect((await full(["telemetry", "usage", "--nope"])).code).toBe(2)
  })
})

describe("context through the CLI", () => {
  test("prints the meter for the placeholder root on the full CLI and the agent CLI", async () => {
    const meter = contextMeter(PI_ROOT_PLACEHOLDER)
    const text = renderMeterText(meter)
    const json = renderMeterJson(meter)
    expect(text).toContain("claude-5.5 on claude:")
    expect(text).toContain("on pi:")

    expect(await full(["telemetry", "context"])).toEqual({
      stdout: `${text}\n`,
      stderr: "",
      code: 0,
    })
    expect((await full(["telemetry", "context", "--json"])).stdout).toBe(`${json}\n`)
    expect(await agentStdout(["telemetry", "context"])).toBe(`${text}\n`)
    expect(await agentStdout(["telemetry", "context", "--json"])).toBe(`${json}\n`)
  })

  test("fills the Claude row with CLAUDE_PLUGIN_ROOT when set, and says it is unfilled when not", async () => {
    const root = "/opt/claude/plugins/holyagent"
    const filled = renderMeterText(contextMeter(PI_ROOT_PLACEHOLDER, root))
    const unfilled = renderMeterText(contextMeter(PI_ROOT_PLACEHOLDER))
    expect(filled).not.toBe(unfilled)
    expect(unfilled).toContain("unfilled")
    const env = { HOME: home, CLAUDE_PLUGIN_DATA: data, HOLYAGENT_TELEMETRY: "off" }
    expect(
      (await full(["telemetry", "context"], { env: { ...env, CLAUDE_PLUGIN_ROOT: root } })).stdout,
    ).toBe(`${filled}\n`)
    expect(
      await agentStdout(["telemetry", "context"], { env: { ...env, CLAUDE_PLUGIN_ROOT: root } }),
    ).toBe(`${filled}\n`)
    expect((await full(["telemetry", "context"], { env })).stdout).toBe(`${unfilled}\n`)
  })

  test("measures Pi with the installed package folder when the CLI runs from one", async () => {
    const root = join(home, "node_modules", "holyagent")
    await mkdir(root, { recursive: true })
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "holyagent", version: "1.0.0" }),
    )
    const manifest = pathToFileURL(join(root, "package.json"))
    const text = renderMeterText(contextMeter(root))
    expect(text).not.toBe(renderMeterText(contextMeter(PI_ROOT_PLACEHOLDER)))
    expect(await agentStdout(["telemetry", "context"], { packageManifest: manifest })).toBe(
      `${text}\n`,
    )
    expect((await full(["telemetry", "context"], { packageManifest: manifest })).stdout).toBe(
      `${text}\n`,
    )
    // A manifest that is not there leaves the placeholder.
    expect(
      (
        await full(["telemetry", "context"], {
          packageManifest: pathToFileURL(join(home, "missing", "package.json")),
        })
      ).stdout,
    ).toBe(`${renderMeterText(contextMeter(PI_ROOT_PLACEHOLDER))}\n`)
  })
})

describe("the new commands in every profile", () => {
  test("the agent profile lists them and answers help like the full CLI", async () => {
    const names = AGENT_PROFILE.commands.map(({ path }) => path.join(" "))
    for (const name of ["telemetry report", "telemetry usage", "telemetry context"])
      expect(names).toContain(name)
    for (const argv of [
      ["telemetry", "usage", "--help"],
      ["telemetry", "context", "--help"],
      ["telemetry", "report", "--help"],
      ["help", "telemetry"],
    ]) {
      const lean = await Effect.runPromise(runWith(argv, host(), "agent", AGENT_PROFILE))
      expect({ argv, ...lean }).toEqual({
        argv,
        ...(await Effect.runPromise(run(argv, host(), "agent"))),
      })
    }
  })
  test("the top-level usage and context commands are gone, with no alias", async () => {
    for (const argv of [["usage"], ["context"], ["usage", "--json"], ["context", "--json"]]) {
      for (const surface of ["host", "agent"] as const) {
        const result = await Effect.runPromise(run(argv, host(), surface))
        expect({ argv, surface, ok: result.code === 0 }).toEqual({ argv, surface, ok: false })
      }
    }
    const help = (await full(["help"])).stdout
    expect(help).toContain("telemetry usage")
    expect(help).toContain("telemetry context")
    expect(help).not.toMatch(/^\s*usage\b/m)
    expect(help).not.toMatch(/^\s*context\b/m)
  })
})
