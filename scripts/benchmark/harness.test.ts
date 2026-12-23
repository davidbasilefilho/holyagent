import { describe, expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { baselineSetup } from "./conditions.ts"
import { claudeHarness, classifySession, parseSession } from "./harness.ts"

const line = (value: unknown) => `${JSON.stringify(value)}\n`

const init = line({
  type: "system",
  subtype: "init",
  model: "claude-opus",
  skills: ["frontend-design:frontend-design", "simplify"],
  plugins: [{ name: "frontend-design", path: "/p" }],
  agents: ["general-purpose"],
})
const success = line({
  type: "result",
  subtype: "success",
  is_error: false,
  result: "done",
  num_turns: 12,
  total_cost_usd: 2.25,
  usage: {
    input_tokens: 10,
    output_tokens: 20,
    cache_creation_input_tokens: 30,
    cache_read_input_tokens: 40,
  },
})
const ended = { exitCode: 0, timedOut: false }

describe("reading a session", () => {
  test("a resumed session's turns add up over its results", () => {
    const resumed = (turns: number) => success.replace('"num_turns":12', `"num_turns":${turns}`)
    expect(parseSession(init + resumed(80) + resumed(3) + resumed(2)).turns).toBe(85)
  })

  test("a session that lists its tools gives what it could reach", () => {
    const start = line({
      type: "system",
      subtype: "init",
      tools: ["Bash", "Read"],
      mcp_servers: [{ name: "docs", status: "connected" }],
      permissionMode: "dontAsk",
      sandbox_enabled: true,
    })
    expect(parseSession(start + success).loaded?.access).toEqual({
      tools: ["Bash", "Read"],
      mcpServers: ["docs"],
      permissionMode: "dontAsk",
      sandbox: true,
    })
  })

  test("a completed session gives its load, turns, tokens and cost", () => {
    const summary = parseSession(`not json\n${init}${line({ type: "assistant" })}${success}`)
    expect(summary.loaded).toEqual({
      skills: ["frontend-design:frontend-design", "simplify"],
      plugins: ["frontend-design"],
      agents: ["general-purpose"],
    })
    const outcome = classifySession(summary, ended)
    expect(outcome).toMatchObject({
      _tag: "Finished",
      status: "completed",
      exitCode: 0,
      turns: 12,
      costUsd: 2.25,
      tokens: { input: 10, output: 20, cacheCreation: 30, cacheRead: 40 },
    })
  })

  test("plugins that ship inside the harness are recorded apart from the ones a setup chose", () => {
    const summary = parseSession(
      line({
        type: "system",
        subtype: "init",
        skills: ["simplify"],
        plugins: [
          { name: "cc-plugin-verbs", path: "builtin", source: "cc-plugin-verbs@builtin" },
          { name: "lookalike", path: "/home/x/lookalike", source: "lookalike@builtin" },
          { name: "frontend-design", path: "/p" },
        ],
        agents: [],
      }),
    )
    expect(summary.loaded).toEqual({
      skills: ["simplify"],
      plugins: ["lookalike", "frontend-design"],
      agents: [],
      builtin: ["cc-plugin-verbs"],
    })
  })

  test("a session with no result is a failure, and a timeout is a timeout", () => {
    expect(classifySession(parseSession(init), { exitCode: 1, timedOut: false })).toMatchObject({
      _tag: "Finished",
      status: "failed",
      detail: "the session wrote no result",
    })
    expect(classifySession(parseSession(init), { exitCode: null, timedOut: true })).toMatchObject({
      _tag: "Finished",
      status: "timed-out",
    })
  })

  test("a plan limit is told by its message and by a rejected window event", () => {
    const text = line({
      type: "result",
      subtype: "success",
      is_error: true,
      result: "You've hit your session limit · resets 3:45pm",
      api_error_status: 429,
    })
    expect(classifySession(parseSession(init + text), { exitCode: 1, timedOut: false })._tag).toBe(
      "PlanLimit",
    )
    const event = line({
      type: "rate_limit_event",
      rate_limit_info: { status: "rejected", resetsAt: 1_800_000_000, rateLimitType: "five_hour" },
    })
    const outcome = classifySession(parseSession(init + event), { exitCode: 1, timedOut: false })
    expect(outcome).toMatchObject({ _tag: "PlanLimit", resetsAt: "2027-01-15T08:00:00.000Z" })
  })

  test("a rate limit is told by status 429 or 529 or by its message, and is not a plan limit", () => {
    for (const result of [
      { api_error_status: 429, result: "API Error: 429" },
      { api_error_status: 529, result: "overloaded_error" },
      { api_error_status: null, result: "Request rate limited, try again" },
    ]) {
      const text = line({ type: "result", subtype: "success", is_error: true, ...result })
      expect(
        classifySession(parseSession(init + text), { exitCode: 1, timedOut: false })._tag,
      ).toBe("RateLimited")
    }
  })

  test("a warning, an overage rejection or a rejection followed by success is not a limit", () => {
    const warning = line({
      type: "rate_limit_event",
      rate_limit_info: { status: "allowed_warning" },
    })
    const overage = line({
      type: "rate_limit_event",
      rate_limit_info: { status: "rejected", rateLimitType: "overage" },
    })
    for (const extra of [warning, overage]) {
      expect(classifySession(parseSession(init + extra + success), ended)._tag).toBe("Finished")
    }
    const window = line({
      type: "rate_limit_event",
      rate_limit_info: { status: "rejected", rateLimitType: "five_hour" },
    })
    expect(classifySession(parseSession(init + window + success), ended)._tag).toBe("Finished")
  })

  test("an ordinary error is a failure, not a limit", () => {
    const text = line({
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      result: "boom",
    })
    expect(
      classifySession(parseSession(init + text), { exitCode: 1, timedOut: false }),
    ).toMatchObject({
      _tag: "Finished",
      status: "failed",
      detail: "boom",
    })
  })
})

const FAKE = `#!/usr/bin/env bun
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const args = process.argv.slice(2)
if (args[0] === "--version") { console.log("9.9.9 (Claude Code)"); process.exit(0) }
const prompt = await Bun.stdin.text()
writeFileSync("seen.json", JSON.stringify({ args, prompt, key: process.env.ANTHROPIC_API_KEY ?? null, cwd: process.cwd() }))
const mode = process.env.FAKE_MODE
const init = { type: "system", subtype: "init", skills: ["frontend-design:frontend-design"], plugins: [{ name: "frontend-design" }], agents: [] }
console.log(JSON.stringify(init))
if (mode === "subagents") {
  // Claude Code keeps a subagent's transcript while the session runs and removes it at the end.
  const folder = join(process.env.CLAUDE_CONFIG_DIR, "projects", process.cwd().replace(/[^A-Za-z0-9]/g, "-"), "session-1", "subagents")
  mkdirSync(folder, { recursive: true })
  const message = { id: "msg_1", model: "claude-sonnet-5-5", content: [], usage: { input_tokens: 4, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 } }
  writeFileSync(join(folder, "agent-a1.jsonl"), JSON.stringify({ type: "assistant", agentId: "a1", timestamp: new Date().toISOString(), message }) + "\\n")
  writeFileSync(join(folder, "agent-a1.meta.json"), JSON.stringify({ agentType: "holyagent:heavy-writer" }))
  await new Promise((resolve) => setTimeout(resolve, 800))
  rmSync(join(folder, "agent-a1.jsonl"))
}
if (mode === "hang") { await new Promise((resolve) => setTimeout(resolve, 60000)) }
if (mode === "plan") {
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "You've hit your weekly limit · resets Mon 12:00am" }))
  process.exit(1)
}
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "ok", num_turns: 3, total_cost_usd: 0.5, usage: { input_tokens: 1, output_tokens: 2 }, modelUsage: { "claude-opus": { inputTokens: 1, outputTokens: 2, costUSD: 0.4 }, "claude-haiku": { inputTokens: 5, outputTokens: 6, costUSD: 0.1 } } }))
`

describe("the Claude Code harness", () => {
  const withFake = async (use: (dir: string) => Promise<void>) => {
    const dir = await mkdtemp(join(tmpdir(), "benchmark-harness-"))
    await writeFile(join(dir, "claude"), FAKE)
    await chmod(join(dir, "claude"), 0o755)
    try {
      await use(dir)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  const input = (dir: string, timeoutMs = 30_000) => ({
    cwd: dir,
    promptFile: join(dir, "prompt.md"),
    sessionLog: join(dir, "session.jsonl"),
    model: "opus",
    effort: "high",
    setup: baselineSetup("/assets/frontend-design"),
    timeoutMs,
    settingsFile: join(dir, "session-settings.json"),
  })

  test("it reads the version, sends the prompt on stdin and the cell's arguments, and drops API keys", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "Design five visions.")
      const harness = claudeHarness(join(dir, "claude"), {
        PATH: process.env["PATH"],
        ANTHROPIC_API_KEY: "sk-secret",
      })
      expect(await Effect.runPromise(harness.version)).toBe("9.9.9")
      const outcome = await Effect.runPromise(harness.run(input(dir)))
      expect(outcome).toMatchObject({
        _tag: "Finished",
        status: "completed",
        turns: 3,
        costUsd: 0.5,
      })
      const seen = JSON.parse(await readFile(join(dir, "seen.json"), "utf8")) as {
        args: Array<string>
        prompt: string
        key: string | null
      }
      expect(seen.prompt).toBe("Design five visions.")
      expect(seen.key).toBeNull()
      expect(seen.args).toContain("--plugin-dir")
      expect(seen.args).not.toContain("--bare")
      expect(await readFile(join(dir, "session.jsonl"), "utf8")).toContain('"subtype":"init"')
    })
  })

  test("the outcome carries the session's metrics, with the tokens of every model", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(join(dir, "claude"), { PATH: process.env["PATH"] })
      const outcome = await Effect.runPromise(harness.run(input(dir)))
      expect(outcome).toMatchObject({
        _tag: "Finished",
        tokens: { input: 6, output: 8 },
        metrics: {
          models: { "claude-opus": { output: 2, costUsd: 0.4 }, "claude-haiku": { output: 6 } },
          idle: { gaps: 0 },
        },
      })
    })
  })

  test("an effort and a turn limit are passed only when given", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(join(dir, "claude"), { PATH: process.env["PATH"] })
      const seen = async () =>
        (JSON.parse(await readFile(join(dir, "seen.json"), "utf8")) as { args: Array<string> }).args
      await Effect.runPromise(harness.run(input(dir)))
      expect(await seen()).toContain("--effort")
      expect(await seen()).not.toContain("--max-turns")
      await Effect.runPromise(harness.run({ ...input(dir), effort: undefined, maxTurns: 6 }))
      const args = await seen()
      expect(args).not.toContain("--effort")
      expect(args.slice(args.indexOf("--max-turns"), args.indexOf("--max-turns") + 2)).toEqual([
        "--max-turns",
        "6",
      ])
    })
  })

  test("a subagent's transcript is copied while the session runs, since the session removes it at its end", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(
        join(dir, "claude"),
        {
          PATH: process.env["PATH"],
          FAKE_MODE: "subagents",
          CLAUDE_CONFIG_DIR: join(dir, "config"),
        },
        50,
      )
      const subagents = join(dir, "run", "subagents")
      const outcome = await Effect.runPromise(
        harness.run({ ...input(dir), subagentsDirectory: subagents }),
      )
      expect(await Bun.file(join(subagents, "agent-a1.jsonl")).exists()).toBe(true)
      expect(outcome).toMatchObject({
        _tag: "Finished",
        metrics: {
          agents: [
            { agentId: "a1", type: "holyagent:heavy-writer", output: 700, transcript: true },
          ],
          roles: { "holyagent:heavy-writer": { agents: 1, calls: 1, output: 700 } },
          transcripts: { used: 1 },
        },
      })
    })
  })

  test("a session with no subagents directory looks for no transcripts", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(join(dir, "claude"), { PATH: process.env["PATH"] })
      const outcome = await Effect.runPromise(harness.run(input(dir)))
      expect(outcome).toMatchObject({ _tag: "Finished" })
      expect(outcome._tag === "Finished" ? outcome.metrics.transcripts : "x").toBeUndefined()
    })
  })

  test("a plan limit in the stream is reported as one", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(join(dir, "claude"), {
        PATH: process.env["PATH"],
        FAKE_MODE: "plan",
      })
      expect((await Effect.runPromise(harness.run(input(dir))))._tag).toBe("PlanLimit")
    })
  })

  test("a session past its time limit is stopped and reported as timed out", async () => {
    await withFake(async (dir) => {
      await writeFile(join(dir, "prompt.md"), "x")
      const harness = claudeHarness(join(dir, "claude"), {
        PATH: process.env["PATH"],
        FAKE_MODE: "hang",
      })
      const started = Date.now()
      const outcome = await Effect.runPromise(harness.run(input(dir, 1500)))
      expect(outcome).toMatchObject({ _tag: "Finished", status: "timed-out", exitCode: null })
      expect(Date.now() - started).toBeLessThan(20_000)
    })
  })

  test("a missing executable is a failure of the harness, not a crash", async () => {
    const harness = claudeHarness("/nonexistent/claude", {})
    const error = await Effect.runPromise(Effect.flip(harness.run(input(tmpdir()))))
    expect(error._tag).toBe("HarnessFailed")
  })
})
