import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { parseClaudeTranscript } from "../src/usage/claude.ts"
import { loadSessions, MAX_SESSION_BYTES, sessionFolders } from "../src/usage/load.ts"
import { parsePiSession } from "../src/usage/pi.ts"
import { renderUsageJson, renderUsageText, usageReport } from "../src/usage/report.ts"

const SECRET = "sk-ant-api03-SECRET-TOKEN"
const TEXT = "please deploy with password hunter2"

const jsonl = (...rows: ReadonlyArray<unknown>) => rows.map((row) => JSON.stringify(row)).join("\n")

const claudeUsage = (input: number, output: number, read: number, write: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
  service_tier: "standard",
  iterations: [{ input_tokens: 999_999 }],
})

/** A response of two content blocks, a synthetic message, images, a video, and noise. */
const claudeFixture = jsonl(
  { type: "queue-operation", operation: "enqueue", content: SECRET },
  {
    type: "user",
    uuid: "u1",
    timestamp: "2026-03-01T10:00:00.000Z",
    cwd: `/work/${SECRET}`,
    message: {
      role: "user",
      content: [
        { type: "text", text: TEXT },
        { type: "image", source: { data: SECRET } },
      ],
    },
  },
  {
    type: "assistant",
    uuid: "a1",
    timestamp: "2026-03-01T10:00:05.000Z",
    requestId: "req_1",
    newUnknownField: { nested: true },
    message: {
      id: "msg_1",
      model: "claude-opus-5-5",
      role: "assistant",
      content: [{ type: "thinking", thinking: TEXT }],
      usage: claudeUsage(2, 604, 57_228, 36_009),
    },
  },
  {
    type: "assistant",
    uuid: "a2",
    timestamp: "2026-03-01T10:00:06.000Z",
    message: {
      id: "msg_1",
      model: "claude-opus-5-5",
      content: [{ type: "tool_use", input: { token: SECRET } }],
      usage: claudeUsage(2, 604, 57_228, 36_009),
    },
  },
  {
    type: "user",
    uuid: "u2",
    timestamp: "2026-03-01T10:00:08.000Z",
    message: {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "t1",
          content: [
            { type: "image", source: {} },
            { type: "image", source: {} },
            { type: "video", source: {} },
            { type: "text", text: SECRET },
          ],
        },
      ],
    },
  },
  {
    type: "assistant",
    uuid: "a3",
    timestamp: "2026-03-01T10:01:00.000Z",
    message: {
      id: "msg_2",
      model: "claude-sonnet-5-5",
      usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: null },
    },
  },
  {
    type: "assistant",
    uuid: "a4",
    timestamp: "2026-03-01T10:02:00.000Z",
    message: { id: "msg_syn", model: "<synthetic>", usage: claudeUsage(0, 0, 0, 0) },
  },
  {
    type: "assistant",
    uuid: "a5",
    timestamp: "2026-03-01T10:03:00.000Z",
    message: { id: "msg_secret_model", model: `${SECRET} ${TEXT}`, usage: claudeUsage(1, 1, 0, 0) },
  },
  { type: "system", subtype: "init", content: TEXT },
).concat("\nthis line is not json\n")

/** Two providers, a usage entry, a compaction, nested tool usage, images, a fork copy and noise. */
const piUsage = (input: number, output: number, read: number, write: number) => ({
  input,
  output,
  cacheRead: read,
  cacheWrite: write,
  totalTokens: input + output + read + write,
  cost: { input: 0.1, output: 0.2, cacheRead: 0, cacheWrite: 0, total: 0.3 },
})

const piAssistant = (
  id: string,
  at: string,
  provider: string,
  model: string,
  usage: ReturnType<typeof piUsage>,
) => ({
  type: "message",
  id,
  parentId: null,
  timestamp: at,
  message: {
    role: "assistant",
    content: [
      { type: "text", text: TEXT },
      { type: "toolCall", arguments: { key: SECRET } },
    ],
    provider,
    model,
    usage,
    stopReason: "stop",
    timestamp: Date.parse(at),
  },
})

const piFixture = jsonl(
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
    timestamp: "2026-03-01T09:00:01.000Z",
    message: {
      role: "user",
      content: [
        { type: "text", text: TEXT },
        { type: "image", data: SECRET, mimeType: "image/png" },
      ],
      timestamp: 1,
    },
  },
  piAssistant(
    "p2",
    "2026-03-01T09:00:02.000Z",
    "openai-codex",
    "gpt-6.2-sol",
    piUsage(100, 50, 400, 10),
  ),
  {
    type: "message",
    id: "p3",
    timestamp: "2026-03-01T09:00:03.000Z",
    message: {
      role: "toolResult",
      toolCallId: "c1",
      content: [
        { type: "image", data: SECRET, mimeType: "image/png" },
        { type: "video", data: "x" },
      ],
      usage: piUsage(7, 3, 0, 0),
      isError: false,
      timestamp: 3,
    },
  },
  piAssistant(
    "p4",
    "2026-03-01T09:00:04.000Z",
    "kimi-coding",
    "kimi-for-coding",
    piUsage(30, 20, 0, 0),
  ),
  {
    type: "usage",
    id: "p5",
    timestamp: "2026-03-01T09:00:05.000Z",
    kind: "cache_warm",
    provider: "openai-codex",
    model: "gpt-6.2-sol",
    usage: piUsage(0, 0, 5_000, 0),
  },
  {
    type: "compaction",
    id: "p6",
    timestamp: "2026-03-01T09:00:06.000Z",
    summary: TEXT,
    firstKeptEntryId: "p4",
    tokensBefore: 1,
    usage: piUsage(11, 9, 0, 0),
  },
  {
    type: "custom_message",
    id: "p7",
    timestamp: "2026-03-01T09:00:07.000Z",
    customType: "x",
    content: [{ type: "image", data: SECRET, mimeType: "image/png" }],
    display: true,
  },
  { type: "label", id: "p8", timestamp: "2026-03-01T09:00:08.000Z", label: SECRET },
  { type: "brand_new_entry", id: "p9", timestamp: "2026-03-01T09:00:09.000Z", anything: [1, 2] },
)

describe("the usage report", () => {
  const claude = parseClaudeTranscript(claudeFixture)
  const pi = parsePiSession(piFixture)
  const report = usageReport([claude, pi], 2)

  test("totals every record into uncached input, cache read, cache write and output", () => {
    expect(report.tokens).toEqual({
      uncachedInput: 2 + 10 + 1 + 100 + 7 + 30 + 0 + 11,
      cacheRead: 57_228 + 400 + 5_000,
      cacheWrite: 36_009 + 10,
      output: 604 + 20 + 1 + 50 + 3 + 20 + 0 + 9,
    })
    expect(report.total).toBe(
      report.tokens.uncachedInput +
        report.tokens.cacheRead +
        report.tokens.cacheWrite +
        report.tokens.output,
    )
    expect(report.sessions).toBe(2)
    expect(report.skippedLines).toBe(1)
    expect(report.unreadableFiles).toBe(2)
  })

  test("splits the totals per provider and model, the largest first", () => {
    expect(report.models.map(({ provider, model }) => `${provider} ${model}`)).toEqual([
      "anthropic claude-opus-5-5",
      "openai-codex gpt-6.2-sol",
      "kimi-coding kimi-for-coding",
      "anthropic claude-sonnet-5-5",
      "unknown unknown",
      "anthropic unknown",
    ])
    const codex = report.models.find(({ model }) => model === "gpt-6.2-sol")
    expect(codex).toMatchObject({
      turns: 1,
      tokens: { uncachedInput: 100, cacheRead: 5_400, cacheWrite: 10, output: 50 },
      perTurn: { uncachedInput: 100, cacheRead: 400, cacheWrite: 10, output: 50 },
    })
    expect(report.providers.map(({ provider, turns }) => [provider, turns])).toEqual([
      ["anthropic", 3],
      ["openai-codex", 1],
      ["kimi-coding", 1],
      ["unknown", 0],
    ])
  })

  test("averages over the responses, which usage beside them does not change", () => {
    expect(report.turns).toBe(5)
    // Five responses: 143 uncached, 57,628 cache read, 36,019 cache write and 695 output.
    expect(report.perTurn).toEqual({
      uncachedInput: 29,
      cacheRead: 11_526,
      cacheWrite: 7_204,
      output: 139,
    })
    const opus = report.models.find(({ model }) => model === "claude-opus-5-5")
    expect(opus?.perTurn).toEqual({
      uncachedInput: 2,
      cacheRead: 57_228,
      cacheWrite: 36_009,
      output: 604,
    })
    // The model with only usage beside responses has no turn and a zero mean.
    const other = report.models.find(({ provider }) => provider === "unknown")
    expect(other).toMatchObject({ turns: 0, perTurn: { uncachedInput: 0, output: 0 } })
    expect(other?.total).toBe(7 + 3 + 11 + 9)
  })
})

describe("the usage report across files and in output", () => {
  test("counts a response and an input once when a resumed or forked session copies them", () => {
    const once = usageReport([parseClaudeTranscript(claudeFixture), parsePiSession(piFixture)])
    const twice = usageReport([
      parseClaudeTranscript(claudeFixture),
      parseClaudeTranscript(claudeFixture),
      parsePiSession(piFixture),
      parsePiSession(piFixture),
    ])
    expect({ ...twice, sessions: 0, skippedLines: 0 }).toEqual({
      ...once,
      sessions: 0,
      skippedLines: 0,
    })
    expect(twice.sessions).toBe(4)
  })

  const report = usageReport([parseClaudeTranscript(claudeFixture), parsePiSession(piFixture)])

  test("text and JSON never carry a secret or message text from the files", () => {
    for (const output of [renderUsageText(report), renderUsageJson(report)]) {
      for (const hidden of [SECRET, "SECRET", TEXT, "hunter2", "/work/", "please deploy"])
        expect(output).not.toContain(hidden)
    }
  })
})

describe("what the files can put into the output", () => {
  const assistant = (model: string, timestamp: string, id: string) => ({
    type: "assistant",
    uuid: `u-${id}`,
    timestamp,
    message: { id, model, usage: { input_tokens: 5, output_tokens: 5 } },
  })

  test("a URL- or key-shaped model name and a non-ISO timestamp never reach the text or JSON", () => {
    const hostile = [
      "https://evil.example/leak/path",
      "sk-ant-api03-SECRET-TOKEN",
      "ghp_0123456789abcdefghijklmnopqrstuvwxyz",
      "AKIAIOSFODNN7EXAMPLE",
      "eyJhbGciOiJIUzI1NiJ9",
      "user:pass@host",
      "a".repeat(80),
    ]
    const transcript = jsonl(
      ...hostile.map((model, index) =>
        assistant(model, "March 1, 2026 10:00:0" + (index % 10) + " UTC", `m${index}`),
      ),
      assistant("claude-opus-5-5", "2026-03-01T11:00:00+02:00", "mok"),
    )
    const made = usageReport([parseClaudeTranscript(transcript)])
    expect(made.models.map(({ model }) => model).toSorted()).toEqual(["claude-opus-5-5", "unknown"])
    const outputs = [renderUsageText(made), renderUsageJson(made)]
    for (const output of outputs)
      for (const planted of [...hostile, "March 1", "evil", "SECRET", "+02:00"])
        expect(output).not.toContain(planted)
    // The timestamps are rebuilt as ISO text from the parsed date.
    const stamps = made.series.map(({ at }) => at)
    for (const at of stamps) expect(at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    expect(stamps).toContain("2026-03-01T09:00:00.000Z")
    expect(stamps).toContain("2026-03-01T10:00:00.000Z")
  })
})

describe("loading the session files of this machine", () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "holyagent-usage-"))
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  test("finds the folders from the environment, the configuration folders first", () => {
    expect(sessionFolders({ HOME: "/home/a" })).toEqual({
      claude: "/home/a/.claude/projects",
      pi: "/home/a/.pi/agent/sessions",
      codex: "/home/a/.codex/sessions",
    })
    const given = { CLAUDE_CONFIG_DIR: "/c", PI_CODING_AGENT_DIR: "/p", CODEX_HOME: "/x" }
    expect(sessionFolders({ HOME: "/home/a", ...given })).toEqual({
      claude: "/c/projects",
      pi: "/p/sessions",
      codex: "/x/sessions",
    })
  })

  // A FIFO has no end until a writer closes it, so reading one blocks: the test times out if the
  // loader opens it.
  test("counts a session file that is a symlink to a FIFO as unreadable without opening it", async () => {
    const project = join(home, ".claude", "projects", "-work")
    await mkdir(project, { recursive: true })
    expect((await $`mkfifo ${join(project, "pipe")}`.quiet().nothrow()).exitCode).toBe(0)
    await symlink(join(project, "pipe"), join(project, "link.jsonl"))
    await writeFile(join(project, "ok.jsonl"), claudeFixture)
    const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.unreadable).toBe(1)
  }, 10_000)

  test("counts a file over the size cap as unreadable and reads the others", async () => {
    const project = join(home, ".claude", "projects", "-work")
    await mkdir(project, { recursive: true })
    await writeFile(join(project, "big.jsonl"), claudeFixture)
    await writeFile(join(project, "small.jsonl"), "{}\n")
    const loaded = await Effect.runPromise(
      loadSessions({ HOME: home }, Buffer.byteLength(claudeFixture) - 1),
    )
    expect(loaded.unreadable).toBe(1)
    expect(loaded.sessions).toHaveLength(1)
    // At the cap it is read.
    const exact = await Effect.runPromise(
      loadSessions({ HOME: home }, Buffer.byteLength(claudeFixture)),
    )
    expect(exact.unreadable).toBe(0)
    expect(MAX_SESSION_BYTES).toBeGreaterThan(1024 * 1024)
  })

  test("reads Claude transcripts, subagent transcripts and Pi sessions from their folders", async () => {
    const project = join(home, ".claude", "projects", "-work")
    await mkdir(join(project, "s1", "subagents"), { recursive: true })
    await writeFile(join(project, "s1.jsonl"), claudeFixture)
    await writeFile(join(project, "s1", "subagents", "agent-1.jsonl"), claudeFixture)
    await writeFile(join(project, "notes.txt"), SECRET)
    const sessions = join(home, ".pi", "agent", "sessions", "--work--")
    await mkdir(sessions, { recursive: true })
    await writeFile(join(sessions, "2026_s1.jsonl"), piFixture)
    const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
    expect(loaded.unreadable).toBe(0)
    expect(loaded.sessions).toHaveLength(3)
    // The subagent file holds the same responses, which count once.
    const report = usageReport(loaded.sessions, loaded.unreadable)
    expect(report.turns).toBe(5)
    expect(report.media).toEqual({ images: 6, videos: 2 })
  })
})
