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

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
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
  "Every undo path is traced: read packages/runtime/src/setup/undo.ts and its callers",
  "checks-run: bun test packages/runtime/tests/undo.test.ts -> exit 0, 12 passed",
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

  test("is nothing once a new message reaches the agent after its last response", () => {
    const followUp = JSON.stringify({
      type: "user",
      uuid: "u-follow-up",
      message: { role: "user", content: "One more thing: rerun the gates." },
    })

    expect(finalClaudeReport([line("m1", text(REPORT)), followUp].join("\n"))).toBeUndefined()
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

  test("is nothing for a transcript with no response or lines that are no JSON", () => {
    expect(finalClaudeReport("")).toBeUndefined()
    expect(finalClaudeReport(`${result()}\nnot json, but "assistant"`)).toBeUndefined()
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

const writeTranscript = async (id: string, lines: ReadonlyArray<string>) => {
  const directory = join(home, ".claude", "projects", "-work-project", SESSION, "subagents")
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

  test("takes the text of the agent's last message when it returns no handback", async () => {
    const id = await running("r2")
    await writeTranscript("r2", [line("m1", text(REPORT))])

    const closed = data(
      await agent(["assignment", "close", id, "--outcome=success", "--from-agent"]),
    )

    expect(closed).toMatchObject({ id, state: "Succeeded", accepted: false })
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

  test("a stopped agent closes without a report when it left none", async () => {
    const id = await running("r5")

    const closed = data(
      await agent(["assignment", "close", id, "--outcome=stopped", "--from-agent"]),
    )

    expect(closed).toMatchObject({ id, state: "Cancelled" })
  })

  test("is refused beside a report file or a JSON report, which also name the report", async () => {
    const id = await running("r6")
    const file = join(home, "report.md")
    await Bun.write(file, REPORT)

    const both = await agent([
      "assignment",
      "close",
      id,
      "--outcome=success",
      "--from-agent",
      "--report-file",
      file,
    ])

    expect(both.code).toBe(2)
    expect(both.stdout).toContain("--from-agent")
  })

  test("reads Claude Code transcripts only", async () => {
    const id = await running("r7")
    await writeTranscript("r7", [line("m1", text(REPORT))])

    const refused = await agent(["assignment", "close", id, "--outcome=success", "--from-agent"], {
      HOLYAGENT_HOST: "codex",
    })

    expect(refused.code).not.toBe(0)
    expect(refused.stdout).toContain("only a Claude Code agent's transcript")
  })
})
