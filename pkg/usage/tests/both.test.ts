import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm, symlink, utimes } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { PRICE_ROWS } from "../../core/src/pricing/prices.ts"
import { agyThreadReport } from "../../core/src/usage/agy-thread.ts"
import {
  claudeAgentReport,
  claudeLaunchFor,
  measureClaudeAgent,
} from "../../core/src/usage/claude-agent.ts"
import { loadSessions } from "../../runtime/src/usage/load.ts"
import { renderUsageJson, renderUsageText, usageReport } from "../../runtime/src/usage/report.ts"
import { buildTrial } from "../../state/tests/build.ts"

// What this package reads in the files of the hosts against what the JavaScript version reads in the
// same files. Every transcript here is made up.
let trial: string
let remove: () => Promise<void>
beforeAll(async () => {
  ;({ trial, remove } = await buildTrial("usage", ["state", "route"]))
}, 300_000)
afterAll(() => remove())

let home: string
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-usage-")))
})
afterEach(() => rm(home, { recursive: true, force: true, maxRetries: 5 }))

type Env = Readonly<Record<string, string>>
const run = async (words: ReadonlyArray<string>, more: Env = {}) =>
  (await $`${trial} ${words}`.env({ HOME: home, ...more }).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as unknown)

type Line = Readonly<Record<string, unknown>>
type Text = string | Uint8Array | ReadonlyArray<Line | string>
/** The text of a transcript: a string is a line as it is. */
const lines = (all: ReadonlyArray<Line | string>) =>
  all.map((line) => `${typeof line === "string" ? line : JSON.stringify(line)}\n`).join("")
const written = (text: Text) =>
  typeof text === "string" || text instanceof Uint8Array ? text : lines(text)

const put = async (path: string, text: Text) => {
  await mkdir(dirname(join(home, path)), { recursive: true })
  await Bun.write(join(home, path), written(text))
}
const agentFile = (agent: string, session = "s1", project = "p") =>
  `.claude/projects/${project}/${session}/subagents/agent-${agent}.jsonl`

/** What both versions read of each agent, whose transcripts are given by name. */
const both = async (transcripts: Readonly<Record<string, Text>>, more: Env = {}) => {
  for (const [agent, text] of Object.entries(transcripts)) await put(agentFile(agent), text)
  const agents = Object.keys(transcripts)
  const env = { HOME: home, ...more }
  const expected = await Promise.all(
    agents.map(async (agent) => {
      const spent = await Effect.runPromise(measureClaudeAgent(env, agent))
      const read = await Effect.runPromise(claudeAgentReport(env, agent))
      return { agent, spent: spent ?? null, report: "report" in read ? read.report : null }
    }),
  )
  const found = (await run(["agents", ...agents], more)).map((read, at) => ({
    agent: agents[at],
    ...(read as object),
  }))
  expect(found).toEqual(expected)
  return Object.fromEntries(expected.map(({ agent, ...read }) => [agent, read]))
}

let ids = 0
const answer = (
  usage: unknown,
  { id = `msg_${++ids}`, model = "claude-opus-5-6", ...more }: Line = {},
): Line => ({
  type: "assistant",
  uuid: `u-${id as string}`,
  timestamp: "2026-12-20T10:00:00.000Z",
  message: { id, model, usage, content: [{ type: "text", text: "Working." }], ...more },
})
const tokens = (input: number, read = 0, write = 0, output = 0): Line => ({
  input_tokens: input,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
  output_tokens: output,
})
const says = (id: string | undefined, ...content: ReadonlyArray<Line>): Line => ({
  type: "assistant",
  message: { ...(id === undefined ? {} : { id }), content },
})
const text = (words: string): Line => ({ type: "text", text: words })
const call = (name: string, input: unknown = {}): Line => ({ type: "tool_use", name, input })
const user = (content: unknown): Line => ({ type: "user", message: { content } })

describe("what an agent used", () => {
  test("every price of the list, in every mode, place and length", async () => {
    const models = [...new Set(PRICE_ROWS.map(({ model }) => model)), "claude-unlisted-1"]
    const read = await both(
      Object.fromEntries(
        models.map((model, at) => [
          `m${at}`,
          [undefined, "fast", "standard"].flatMap((speed) =>
            [undefined, "us", "global", null].flatMap((inference_geo) =>
              [900, 400_000].map((length) => {
                const usage = { ...tokens(length, 123_457, 0, 77), speed, inference_geo }
                return answer(usage, { model })
              }),
            ),
          ),
        ]),
      ),
    )
    expect(Object.values(read).filter(({ spent }) => spent?.apiEquivalentUsd !== undefined))
      .not //
      .toBeEmpty()
  })

  test("a cache write for an hour, and more of it than was written", () =>
    both({
      hour: [
        answer({ ...tokens(5, 6, 1000, 8), cache_creation: { ephemeral_1h_input_tokens: 400 } }),
        answer({ ...tokens(5, 6, 1000, 8), cache_creation: { ephemeral_1h_input_tokens: 4000 } }),
        answer({ ...tokens(5, 6, 1000, 8), cache_creation: null }),
        answer({ ...tokens(5, 6, 1000, 8), cache_creation: {}, speed: "fast" }),
      ],
    }))

  test("the spellings of a model", () =>
    both(
      Object.fromEntries(
        [
          " Claude-Opus-5-6 ",
          "claude-opus-5-6[1m]",
          "anthropic/claude-opus-5-6-20261104",
          "a/b/claude-opus-5-6[x]",
          "claude-opus-5-6-2026110",
          "kimi-k3.2-flash",
          "k3.2-flash",
          "kimi-k2",
          "",
          "/",
          "[1m]",
          "20261104",
          "-20261104",
        ].map((model, at) => [`s${at}`, [answer(tokens(1000, 0, 0, 1000), { model })]]),
      ),
    ))

  test("an answer once, by its last line and in its first place", async () => {
    const read = await both({
      again: [
        answer(tokens(1, 2, 3, 4), { id: "a" }),
        answer(tokens(10, 20, 30, 40), { id: "b", model: "nobody" }),
        answer(tokens(100, 200, 300, 400), { id: "a" }),
        {
          ...answer(tokens(7)),
          message: { model: "claude-opus-5-6", usage: tokens(7) },
          uuid: "x",
        },
        {
          ...answer(tokens(8)),
          message: { model: "claude-opus-5-6", usage: tokens(8) },
          uuid: "x",
        },
        { type: "assistant", message: { usage: tokens(9) } },
      ],
    })
    expect(read.again?.spent).toMatchObject({ input: 118, calls: 3, unpricedCalls: 1 })
  })

  test("lines that are cut, malformed or of another version", () => {
    const whole = JSON.stringify(answer(tokens(5, 5, 5, 5)))
    const usage = tokens(3, 3, 3, 3)
    const good = { type: "assistant", uuid: "u" }
    return both({
      cut: `${whole}\n${JSON.stringify(answer(tokens(6))).slice(0, -30)}`,
      unended: whole,
      empty: "",
      returns: `${whole}\r\n\r\n${whole.replace("msg_", "other_")}\r\n`,
      mark: `\uFEFF${whole}\n`,
      bytes: Buffer.concat([
        Buffer.from(whole.slice(0, -40)),
        Buffer.from([0xff, 0xc3]),
        Buffer.from(whole.slice(-40)),
      ]),
      surrogates: whole.replace("Working.", "\\ud83d\\ude00 \\u0000"),
      odd: [
        '"usage"',
        '["usage"]',
        '{"usage": 1}',
        { ...good, message: null },
        { ...good, message: ["usage"] },
        { ...good, message: { usage: null } },
        { ...good, message: { usage: [] } },
        { ...good, message: { id: null, usage } },
        { ...good, message: { id: 7, usage } },
        { ...good, message: { id: "model-null", model: null, usage } },
        { ...good, message: { id: "model-7", model: 7, usage } },
        { ...good, message: { id: "made-up", model: "<synthetic>", usage } },
        { ...good, uuid: null, message: { id: "uuid-null", usage } },
        { ...good, type: "user", message: { id: "user", usage } },
        { type: 1, message: { id: "type-1", usage } },
        { message: { id: "no-type", usage } },
        ...[null, "5", true, -5, 0, {}, []].map((input_tokens, at) => ({
          ...good,
          message: { id: `count-${at}`, usage: { ...usage, input_tokens } },
        })),
        '{"type":"assistant","message":{"id":"huge","usage":{"input_tokens":1e999,"output_tokens":3}}}',
        '{"type":"assistant","message":{"id":"twice","usage":{"input_tokens":1,"input_tokens":2}}}',
        '{"type":"user","type":"assistant","message":{"id":"kind","usage":{"input_tokens":4}}}',
        ...[7, "x", [], { ephemeral_1h_input_tokens: "5" }].map((cache_creation, at) => ({
          ...good,
          message: { id: `write-${at}`, usage: { ...usage, cache_creation } },
        })),
        { ...good, message: { id: "speed", usage: { ...usage, speed: 1 } } },
        {
          ...good,
          message: { id: "new", new: { usage: 1 }, usage: { ...usage, new: [1] } },
          new: 1,
        },
      ],
      deep: `{"type":"assistant","x":${"[".repeat(3000)}${"]".repeat(3000)},"message":{"id":"d","usage":{"input_tokens":4}}}`,
    })
  })

  test("half a token and half a character are left to the JavaScript", async () => {
    await put(agentFile("token"), [answer(tokens(1.5))])
    expect(await run(["agents", "token"])).toEqual(["unclear"])
    await put(agentFile("character"), [says("a", text("\ud800"))])
    expect(await run(["agents", "character"])).toEqual(["unclear"])
  })
})

describe("the report of an agent", () => {
  test("its last answer, and none while it works", async () => {
    const report = "result: done\n\nevidence:\n1: yes"
    const read = await both({
      plain: [
        user("Go"),
        says("a", text("First.")),
        user([{ type: "tool_result" }]),
        says("b", text(report)),
      ],
      blocks: [
        says("a", text("old")),
        says("b", { type: "thinking", thinking: "x" }),
        says("b", text(" one ")),
        says("b", text("two\n")),
      ],
      thinks: [says("a", text("told")), says("b", { type: "thinking" })],
      works: [says("a", text("told"), call("Bash"))],
      split: [says("a", text("told")), says("a", call("Bash"))],
      handed: [
        says("a", text("Here.")),
        says("a", call("SubagentHandback", { message: ` ${report}\n` })),
      ],
      handedTwice: [
        says(
          "a",
          call("SubagentHandback", { message: "1" }),
          call("SubagentHandback", { message: "2" }),
        ),
      ],
      handedLate: [says("a", call("SubagentHandback", { message: "1" }), call("Bash"))],
      handedBlank: [says("a", text("x"), call("SubagentHandback", { message: " \n" }))],
      handedOdd: [says("a", text("x"), call("SubagentHandback", { message: 1 }))],
      handedList: [says("a", text("x"), call("SubagentHandback", ["message"]))],
      resumed: [says("a", text(report)), user([text("More, please.")])],
      resumedText: [says("a", text(report)), user("More, please.")],
      result: [says("a", text(report)), user([{ type: "tool_result", content: "x" }])],
      later: [
        says("a", text(report)),
        { type: "system" },
        { type: "progress", note: '"assistant"' },
      ],
      fault: [
        says("a", text(report)),
        { ...says("b", text("API Error")), isApiErrorMessage: true },
      ],
      faultBefore: [
        { ...says("b", text("API Error")), isApiErrorMessage: true },
        says("a", text(report)),
      ],
      noFault: [{ ...says("b", text("x")), isApiErrorMessage: false }],
      oddFault: [says("a", text(report)), { ...says("b", text("x")), isApiErrorMessage: "yes" }],
      noId: [says(undefined, text("1")), says(undefined, text("2"))],
      noIdBefore: [says(undefined, text("1")), says("a", text("2"))],
      whole: [{ type: "assistant", message: { id: "a", content: ` ${report} ` } }],
      blank: [says("a", text("told")), says("b", text(" \u00a0\ufeff\n"))],
      noText: [says("a", text("told")), says("b", { type: "text" })],
      oddBlock: [says("a", text("told")), says("b", text("x"), { type: "text", text: null })],
      oddName: [says("a", text("told")), says("b", { type: "tool_use", name: 3 })],
      oddContent: [
        says("a", text("told")),
        { type: "assistant", message: { id: "b", content: 5 } },
      ],
      noMessage: [says("a", text("told")), { type: "assistant" }],
      cut: `${JSON.stringify(says("a", text(report)))}\n{"type":"assistant","message":{"id":"b","content":[{"type":"te`,
      other: 'assistant\n"assistant"\n',
      nothing: "",
    })
    expect(read.plain?.report).toBe(report)
    expect(read.handedTwice?.report).toBe("2")
    expect(read.resumed?.report).toBeNull()
  })

  test("a line longer than what is read at once, and characters on every edge", async () => {
    const long = "é€😀 ".repeat(200_000)
    const read = await both({
      long: [
        answer(tokens(5), { id: "a" }),
        says("b", text(long)),
        user([{ type: "tool_result", content: long }]),
      ],
      many: Array.from({ length: 9000 }, (_, at) =>
        answer(tokens(at, 1, 1, 1), {
          id: `m${at >> 1}`,
          content: [text(`é${"😀".repeat(at % 97)}`)],
        }),
      ),
    })
    expect(read.long?.report).toBe(long.trim())
    expect(read.many?.spent?.calls).toBe(4500)
  })

  test("the session in use first, then any other", async () => {
    await put(agentFile("a", "s2", "q"), [says("a", text("of s2"))])
    await put(agentFile("a", "s0", "r"), [says("a", text("of s0"))])
    await put(agentFile("b", "s0.jsonl", "r"), [says("a", text("no session"))])
    await symlink(join(home, agentFile("a", "s2", "q")), join(home, "linked"))
    await mkdir(join(home, dirname(agentFile("c", "s3", "r"))), { recursive: true })
    await symlink(join(home, "linked"), join(home, agentFile("c", "s3", "r")))
    await mkdir(join(home, agentFile("d", "s3", "r")), { recursive: true })
    const read = await Promise.all(
      ["s0", " s2 ", "../s2", ""].map(async (session) => {
        const more = { CLAUDE_CODE_SESSION_ID: session }
        const env = { HOME: home, ...more }
        const agents = ["a", "b", "c", "d", "none", "../a", "", "x:y"]
        const expected = await Promise.all(
          agents.map(async (agent) => {
            const found = await Effect.runPromise(claudeAgentReport(env, agent))
            return "report" in found ? found.report : null
          }),
        )
        const found = (await run(["agents", ...agents], more)) as Array<{ report: string }>
        expect(found.map(({ report }) => report)).toEqual(expected as Array<string>)
        return expected[0]
      }),
    )
    expect(read.slice(0, 2)).toEqual(["of s0", "of s2"])
    expect(await run(["agents", "a"], { CLAUDE_CONFIG_DIR: join(home, "none") })).toEqual([
      { spent: null, report: null },
    ])
  })
})

describe("the agent that was launched for an Assignment", () => {
  const since = "2026-12-20T10:00:00.700Z"
  const task = "assignment-0abc-12de"
  const prompt = `Role: Reviewer.code (holyagent:default-reader). Assignment: ${task}.\nRead the brief.`
  const begins = (content: unknown, timestamp: unknown = "2026-12-20T10:00:01.000Z"): Line => ({
    type: "user",
    timestamp,
    message: { role: "user", content },
  })
  const bothFind = async (session: string) => {
    const more = { CLAUDE_CODE_SESSION_ID: session }
    const found = await Effect.runPromise(claudeLaunchFor({ HOME: home, ...more }, task, since))
    const { agentId: agent, type: kind = null, model = null, effort = null } = found ?? {}
    expect(await run(["launch", task, since], more)).toEqual([
      agent === undefined ? null : { agent, kind, model, effort },
    ])
    return found
  }

  test("by the first line of its prompt, the last one since the dispatch", async () => {
    await put(agentFile("early"), [begins(prompt, "2026-12-20T10:00:00.699Z")])
    await put(agentFile("said"), [begins(`Do this:\n${prompt}`)])
    await put(agentFile("parts"), [begins([{ type: "text", text: prompt }])])
    await put(agentFile("other"), [begins(prompt.replace("12de", "12df"))])
    await put(agentFile("late"), [says("a", text("Hi.")), begins(prompt)])
    await put(agentFile("cut"), JSON.stringify(begins(prompt)).slice(0, -9))
    await put(agentFile("timeless"), [begins(prompt, 5)])
    expect(await bothFind("s1")).toBeUndefined()

    await put(agentFile("one"), [begins(prompt)])
    await put(agentFile("two"), [begins(prompt, "2026-12-20T10:00:02.000Z")])
    await put(agentFile("three", "s2"), [begins(prompt, "2026-12-20T10:00:03.000Z")])
    expect(await bothFind("s1")).toEqual({ agentId: "two" })
    expect(await bothFind("s2")).toEqual({ agentId: "three" })
    expect(await bothFind("s3")).toEqual({ agentId: "three" })

    const meta = agentFile("two").replace(".jsonl", ".meta.json")
    const launch = { agentType: "holyagent:default-reader", model: "claude-opus-5-6" }
    await put(meta, JSON.stringify({ ...launch, effort: "high", spawnDepth: 1 }))
    expect(await bothFind("s1")).toMatchObject({ type: launch.agentType, effort: "high" })
    await put(meta, JSON.stringify(launch))
    expect(await bothFind("s1")).toMatchObject({ model: launch.model })
    await put(meta, "{")
    expect(await bothFind("s1")).toEqual({ agentId: "two" })
  })
})

const ID = "assignment-0abc-12de"
const START = "2026-12-20T10:00:00.700Z"
const PROMPT = `Role: Worker.implementation (holyagent-default-writer). Assignment: ${ID}.\nRead the brief.`
const step = (content: string | undefined, more: Line = {}): Line => ({
  type: "PLANNER_RESPONSE",
  content,
  created_at: "2026-12-20T10:05:00Z",
  ...more,
})
const asked = (content: string, more: Line = {}): Line => ({
  type: "USER_INPUT",
  step_index: 0,
  content,
  created_at: "2026-12-20T10:00:00Z",
  ...more,
})
const REPORT = "result: done\n\n evidence: \n1: yes"

test("the report of a thread of agy", async () => {
  const cut = { truncated_fields: ["content"] }
  const cases: Readonly<Record<string, readonly [Text, Text?]>> = {
    plain: [
      [
        asked(PROMPT),
        { type: "CODE_ACTION" },
        step("Reading.", { tool_calls: [{}] }),
        step(REPORT),
      ],
    ],
    wrapped: [
      [
        asked(
          `<USER_REQUEST>\n[T3 Code: sent by x]\nAct as the worker sub-agent for this task. \n\n  ${PROMPT}`,
        ),
        step(REPORT),
      ],
    ],
    wrappedOdd: [
      [asked(`Act as the big worker sub-agent for this task.\n${PROMPT}`), step(REPORT)],
    ],
    other: [[asked(PROMPT.replace(ID, "assignment-0abc-12df")), step(REPORT)]],
    mentions: [[asked(`See this:\n${PROMPT}`), step(REPORT)]],
    trailing: [[asked(PROMPT.replace(`${ID}.`, `${ID}. `)), step(REPORT)]],
    early: [[asked(PROMPT, { created_at: "2026-12-20T09:59:59Z" }), step(REPORT)]],
    noTime: [[asked(PROMPT, { created_at: undefined }), step(REPORT)]],
    works: [[asked(PROMPT), step(REPORT), step("More.", { tool_calls: [{}] })]],
    asks: [[asked(PROMPT), step(REPORT), asked("And?")]],
    after: [[asked(PROMPT), step(REPORT), asked("Thanks"), step("Welcome.")]],
    shortName: [[asked(PROMPT.replace("holyagent-default-writer", "x")), step(REPORT)]],
    noName: [[asked(PROMPT.replace("holyagent-default-writer", "")), step(REPORT)]],
    noEvidence: [[asked(PROMPT), step("One."), step("Two.")]],
    cut: [
      [asked(PROMPT), step("Rep", { step_index: 4, ...cut }), step("Bye.", { step_index: 5 })],
      [asked("x"), step(REPORT, { step_index: 4 }), step("not this", { step_index: 4 })],
    ],
    cutAlone: [[asked(PROMPT), step("Rep", { step_index: 4, ...cut })]],
    cutNoIndex: [
      [asked(PROMPT), step("Rep", cut)],
      [asked("x"), step("first"), step("second")],
    ],
    cutElse: [[asked(PROMPT), step("Rep", { truncated_fields: ["thinking"] })]],
    odd: [
      [
        asked(PROMPT),
        step(REPORT),
        step("a", { step_index: 1.5 }),
        step("b", { step_index: null }),
        step("c", { tool_calls: null }),
        step("d", { truncated_fields: [1] }),
        { type: "PLANNER_RESPONSE", content: 5 },
        '{"type":"PLANNER_RESPONSE","content":"cut',
      ],
    ],
    empty: [""],
  }
  const profile = `.t3/userdata/providers/antigravity/${"a1".repeat(32)}`
  const seen: Record<string, unknown> = {}
  for (const [name, [short, full]] of Object.entries(cases)) {
    const logs = `${profile}/antigravity-acp/brain/${name}/.system_generated/logs`
    await put(`${logs}/transcript.jsonl`, short)
    if (full !== undefined) await put(`${logs}/transcript_full.jsonl`, full)
    const expected = (await Effect.runPromise(agyThreadReport({ HOME: home }, ID, START))) ?? null
    const found = await run(["thread", ID, START])
    expect({ name, found }).toEqual({ name, found: [expected] })
    seen[name] = expected
    await rm(join(home, profile), { recursive: true })
  }
  expect(seen).toMatchObject({
    plain: REPORT,
    wrapped: REPORT,
    after: REPORT,
    cut: REPORT,
    works: null,
  })
  // One that was last written before the Assignment started belongs to another.
  const path = `${profile}/antigravity-acp/brain/x/.system_generated/logs/transcript.jsonl`
  await put(path, [asked(PROMPT), step(REPORT)])
  await utimes(join(home, path), new Date(0), new Date(0))
  expect(await run(["thread", ID, START])).toEqual([null])
})

/** The overview as both versions print it. */
const overviews = async (more: Env = {}) => {
  const { sessions, unreadable } = await Effect.runPromise(loadSessions({ HOME: home, ...more }))
  const report = usageReport(sessions, unreadable)
  expect(await run(["json"], more)).toEqual([renderUsageJson(report)])
  expect(await run(["text"], more)).toEqual([renderUsageText(report)])
  return report
}

describe("the overview of all sessions", () => {
  test("nothing", async () => {
    await overviews()
    await put(".claude/projects/p/a.jsonl", "")
    await put(".claude/projects/p/b.jsonl", "x\n\n \u00a0\n")
    expect(await overviews()).toMatchObject({ sessions: 2, skippedLines: 1, turns: 0 })
  })

  test("sessions of Claude Code and Pi, with copies, media and faults", async () => {
    const at = (minute: number) => `2026-12-20T10:${String(minute).padStart(2, "0")}:00.5Z`
    const image = { type: "image", source: {} }
    const turn = (minute: number, model: string, usage: Line, id = `t${minute}`) => ({
      ...answer(usage, { id, model }),
      timestamp: at(minute),
    })
    await put(
      ".claude/projects/p/one.jsonl",
      `\uFEFF${lines(
        Array.from({ length: 13 }, (_, n) =>
          turn(
            40 - n,
            n % 3 === 0 ? "claude-opus-5-6" : "claude-haiku-5-5",
            tokens(n * 1111, 7, n, 5),
          ),
        ),
      )}${lines([
        { ...turn(1, "claude-opus-5-6", tokens(1)), timestamp: undefined },
        { ...turn(2, "claude-opus-5-6", tokens(1)), timestamp: null },
        turn(3, "<synthetic>", tokens(5)),
        {
          type: "user",
          uuid: "m1",
          message: {
            content: [image, { type: "tool_result", content: [image, { type: "video" }] }],
          },
        },
        { type: "user", uuid: "m1", message: { content: [image] } },
        { type: "user", message: { content: [image] } },
        { type: "user", uuid: "m2", message: { content: "text" } },
        {
          type: "user",
          uuid: "m3",
          message: {
            content: [
              {
                type: "tool_result",
                content: [
                  {
                    type: "tool_result",
                    content: [
                      {
                        type: "tool_result",
                        content: [{ type: "tool_result", content: [image] }, image],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
        { type: "summary" },
        "not JSON",
        { message: {} },
        { type: "assistant", uuid: "n", message: { model: null, usage: tokens(1) } },
        { type: "assistant", uuid: "k", message: { usage: tokens(1) }, timestamp: at(5) },
      ])}`,
    )
    // A resumed session has the lines of the one before it.
    await put(".claude/projects/p/s/subagents/agent-x.jsonl", [
      turn(40, "claude-opus-5-6", tokens(0, 7, 0, 5)),
      turn(39, "claude-sonnet-5-6", tokens(9, 9, 9, 9), "t39"),
    ])
    const names = [
      "claude-opus-5-6@20260101",
      "claude-x@12",
      "openai/gpt-oss-120b",
      "a/b/c/d",
      "a/b/c/d/e",
      "/x",
      "x/",
      "llama3:8b",
      "-x",
      ".x",
      "x y",
      "https://x.y/z",
      "me@example.com",
      "sk-abc",
      "SK-abc",
      "ghp_x",
      "xoxb-1",
      "xox--1",
      "AKIAABCDEFGHIJKL",
      "AKIAABC",
      "AIzaX",
      "eyJx",
      "abcdefghijklmnopqrstuvwx",
      "abcdefghijklmnopqrstuvw",
      "claude-abcdefghijklmnopqrstuvwxyz",
      "x".repeat(20) + "-" + "y".repeat(44),
      "é",
      "",
      "github_pat_1",
      "accounts/fireworks/models/kimi-k2-instruct",
      "x@latest",
      "x@",
      "a+b",
    ]
    await put(
      ".claude/projects/p/names.jsonl",
      names.map((model, n) => turn(50, model, tokens(100_000 + n * 7), `n${n}`)),
    )
    await put(".claude/projects/.hidden/no.jsonl", [turn(1, "hidden", tokens(1))])
    await put(".claude/projects/p/.no.jsonl", [turn(1, "hidden", tokens(1))])
    await put(".claude/projects/p/dir.jsonl/in.jsonl", [turn(4, "claude-fable-5", tokens(3))])
    const projects = join(home, ".claude/projects/p")
    await symlink(join(projects, "one.jsonl"), join(projects, "link.jsonl"))
    await symlink(projects, join(projects, "loop"))
    await symlink(projects, join(projects, "folder.jsonl"))
    await symlink("nowhere", join(projects, "broken.jsonl"))
    await $`mkfifo ${join(projects, "pipe.jsonl")}`
    const entry = (id: string, more: Line) => ({ type: "message", id, timestamp: at(20), ...more })
    const used = { input: 11, output: 22, cacheRead: 33, cacheWrite: 44 }
    const pi = [
      entry("p1", {
        message: { role: "assistant", provider: "openai-codex", model: "gpt-6.2-sol", usage: used },
      }),
      entry("p2", { message: { role: "toolResult", usage: used, content: [image] } }),
      entry("p3", { message: { role: "user", usage: used, content: [image, { type: "video" }] } }),
      entry("p4", { usage: used, provider: "zai", model: "glm-5.3" }),
      { type: "usage", id: "p5", usage: used, provider: "zai", model: "glm-5.3" },
      { type: "compaction", id: "p6", timestamp: at(21), usage: used },
      { type: "custom_message", id: "p7", content: [image], usage: used },
      {
        type: "message",
        id: "p8",
        message: { role: "assistant", timestamp: 1766224800000, usage: used },
      },
      { type: "message", id: "p9", message: { role: "assistant", timestamp: "x", usage: used } },
      { type: "message", message: { role: "assistant", usage: used } },
      { type: "usage", id: "p10", usage: null },
      { type: "session", id: "p11", version: 9 },
      { type: "usage", id: "p12", message: { usage: { input: "1" } }, usage: used },
      { type: "usage", id: "p13", message: { role: "assistant" }, usage: used },
    ]
    await put(".pi/agent/sessions/a/one.jsonl", pi)
    await put(".pi/agent/sessions/a/fork.jsonl", [
      ...pi,
      entry("p20", {
        message: { role: "assistant", provider: "zai", model: "glm-5.3", usage: used },
      }),
    ])
    const report = await overviews()
    expect(report.unreadableFiles).toBe(1)
    expect(report.media.images).toBeGreaterThan(0)
    expect(report.models.length).toBeGreaterThan(10)
    await rm(join(home, ".pi"), { recursive: true })
    await put("other/sessions/one.jsonl", pi)
    await overviews({ PI_CODING_AGENT_DIR: "~/other" })
    await overviews({ PI_CODING_AGENT_DIR: join(home, "other") })
    expect(await run(["text"], { PI_CODING_AGENT_DIR: "other" })).toEqual(["unclear"])
  })

  test("rollouts of Codex, with forks, reviews, older versions and faults", async () => {
    const used = (input: number, cached = 0, output = 1, written = 0) => ({
      input_tokens: input,
      cached_input_tokens: cached,
      cache_write_input_tokens: written,
      output_tokens: output,
    })
    let second = 0
    const line = (type: string, payload: unknown) => ({
      timestamp: new Date(Date.UTC(2026, 11, 20, 9, 0, ++second)).toISOString(),
      type,
      payload,
    })
    const event = (type: string, more: Line = {}) => line("event_msg", { type, ...more })
    const meta = (id: string) => line("session_meta", { id, model_provider: "openai" })
    const turn = (turn_id: string, model = "gpt-6-sol") => line("turn_context", { turn_id, model })
    const count = (total: Line, last: Line) =>
      event("token_count", { info: { total_token_usage: total, last_token_usage: last } })
    const request = (response_id: string, usage: Line, more: Line = {}) =>
      line("token_usage_record", { response_id, usage, model: "gpt-6-luna", ...more })
    const says = (role: string, ...content: ReadonlyArray<Line>) =>
      line("response_item", { type: "message", role, content })
    const image = { type: "input_image", image_url: "x" }
    const old = [
      turn("t1"),
      says("user", { type: "input_text", text: "x" }, image),
      event("token_count", { info: null }),
      count(used(100, 40, 5), used(100, 40, 5)),
      count(used(100, 40, 5), used(100, 40, 5)),
      count(used(300, 140, 9), used(200, 100, 4)),
      event("task_started", { turn_id: "t2" }),
      count(used(300, 140, 9), used(200, 100, 4)),
      count(used(410, 140, 10), used(110, 0, 1)),
    ]
    const named = [
      event("task_started", { turn_id: "t3" }),
      says("user", image),
      says("user", image, image),
      request("r1", used(50, 20, 3, 10)),
      count(used(460, 160, 13), used(50, 20, 3)),
      request("r2", used(5, 50, 3), { model: null }),
      count(used(1), used(1)),
    ]
    await put(".codex/sessions/2026/12/20/rollout-a.jsonl", [meta("a"), ...old, ...named])
    await put(".codex/sessions/2026/12/20/rollout-b.jsonl", [
      meta("b"),
      meta("a"),
      ...[...old, ...named].map((copy) => ({ ...copy, timestamp: "2026-12-21T09:00:00Z" })),
      request("r3", used(7)),
      event("raw_response_completed", {
        response_id: "r4",
        guardian: { model: "gpt-6.2-sol" },
        token_usage: used(9),
      }),
      event("raw_response_completed", { response_id: "r5", token_usage: used(9) }),
      line("response_item", { type: "function_call_output", call_id: "c1", output: [image] }),
      line("response_item", { type: "function_call_output", call_id: "c2", output: "text" }),
    ])
    await put(".codex/sessions/2026/12/20/rollout-odd.jsonl", [
      meta("odd"),
      "cut {",
      line("event_msg", null),
      line("event_msg", []),
      line("event_msg", {}),
      { type: "event_msg" },
      { payload: {} },
      line("turn_context", { model: 7 }),
      line("token_usage_record", { usage: used(3) }),
      line("token_usage_record", { response_id: "r9" }),
      line("response_item", { type: "function_call_output" }),
      event("token_count", { info: 5 }),
      event("token_count", { info: { total_token_usage: used(8) } }),
      line("world_state", { model: 7 }),
      '{"timestamp":"2026-12-20T09:00:00Z","type":"token_usage_record","payload":{"resp',
    ])
    const report = await overviews()
    expect(report.turns).toBe(7)
    expect(report.tokens).toEqual({
      uncachedInput: 60 + 100 + 110 + 20 + 0 + 7 + 9,
      cacheRead: 40 + 100 + 20 + 5,
      cacheWrite: 10,
      output: 5 + 4 + 1 + 3 + 3 + 1 + 1,
    })
    expect(report.mediaBySource.codex).toEqual({ images: 5, videos: 0 })
    expect(report.providers.map(({ provider }) => provider)).toEqual(["openai"])
    await $`mv ${join(home, ".codex")} ${join(home, "other")}`
    expect((await overviews({ CODEX_HOME: join(home, "other") })).turns).toBe(7)
  })
})
