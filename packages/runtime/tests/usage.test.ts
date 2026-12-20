import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { parseClaudeTranscript } from "../src/usage/claude.ts"
import { countMedia, safeName, safeTime } from "../src/usage/event.ts"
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

describe("the Claude Code transcript reader", () => {
  const parsed = parseClaudeTranscript(claudeFixture)

  test("counts a response once however many lines repeat it, and skips synthetic messages", () => {
    expect(parsed.usage.map(({ key }) => key)).toEqual(["msg_1", "msg_2", "msg_secret_model"])
    expect(parsed.usage[0]?.tokens).toEqual({
      uncachedInput: 2,
      cacheRead: 57_228,
      cacheWrite: 36_009,
      output: 604,
    })
  })

  test("treats a missing or null count as zero and ignores usage fields it does not read", () => {
    expect(parsed.usage[1]?.tokens).toEqual({
      uncachedInput: 10,
      cacheRead: 0,
      cacheWrite: 0,
      output: 20,
    })
  })

  test("counts image and video blocks of user content and of tool results", () => {
    expect(parsed.media).toEqual([
      { key: "u1", source: "claude", images: 1, videos: 0 },
      { key: "u2", source: "claude", images: 2, videos: 1 },
    ])
  })

  test("tolerates unknown fields and line kinds and counts the line that is not JSON", () => {
    expect(parsed.skipped).toBe(1)
  })

  test("names a model that is not a plain identifier as unknown", () => {
    expect(parsed.usage[2]).toMatchObject({ provider: "anthropic", model: "unknown" })
  })
})

describe("the Pi session reader", () => {
  const parsed = parsePiSession(piFixture)
  const byKey = (key: string) => parsed.usage.find((event) => event.key.startsWith(`${key}@`))

  test("reads a response with the provider and model it names and the four token parts", () => {
    expect(byKey("p2")).toMatchObject({
      source: "pi",
      provider: "openai-codex",
      model: "gpt-6.2-sol",
      turn: true,
      tokens: { uncachedInput: 100, cacheRead: 400, cacheWrite: 10, output: 50 },
    })
  })

  test("reads usage beside the responses as non-turn usage, with a provider only when it names one", () => {
    expect(byKey("p5")).toMatchObject({
      provider: "openai-codex",
      model: "gpt-6.2-sol",
      turn: false,
    })
    expect(byKey("p6")).toMatchObject({ provider: "unknown", model: "unknown", turn: false })
    expect(byKey("p3")).toMatchObject({ provider: "unknown", turn: false })
    expect(parsed.usage).toHaveLength(5)
  })

  test("counts images and videos in user messages, tool results and injected messages", () => {
    expect(parsed.media.map(({ images, videos }) => [images, videos])).toEqual([
      [1, 0],
      [1, 1],
      [1, 0],
    ])
  })

  test("tolerates unknown entry types and fields", () => {
    expect(parsed.skipped).toBe(0)
  })
})

describe("countMedia", () => {
  test("reads only block types and ignores strings and other shapes", () => {
    expect(countMedia("an image")).toEqual({ images: 0, videos: 0 })
    expect(countMedia([null, 3, "x", { type: "text" }, { type: "image" }])).toEqual({
      images: 1,
      videos: 0,
    })
    const deep = [
      { type: "tool_result", content: [{ type: "tool_result", content: [{ type: "video" }] }] },
    ]
    expect(countMedia(deep)).toEqual({ images: 0, videos: 1 })
  })
})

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

  test("keeps a series of the cumulative tokens after each response in time order", () => {
    expect(report.series.map(({ turn, model }) => [turn, model])).toEqual([
      [1, "gpt-6.2-sol"],
      [2, "kimi-for-coding"],
      [3, "claude-opus-5-5"],
      [4, "claude-sonnet-5-5"],
      [5, "unknown"],
    ])
    expect(report.series[0]?.cumulative).toEqual({
      uncachedInput: 100,
      cacheRead: 400,
      cacheWrite: 10,
      output: 50,
    })
    expect(report.series[0]?.cumulativeTotal).toBe(560)
    expect(report.series[1]?.cumulativeTotal).toBe(560 + 50)
    const totals = report.series.map(({ cumulativeTotal }) => cumulativeTotal)
    expect(totals).toEqual(totals.toSorted((a, b) => a - b))
  })

  test("counts the images and videos by host and in all", () => {
    expect(report.media).toEqual({ images: 6, videos: 2 })
    expect(report.mediaBySource).toEqual({
      claude: { images: 3, videos: 1 },
      pi: { images: 3, videos: 1 },
      codex: { images: 0, videos: 0 },
    })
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

  test("an empty set of files reports no usage", () => {
    const report = usageReport([])
    expect(report).toMatchObject({
      turns: 0,
      total: 0,
      perTurn: { output: 0 },
      series: [],
      models: [],
    })
    expect(renderUsageText(report)).toBe("No token usage found in 0 session files.")
  })

  const report = usageReport([parseClaudeTranscript(claudeFixture), parsePiSession(piFixture)])

  test("text and JSON never carry a secret or message text from the files", () => {
    for (const output of [renderUsageText(report), renderUsageJson(report)]) {
      for (const hidden of [SECRET, "SECRET", TEXT, "hunter2", "/work/", "please deploy"])
        expect(output).not.toContain(hidden)
    }
  })

  test("text shows the totals by provider and model, the per-turn means, the inputs and the series", () => {
    const text = renderUsageText(report)
    expect(text).toContain("5 turns in 2 session files;")
    expect(text).toContain(
      `Per turn: uncached input 29, cache read 11,526, cache write 7,204, output 139`,
    )
    expect(text).toContain("openai-codex gpt-6.2-sol: 5,560 tokens in 1 turns")
    expect(text).toContain("uncached input 100, cache read 5,400, cache write 10, output 50")
    expect(text).toContain("Inputs: 6 images, 2 videos")
    expect(text).toContain("Cumulative tokens by turn:\n  turn 1: 560")
  })

  test("JSON is the report with the whole series", () => {
    const json = JSON.parse(renderUsageJson(report)) as typeof report
    expect(json).toEqual(JSON.parse(JSON.stringify(report)))
    expect(json.series).toHaveLength(5)
  })

  test("the text samples a long series, keeping the first and the last turn", () => {
    const lines = Array.from({ length: 100 }, (_, index) =>
      JSON.stringify({
        type: "assistant",
        uuid: `a${index}`,
        timestamp: new Date(Date.UTC(2026, 2, 1, 0, 0, index)).toISOString(),
        message: {
          id: `m${index}`,
          model: "claude-opus-5-5",
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      }),
    ).join("\n")
    const long = usageReport([parseClaudeTranscript(lines)])
    expect(long.series).toHaveLength(100)
    expect(long.series.at(-1)?.cumulativeTotal).toBe(200)
    const shown = renderUsageText(long)
      .split("\n")
      .filter((line) => line.startsWith("  turn "))
    expect(shown).toHaveLength(8)
    expect(shown[0]).toBe("  turn 1: 2")
    expect(shown.at(-1)).toBe("  turn 100: 200")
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

  test("keeps the ids the hosts write, namespaced and versioned ones included", () => {
    for (const id of [
      "claude-opus-5-5",
      "gpt-6.2-sol",
      "k3.1-pro",
      "openai-codex",
      "openai/gpt-oss-120b",
      "llama3:8b",
      "anthropic.claude-3-sonnet-20240229-v1:0",
      "Qwen3-235B-A22B",
      "claude-sonnet-4-5@20250929",
      "vertex_ai/claude-3-5-sonnet@20240620",
      "accounts/fireworks/models/kimi-k2-instruct",
    ])
      expect(safeName(id)).toBe(id)
    for (const bad of [
      "",
      " claude",
      "a b",
      "a/b/c/d/e",
      "../etc/passwd",
      "https://h/x",
      "a#b",
      "user@host",
      "alice@corp.example.com",
      "a@b@c",
      "a?b=c",
      "sk-abc",
      "\u001b[31mred",
    ])
      expect(safeName(bad)).toBe("unknown")
    expect(safeName(undefined)).toBe("unknown")
    expect(safeTime("not a date")).toBeUndefined()
    expect(safeTime("2026-03-01T10:00:00Z")).toBe("2026-03-01T10:00:00.000Z")
  })

  test("text names the unreadable files and skipped lines when there are some, and none when there are not", () => {
    const parsed = parseClaudeTranscript(`${claudeFixture}\nnot json`)
    const clean = renderUsageText(
      usageReport([
        parseClaudeTranscript(jsonl(assistant("claude-opus-5-5", "2026-03-01T10:00:00Z", "m1"))),
      ]),
    )
    expect(clean).not.toContain("could not be read")
    const text = renderUsageText(usageReport([parsed], 3))
    expect(text).toContain("3 session files could not be read")
    expect(text).toContain("2 lines could not be read and were skipped")
    // An empty result still says why it is empty.
    expect(renderUsageText(usageReport([], 2))).toBe(
      "No token usage found in 0 session files.\n2 session files could not be read (not a regular file, too large or denied)",
    )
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
    })
    expect(
      sessionFolders({ HOME: "/home/a", CLAUDE_CONFIG_DIR: "/c", PI_CODING_AGENT_DIR: "/p" }),
    ).toEqual({ claude: "/c/projects", pi: "/p/sessions" })
  })

  test("expands a tilde in PI_CODING_AGENT_DIR as the setup commands do", async () => {
    const env = { HOME: home, PI_CODING_AGENT_DIR: "~/pi" }
    expect(sessionFolders(env).pi).toBe(join(home, "pi", "sessions"))
    const sessions = join(home, "pi", "sessions", "--work--")
    await mkdir(sessions, { recursive: true })
    await writeFile(join(sessions, "2026_s1.jsonl"), piFixture)
    const loaded = await Effect.runPromise(loadSessions(env))
    expect(loaded.unreadable).toBe(0)
    expect(loaded.sessions).toHaveLength(1)
    expect(usageReport(loaded.sessions).models.map(({ model }) => model)).toContain("gpt-6.2-sol")
  })

  // A FIFO has no end until a writer closes it, so reading one blocks: the test times out if the
  // loader opens it.
  test.skipIf(process.platform === "win32")(
    "counts a session file that is a symlink to a FIFO as unreadable without opening it",
    async () => {
      const project = join(home, ".claude", "projects", "-work")
      await mkdir(project, { recursive: true })
      expect((await $`mkfifo ${join(project, "pipe")}`.quiet().nothrow()).exitCode).toBe(0)
      await symlink(join(project, "pipe"), join(project, "link.jsonl"))
      await writeFile(join(project, "ok.jsonl"), claudeFixture)
      const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
      expect(loaded.sessions).toHaveLength(1)
      expect(loaded.unreadable).toBe(1)
    },
    10_000,
  )

  test("leaves out a directory named like a session file instead of counting it unreadable", async () => {
    const project = join(home, ".claude", "projects", "-work")
    await mkdir(join(project, "old.jsonl"), { recursive: true })
    await writeFile(join(project, "ok.jsonl"), claudeFixture)
    const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
    expect(loaded.unreadable).toBe(0)
    expect(loaded.sessions).toHaveLength(1)
  })

  test.skipIf(process.platform === "win32")(
    "counts a symlink loop as unreadable and still reads the other sessions",
    async () => {
      const project = join(home, ".claude", "projects", "-work")
      await mkdir(project, { recursive: true })
      await symlink(join(project, "loop.jsonl"), join(project, "loop.jsonl"))
      await writeFile(join(project, "ok.jsonl"), claudeFixture)
      const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
      expect(loaded.sessions).toHaveLength(1)
      expect(loaded.unreadable).toBe(1)
    },
  )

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

  test("a machine with neither host has no sessions", async () => {
    expect(await Effect.runPromise(loadSessions({ HOME: home }))).toEqual({
      sessions: [],
      unreadable: 0,
    })
  })

  // File modes do not stop root, and Windows has none.
  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "counts a file it cannot read and reads the others",
    async () => {
      const project = join(home, ".claude", "projects", "-work")
      await mkdir(project, { recursive: true })
      await writeFile(join(project, "locked.jsonl"), claudeFixture)
      await chmod(join(project, "locked.jsonl"), 0o000)
      await writeFile(join(project, "ok.jsonl"), claudeFixture)
      const loaded = await Effect.runPromise(loadSessions({ HOME: home }))
      expect(loaded.unreadable).toBe(1)
      expect(loaded.sessions).toHaveLength(1)
    },
  )
})
