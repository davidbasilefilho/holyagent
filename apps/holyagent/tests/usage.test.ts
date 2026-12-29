import { expect, test } from "bun:test"

import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { both, call, FIRST, handed, inProjects } from "./calls.ts"

// What an agent used and reported, as the command line takes it from the files of the hosts.
// pkg/usage/tests holds what is read in those files against the TypeScript for far more of them.
inProjects(await cliBundle("agent"))

const lines = (...entries: ReadonlyArray<unknown>) =>
  entries.map((entry) => `${JSON.stringify(entry)}\n`).join("")
const answer = (id: string, text: string, input = 1000) => ({
  type: "assistant",
  uuid: id,
  message: {
    id,
    model: "claude-opus-5-6",
    usage: { input_tokens: input, output_tokens: 7, cache_read_input_tokens: 5000 },
    content: [{ type: "text", text }],
  },
})
const REPORT = "All of it works.\n\nevidence:\nworks: ran it\ndiff-file: a.diff"
const transcript = (agent: string, session = "s1") =>
  `../home/.claude/projects/p/${session}/subagents/agent-${agent}.jsonl`

/** Assignments with an agent each, by their names. */
const work = (...names: ReadonlyArray<string>) =>
  names.flatMap((name) => [
    call(
      `assignment create --role-task Reviewer.code --objective '${name}' --criterion blocking:behavior:works --evidence diff-file`,
      { as: name },
    ),
    call(`assignment dispatch --id $${name}`),
    call(`assignment record $${name} --agent ${name}`),
  ])

test("an Assignment closed with the report of its agent", async () => {
  const { told } = await both(
    [
      FIRST,
      ...work("done", "resumed", "gone", "stopped", "later"),
      call("assignment close $done --outcome success --from-agent --accept 'It works'", {
        files: { [transcript("done")]: lines(answer("a", "Reading.", 3), answer("b", REPORT)) },
      }),
      handed("assignment close $resumed --outcome success --from-agent", {
        files: {
          [transcript("resumed", "s0")]: lines(answer("a", REPORT), {
            type: "user",
            message: { content: "One more thing." },
          }),
        },
      }),
      call("assignment close $resumed --outcome interrupted --from-agent"),
      handed("assignment close $gone --outcome success --from-agent"),
      call("assignment close $gone --outcome errored --from-agent"),
      call("assignment close $stopped --outcome stopped --from-agent", {
        files: { [transcript("stopped")]: lines(answer("a", "I stopped half way.")) },
      }),
      handed("assignment close $later --outcome success --from-agent --report-file r.txt", {
        files: { "r.txt": "Done.\n" },
      }),
      call("assignment close $later --outcome success --report-file r.txt"),
      call("assignment accept $later --rationale fine --report-file r.txt", {
        files: { "r.txt": REPORT, [transcript("later")]: lines(answer("a", "x")) },
      }),
      call("assignment list --full --all"),
      call("intent show"),
      call("status"),
    ],
    "local",
  )
  const shown = told.at(-3)?.stdout ?? ""
  expect(shown).toContain("apiEquivalentUsd")
  expect(shown).toContain("ran it")
  expect(shown).toContain("I stopped half way.")
})

test("an Assignment closed with the report of an agent that nobody recorded", async () => {
  const launched = (agent: string, name: string, meta?: object, session = "s1") => ({
    [transcript(agent, session)]: lines(
      {
        type: "user",
        timestamp: "2999-01-01T00:00:00.000Z",
        message: {
          content: `Role: Reviewer.code (holyagent:default-reader). Assignment: $${name}.\nRead it.`,
        },
      },
      answer("a", REPORT),
    ),
    ...(meta && { [transcript(agent, session).replace(".jsonl", ".meta.json")]: lines(meta) }),
  })
  const waiting = (name: string) => work(name).slice(0, 2)
  const reader = { agentType: "holyagent:default-reader", model: "claude-opus-5-6" }
  const { told } = await both(
    [
      FIRST,
      ...["found", "raised", "bare", "wrong", "none"].flatMap(waiting),
      call("assignment close $found --outcome success --from-agent --accept 'It works'", {
        files: launched("f", "found", { ...reader, effort: "high" }),
      }),
      call("assignment close $raised --outcome success --from-agent", {
        files: launched("r", "raised", { agentType: "holyagent:heavy-reader" }, "s0"),
      }),
      call("assignment close $bare --outcome stopped --from-agent", {
        files: launched("b", "bare"),
      }),
      handed("assignment close $wrong --outcome success --from-agent", {
        files: launched("w", "wrong", { agentType: "holyagent:default-writer" }),
      }),
      handed("assignment close $wrong --outcome errored --from-agent"),
      call("assignment close $none --outcome interrupted --from-agent"),
      call("assignment list --full --all"),
    ],
    "local",
  )
  const shown = told.at(-1)?.stdout ?? ""
  for (const agent of ["f", "r", "b"]) expect(shown).toContain(`agent: ${agent}`)
  expect(shown).not.toContain("agent: w")
  expect(shown).toContain("apiEquivalentUsd")
})

test("an Assignment closed with the report that its thread saved", () =>
  both(
    [
      FIRST,
      call(
        "assignment create --role-task Reviewer.code --objective x --criterion blocking:behavior:works",
        { as: "one" },
      ),
      call("assignment dispatch --id $one"),
      handed("assignment record $one --agent thread:delegated-task:7"),
      handed("assignment close $one --outcome success --from-agent"),
      handed("assignment close $one --outcome success --from-agent", {
        files: { ".git/holyagent/reports/$one.md": " \n" },
      }),
      call("assignment close $one --outcome success --from-agent --accept fine", {
        files: { ".git/holyagent/reports/$one.md": "Fine.\n\nevidence:\nworks: seen\n" },
      }),
      call("assignment show $one --full"),
    ],
    "local",
  ))

const started = (key: string, label: unknown) => ({
  type: "started",
  key,
  agentId: `agent-${key}`,
  label,
})
const result = (key: string, value: unknown) => ({
  type: "result",
  key,
  agentId: `agent-${key}`,
  result: value,
})

test("the reports in the journal of a workflow", async () => {
  const good = lines(
    started("1", "$one"),
    { type: "progress", key: 5 },
    started("2", "review"),
    result("2", "Not of an Assignment."),
    result("1", "First."),
    started("3", "$two"),
    result("4", "Of nobody."),
    result("1", ` All of\u00a0it\n\n${REPORT}`),
    result("3", null),
    result("3", " \n"),
    started("5", "$two"),
    result("5", "Second."),
  )
  await both(
    [
      FIRST,
      ...work("one", "two"),
      call("assignment reports journal.jsonl", { files: { "journal.jsonl": `${good}\r\n\n` } }),
      call("assignment reports ../journal.jsonl", { cwd: "src" }),
      call("assignment reports empty.jsonl", { files: { "empty.jsonl": "" } }),
      handed("assignment reports nowhere.jsonl"),
      handed("assignment reports src"),
      handed("assignment reports https://example.com/journal.jsonl"),
      handed("assignment reports"),
      ...[
        lines(result("1", { status: "done" })),
        lines(started("1", 5)),
        lines(started("1", undefined)),
        lines({ type: "result", key: "1", agentId: "a" }),
        lines([]),
        `${good}{"type":"result","key":"1","agen`,
      ].map((journal) =>
        handed("assignment reports journal.jsonl", { files: { "journal.jsonl": journal } }),
      ),
      call("assignment close $one --outcome success --report-file .git/holyagent/reports/$one.md"),
    ],
    "local",
  )
})

test("the tokens of all sessions", async () => {
  const session = (name: string) => `../home/.claude/projects/p/${name}.jsonl`
  const { told } = await both([
    call("telemetry usage"),
    call("telemetry usage", {
      files: {
        [session("a")]: `${lines(answer("a", "x"), answer("b", "y"))}cut`,
        "../home/.pi/agent/sessions/a.jsonl": lines({
          type: "message",
          id: "1",
          timestamp: "2026-12-20T10:00:00.000Z",
          message: { role: "assistant", provider: "zai", model: "glm-5.3", usage: { input: 5 } },
        }),
      },
    }),
    call("telemetry usage --json"),
    handed("telemetry usage --all"),
    handed("telemetry usage more"),
    handed("telemetry usage --help"),
    handed("telemetry status"),
    handed("telemetry usage", { files: { [session("c")]: lines(answer("c", "z", 1.5)) } }),
  ])
  expect(told[1]?.stdout).toContain("turns in 2 session files")
})
