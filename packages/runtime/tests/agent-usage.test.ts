import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Assignment } from "@holyagent/core/domain/assignment.ts"
import { sumUsage } from "@holyagent/core/domain/usage.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { requestCost } from "../../core/src/pricing/prices.ts"
import {
  claudeAgentTranscript,
  measureClaudeTranscript,
} from "../../core/src/usage/claude-agent.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { assignment, NOW } from "./fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

/** One assistant line of a transcript: a model response with its usage. */
const response = (
  id: string,
  model: string,
  usage: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) =>
  JSON.stringify({
    type: "assistant",
    uuid: `uuid-${id}-${Math.random()}`,
    timestamp: NOW,
    ...extra,
    message: { id, model, role: "assistant", content: [{ type: "text", text: "..." }], usage },
  })

/**
 * A transcript fixture: three responses (the first written twice, as Claude Code writes one line
 * for each content block, the earlier line with a partial count), a synthetic message, a user line
 * that only mentions usage, and a line that is not JSON.
 */
const TRANSCRIPT = [
  JSON.stringify({ type: "user", uuid: "u1", message: { role: "user", content: "the usage" } }),
  response("msg_a", "claude-sonnet-5-5", {
    input_tokens: 1000,
    output_tokens: 10,
    cache_read_input_tokens: 500_000,
    cache_creation_input_tokens: 20_000,
    cache_creation: { ephemeral_1h_input_tokens: 20_000, ephemeral_5m_input_tokens: 0 },
  }),
  response("msg_a", "claude-sonnet-5-5", {
    input_tokens: 1000,
    output_tokens: 2000,
    cache_read_input_tokens: 500_000,
    cache_creation_input_tokens: 20_000,
    cache_creation: { ephemeral_1h_input_tokens: 20_000, ephemeral_5m_input_tokens: 0 },
    speed: "standard",
    inference_geo: "global",
  }),
  response("msg_b", "claude-sonnet-5-5", {
    input_tokens: 3,
    output_tokens: 500,
    cache_read_input_tokens: 100_000,
    cache_creation_input_tokens: 10_000,
    cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 10_000 },
  }),
  response("msg_c", "mystery-model-9", { input_tokens: 7, output_tokens: 8 }),
  response("msg_s", "<synthetic>", { input_tokens: 99_999, output_tokens: 99_999 }),
  'not json, but it says "usage"',
].join("\n")

/**
 * What {@link TRANSCRIPT} adds up to, worked out by hand from the Sonnet 5.5 list prices (USD per
 * million tokens: input 2, cache read 0.1, cache write 2.5 for 5 minutes and 4 for 1 hour, output
 * 10): msg_a is 0.002 + 0.05 + 0.08 + 0.02, msg_b is 0.000006 + 0.01 + 0.025 + 0.005, and the call
 * of the unknown model is left out of the cost.
 */
const MEASURED = {
  input: 1010,
  cacheRead: 600_000,
  cacheWrite: 30_000,
  output: 2508,
  calls: 3,
  apiEquivalentUsd: 0.192006,
  unpricedCalls: 1,
}

describe("measureClaudeTranscript", () => {
  test("sums each response once and prices the calls that have a list price", () => {
    expect(measureClaudeTranscript(TRANSCRIPT, requestCost)).toEqual(MEASURED)
  })

  test("a transcript without a model call measures nothing", () => {
    expect(measureClaudeTranscript("", requestCost)).toBeUndefined()
    expect(
      measureClaudeTranscript(`${JSON.stringify({ type: "user", uuid: "u" })}\nnope`, requestCost),
    ).toBe(undefined)
  })

  test("without a price table the tokens are kept and no call is priced", () => {
    expect(measureClaudeTranscript(TRANSCRIPT, undefined)).toEqual({
      input: 1010,
      cacheRead: 600_000,
      cacheWrite: 30_000,
      output: 2508,
      calls: 3,
      unpricedCalls: 3,
    })
  })

  test("no cost is given when no call has a price", () => {
    const text = response("msg_x", "mystery-model-9", { input_tokens: 5, output_tokens: 6 })
    expect(measureClaudeTranscript(text, requestCost)).toEqual({
      input: 5,
      cacheRead: 0,
      cacheWrite: 0,
      output: 6,
      calls: 1,
      unpricedCalls: 1,
    })
  })
})

describe("the record", () => {
  test("a record without usage decodes unchanged and one with usage decodes strictly", () => {
    const decodeRecord = Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })
    expect(decodeRecord(assignment())).not.toHaveProperty("usage")
    const finished = assignment({
      state: "Failed",
      result: "errored",
      specialist: {
        agentId: "a1",
        model: "sonnet",
        effort: "high",
        startedAt: NOW,
        finishedAt: NOW,
      },
    })
    expect(decodeRecord({ ...finished, usage: MEASURED }).usage).toEqual(MEASURED)
    expect(() => decodeRecord({ ...finished, usage: { ...MEASURED, path: "/x" } })).toThrow()
    expect(() => decodeRecord({ ...finished, usage: { ...MEASURED, output: -1 } })).toThrow()
  })

  test("a sum adds the parts that were measured and ignores the rest", () => {
    expect(sumUsage([{}, {}])).toBeUndefined()
    expect(
      sumUsage([
        { usage: MEASURED },
        {},
        { usage: { input: 1, cacheRead: 2, cacheWrite: 3, output: 4, calls: 1 } },
      ]),
    ).toEqual({
      input: 1011,
      cacheRead: 600_002,
      cacheWrite: 30_003,
      output: 2512,
      calls: 4,
      apiEquivalentUsd: 0.192006,
      unpricedCalls: 1,
      agents: 2,
    })
  })
})

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-usage-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-usage-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

/** The session the transcripts of the fixtures belong to. */
const SESSION = "11111111-2222-3333-4444-555555555555"

const agent = (argv: ReadonlyArray<string>, stdin?: string, env: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: folder,
        env: { HOME: home, CLAUDE_CODE_SESSION_ID: SESSION, ...env },
        stdin:
          stdin === undefined
            ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
            : Effect.succeed(stdin),
      },
      "agent",
    ),
  )

type Result = Awaited<ReturnType<typeof agent>>
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

/** Writes the transcript of the agent `id` where Claude Code keeps it, in a project folder. */
const writeTranscript = async (id: string, text: string, session = SESSION) => {
  const directory = join(home, ".claude", "projects", "-work-project", session, "subagents")
  await mkdir(directory, { recursive: true })
  await Bun.write(join(directory, `agent-${id}.jsonl`), text)
}

/** Plans, dispatches and records a review Assignment run by the agent `agentId`. */
const running = async (agentId: string) => {
  const id = String(
    data(
      await agent([
        "assignment",
        "create",
        "--role-task=Reviewer.security",
        "--objective=Check the undo paths",
        "--criterion=blocking:behavior:Every undo path is traced",
      ]),
    )["id"],
  )
  data(await agent(["assignment", "dispatch", `--id=${id}`]))
  data(await agent(["assignment", "record", id, `--agent=${agentId}`]))
  return id
}

/** Closes as success; the agent CLI takes the report as a file. */
const close = async (id: string, extra: Record<string, string> = {}) => {
  const report = join(home, `${id}.md`)
  await Bun.write(report, "result: traced every path\n")
  return agent(
    ["assignment", "close", id, "--outcome", "success", "--report-file", report],
    undefined,
    extra,
  )
}

const shownFull = async (id: string) => data(await agent(["assignment", "show", id, "--full"]))

const SPEND = {
  input: 1010,
  cacheRead: 600_000,
  cacheWrite: 30_000,
  output: 2508,
  calls: 3,
  apiEquivalentUsd: 0.192006,
  unpricedCalls: 1,
}

describe("assignment close measures the agent", () => {
  test("records the tokens, calls and API-equivalent cost of the agent's transcript", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a1")
    await writeTranscript("a1", TRANSCRIPT)

    const closed = data(await close(id))

    expect(closed).toMatchObject({ id, state: "Succeeded" })
    expect((await shownFull(id))["spend"]).toEqual(SPEND)
    const row = (data(await agent(["assignment", "show", id]))["assignments"] as Array<unknown>)[0]
    expect(row).toMatchObject({ id, spend: SPEND })
  })

  test("a missing transcript records nothing and the close still succeeds", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a2")

    const closed = data(await close(id))

    expect(closed).toMatchObject({ id, state: "Succeeded" })
    expect(await shownFull(id)).not.toHaveProperty("spend")
  })

  test("an unreadable transcript records nothing and the close still succeeds", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a3")
    // A folder where the transcript file belongs cannot be read as one.
    await mkdir(
      join(home, ".claude", "projects", "-work-project", SESSION, "subagents", "agent-a3.jsonl"),
      { recursive: true },
    )

    expect(data(await close(id))).toMatchObject({ id, state: "Succeeded" })
    expect(await shownFull(id)).not.toHaveProperty("spend")
  })

  test("another session's folder is searched when the current one has no such agent", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a4")
    await writeTranscript("a4", TRANSCRIPT, "99999999-aaaa-bbbb-cccc-dddddddddddd")

    data(await close(id))

    expect((await shownFull(id))["spend"]).toEqual(SPEND)
  })

  test("another host records nothing", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a5")
    await writeTranscript("a5", TRANSCRIPT)

    // The Codex host gives no per-agent totals cheaply, so it leaves the figures absent.
    data(await close(id, { HOLYAGENT_HOST: "codex" }))

    expect(await shownFull(id)).not.toHaveProperty("spend")
  })

  test("the record holds numbers only, never a path of the transcript", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a6")
    await writeTranscript("a6", TRANSCRIPT)
    data(await close(id))

    const text = JSON.stringify(await shownFull(id))

    expect(text).not.toContain(home)
    expect(text).not.toContain(".claude")
    expect(text).not.toContain("subagents")
  })

  test("a stopped agent's spend is recorded too", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    const id = await running("a7")
    await writeTranscript("a7", TRANSCRIPT)

    data(await agent(["assignment", "close", id, "--outcome", "stopped"]))

    expect((await shownFull(id))["spend"]).toEqual(SPEND)
  })
})

describe("the spend per Intent", () => {
  test("status and intent show sum what the measured Assignments spent", async () => {
    const created = data(await agent(["intent", "create", "--objective=Harden setup"]))
    const intentId = String(created["id"])
    const first = await running("b1")
    const second = await running("b2")
    const unmeasured = await running("b3")
    await writeTranscript("b1", TRANSCRIPT)
    await writeTranscript(
      "b2",
      response("msg_z", "claude-sonnet-5-5", { input_tokens: 10, output_tokens: 20 }),
    )
    data(await close(first))
    data(await close(second))
    data(await close(unmeasured))

    const summed = {
      agents: 2,
      input: 1020,
      cacheRead: 600_000,
      cacheWrite: 30_000,
      output: 2528,
      calls: 4,
      apiEquivalentUsd: 0.192226,
      unpricedCalls: 1,
    }
    const status = data(await agent(["status"]))
    expect((status["intents"] as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: intentId,
      spend: summed,
    })
    expect(data(await agent(["intent", "show"]))["spend"]).toEqual(summed)
  })

  test("an Intent with nothing measured shows no spend", async () => {
    data(await agent(["intent", "create", "--objective=Harden setup"]))
    data(await close(await running("c1")))

    const status = data(await agent(["status"]))

    expect((status["intents"] as Array<Record<string, unknown>>)[0]).not.toHaveProperty("spend")
    expect(data(await agent(["intent", "show"]))).not.toHaveProperty("spend")
  })
})

describe("claudeAgentTranscript", () => {
  test("an id that is not a plain file name finds nothing", async () => {
    await writeTranscript("a1", TRANSCRIPT)
    const env = { HOME: home, CLAUDE_CODE_SESSION_ID: SESSION }

    expect(await Effect.runPromise(claudeAgentTranscript(env, "a1"))).toContain("agent-a1.jsonl")
    for (const id of ["../a1", "a1/../a1", "workflow:run/a1", "", "a 1"])
      expect(await Effect.runPromise(claudeAgentTranscript(env, id))).toBeUndefined()
  })
})
