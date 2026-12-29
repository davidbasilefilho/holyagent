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

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { finalClaudeReport } from "../../core/src/usage/claude-agent.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

setDefaultTimeout(30_000)
afterAll(() => setDefaultTimeout(30_000))

/** One assistant line of a transcript: a block of a response. */
const line = (id: string, ...content: Array<Record<string, unknown>>) =>
  JSON.stringify({
    type: "assistant",
    uuid: `uuid-${id}-${Math.random()}`,
    message: { id, model: "claude-sonnet-5-5", role: "assistant", content },
  })
const text = (value: string) => ({ type: "text", text: value })
const tool = (name: string, input: Record<string, unknown> = {}) => ({
  type: "tool_use",
  id: `toolu_${name}`,
  name,
  input,
})
/** A tool result line, which mentions the word assistant without being one. */
const result = () =>
  JSON.stringify({
    type: "user",
    uuid: "u-result",
    message: {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "toolu_Bash", content: "assistant said ok" }],
    },
  })

const REPORT = [
  "result: traced every undo path",
  "evidence:",
  "Every undo path is traced: read pkg/runtime/src/setup/undo.ts and its callers",
  "checks-run: bun test pkg/runtime/tests/undo.test.ts -> exit 0, 12 passed",
].join("\n")

describe("finalClaudeReport", () => {
  test("is the text of the last response, with narration before it left out", () => {
    const transcript = [
      line("m1", text("Reading the code first."), tool("Read")),
      result(),
      line("m2", { type: "thinking", thinking: "" }),
      line("m2", text("result: done")),
      line("m2", text("evidence:\nthe criterion: shown")),
    ].join("\n")

    expect(finalClaudeReport(transcript)).toBe("result: done\n\nevidence:\nthe criterion: shown")
  })

  test("is the message of the SubagentHandback call that ends the agent", () => {
    const transcript = [
      line("m1", text("Working."), tool("Bash")),
      result(),
      line("m2", tool("SubagentHandback", { message: REPORT })),
      result(),
    ].join("\n")

    expect(finalClaudeReport(transcript)).toBe(REPORT)
  })

  test("is nothing while the last response still calls another tool", () => {
    const transcript = [
      line("m1", text("result: done")),
      line("m2", text("Running the gates."), tool("Bash")),
    ].join("\n")

    expect(finalClaudeReport(transcript)).toBeUndefined()
  })

  test("is nothing when the transcript ends on an API error", () => {
    const failure = JSON.stringify({
      type: "assistant",
      uuid: "u-error",
      isApiErrorMessage: true,
      message: { id: "m2", role: "assistant", content: [text("API Error: 500")] },
    })

    expect(finalClaudeReport([line("m1", text(REPORT)), failure].join("\n"))).toBeUndefined()
  })
})

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-agent-report-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-agent-report-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const SESSION = "11111111-2222-3333-4444-555555555555"

const agent = (argv: ReadonlyArray<string>, env: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: folder,
        env: { HOME: home, CLAUDE_CODE_SESSION_ID: SESSION, ...env },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )

type Result = Awaited<ReturnType<typeof agent>>
const data = (output: Result): Record<string, unknown> => {
  expect(output.stderr).toBe("")
  expect(output.code).toBe(0)
  return decode(output.stdout) as Record<string, unknown>
}

const writeTranscript = async (id: string, lines: ReadonlyArray<string>, session = SESSION) => {
  const directory = join(home, ".claude", "projects", "-work-project", session, "subagents")
  await mkdir(directory, { recursive: true })
  await Bun.write(join(directory, `agent-${id}.jsonl`), lines.join("\n"))
}

/** Plans, dispatches and records a review Assignment run by the agent `agentId`. */
const running = async (agentId: string | undefined) => {
  data(await agent(["intent", "create", "--objective=Harden setup"]))
  const id = String(
    data(
      await agent([
        "assignment",
        "create",
        "--role-task=Reviewer.security",
        "--objective=Check the undo paths",
        "--criterion=blocking:behavior:Every undo path is traced",
        "--evidence=checks-run",
      ]),
    )["id"],
  )
  data(await agent(["assignment", "dispatch", `--id=${id}`]))
  if (agentId !== undefined) data(await agent(["assignment", "record", id, `--agent=${agentId}`]))
  return id
}

const shown = async (id: string) => data(await agent(["assignment", "show", id, "--full"]))

describe("assignment close --from-agent", () => {
  test("accepts the report the agent returned, without the root copying it", async () => {
    const id = await running("r1")
    await writeTranscript("r1", [
      line("m1", text("Reading."), tool("Read")),
      result(),
      line("m2", tool("SubagentHandback", { message: REPORT })),
    ])

    const closed = data(
      await agent([
        "assignment",
        "close",
        id,
        "--outcome=success",
        "--from-agent",
        "--accept=evidence read",
      ]),
    )

    expect(closed).toMatchObject({ id, state: "Succeeded", accepted: true })
    expect(String((await shown(id))["result"])).toBe(REPORT)
  })

  test("refuses an agent's report that lacks the evidence, and records nothing", async () => {
    const id = await running("r3")
    await writeTranscript("r3", [line("m1", text("result: done, no evidence block"))])

    const refused = await agent([
      "assignment",
      "close",
      id,
      "--outcome=success",
      "--from-agent",
      "--accept=looks fine",
    ])

    expect(refused.code).not.toBe(0)
    expect(refused.stdout).toContain("InsufficientAcceptance")
    expect(await shown(id)).toMatchObject({ state: "Running" })
  })

  /** An agent that Claude Code launched with the prompt of `id`, which nobody recorded. */
  const launched = async (
    agentId: string,
    id: string,
    { session = SESSION, type = "holyagent:heavy-reader", at = 1000 } = {},
  ) => {
    const prompt = `Role: Reviewer.security (${type}). Assignment: ${id}.\nRead the brief.`
    const first = JSON.stringify({
      type: "user",
      timestamp: new Date(Date.now() + at).toISOString(),
      message: { role: "user", content: prompt },
    })
    await writeTranscript(agentId, [first, line("m1", text(REPORT))], session)
    const folder = join(home, ".claude/projects/-work-project", session, "subagents")
    await Bun.write(
      join(folder, `agent-${agentId}.meta.json`),
      JSON.stringify({ agentType: type, model: "claude-opus-5-6", effort: "high" }),
    )
  }
  const close = (id: string, outcome = "success") =>
    agent(["assignment", "close", id, `--outcome=${outcome}`, "--from-agent"])

  test("finds and records the agent of a launch nobody recorded, the last one since the dispatch", async () => {
    const id = await running(undefined)
    await launched("before", id, { at: -60_000 })
    await launched("first", id)
    await launched("last", id, { at: 2000 })
    await launched("other", "assignment-0mg8k2x1a-0001", { at: 3000 })

    expect(data(await close(id))).toMatchObject({ state: "Succeeded" })
    expect(await shown(id)).toMatchObject({
      agent: "last",
      launch: { model: "opus", effort: "high", tier: "heavy" },
      result: REPORT,
    })
  })

  test("finds it in another session, and leaves out one of another kind", async () => {
    const id = await running(undefined)
    await launched("wrong", id, { type: "holyagent:default-writer" })
    const refused = await close(id)
    expect(refused.code).not.toBe(0)
    expect(refused.stdout).toContain("not an agent that can run Reviewer.security")
    expect(data(await close(id, "errored"))).toMatchObject({ state: "Failed" })
    expect(await shown(id)).not.toHaveProperty("agent")

    const second = await running(undefined)
    await launched("elsewhere", second, { session: "an-earlier-session" })
    expect(data(await close(second))).toMatchObject({ state: "Succeeded" })
    expect(await shown(second)).toMatchObject({ agent: "elsewhere" })
  })

  test("says why when there is nothing to read, and records nothing", async () => {
    const unrecorded = await running(undefined)
    const noAgent = await agent([
      "assignment",
      "close",
      unrecorded,
      "--outcome=success",
      "--from-agent",
    ])
    expect(noAgent.code).not.toBe(0)
    expect(noAgent.stdout).toContain("no agent is recorded")

    const folderWithAgent = await running("r4")
    const noTranscript = await agent([
      "assignment",
      "close",
      folderWithAgent,
      "--outcome=success",
      "--from-agent",
    ])
    expect(noTranscript.code).not.toBe(0)
    expect(noTranscript.stdout).toContain("no readable transcript")

    await writeTranscript("r4", [line("m1", text("Working."), tool("Bash"))])
    const unfinished = await agent([
      "assignment",
      "close",
      folderWithAgent,
      "--outcome=success",
      "--from-agent",
    ])
    expect(unfinished.code).not.toBe(0)
    expect(unfinished.stdout).toContain("no final report yet")
    expect(await shown(folderWithAgent)).toMatchObject({ state: "Running" })
  })
})
