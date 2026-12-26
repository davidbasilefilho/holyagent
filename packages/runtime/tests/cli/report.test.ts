import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"

import {
  dispatchedCalls,
  dispatchPrompt,
  piJournalReports,
  piRecordReports,
} from "@holyagent/core/api/report.ts"
import { PI_WORDS } from "@holyagent/core/domain/host.ts"
import { Effect } from "effect"

import { assignment } from "../fixtures.ts"

const lines = (...entries: ReadonlyArray<unknown>) =>
  entries.map((e) => JSON.stringify(e)).join("\n")

/** The key as the package computes it (`journalKey` in its src/workflow/journal.ts), written out. */
const packageKey = (fields: ReadonlyArray<string | null>): string =>
  createHash("sha256").update(JSON.stringify(fields)).digest("hex").slice(0, 32)

const AGENT = "default-writer"
const BRIEF = "/clone/.git/holyagent/briefs/assignment-a.md"
const first = assignment({ id: "assignment-a" })
/** What a Claude dispatch prints for the route of `first`. */
const LAUNCH = { model: "sonnet", effort: "high" }
const second = assignment({ id: "assignment-b", roleTask: "Reviewer.code" })

describe("dispatchedCalls", () => {
  test("keys the call a pi script makes from the dispatch: prompt, label, agent, model, effort", () => {
    const prompt =
      "Role: Worker.implementation (default-writer). Assignment: assignment-a.\nRead the brief at /clone/.git/holyagent/briefs/assignment-a.md with the read tool and follow it as your full task."
    expect(dispatchPrompt(first, AGENT, BRIEF, PI_WORDS)).toBe(prompt)
    expect(dispatchedCalls(first, BRIEF, LAUNCH)[0]).toEqual({
      id: "assignment-a",
      key: packageKey([prompt, "assignment-a", "sonnet", AGENT, "high", null, null, null]),
    })
  })

  test("keys the same call under the old role name too, for a run of an earlier version", () => {
    const old = "worker-implementation"
    expect(dispatchedCalls(first, BRIEF, LAUNCH)).toContainEqual({
      id: "assignment-a",
      key: packageKey([
        dispatchPrompt(first, old, BRIEF, PI_WORDS),
        "assignment-a",
        "sonnet",
        old,
        "high",
        null,
        null,
        null,
      ]),
    })
  })

  test("hashes the model and effort the dispatch printed, null when it printed none", () => {
    const prompt = dispatchPrompt(first, AGENT, BRIEF, PI_WORDS)
    const keyFor = (model: string | null, effort: string | null) =>
      packageKey([prompt, "assignment-a", model, AGENT, effort, null, null, null])
    const keyOf = (launch: { readonly model?: string; readonly effort?: string }) =>
      dispatchedCalls(first, BRIEF, launch)[0]?.key
    expect(keyOf({ model: "kimi-coding/kimi-for-coding", effort: "max" })).toBe(
      keyFor("kimi-coding/kimi-for-coding", "max"),
    )
    expect(keyOf({})).toBe(keyFor(null, null))
  })

  test("keys a launch on a heavier agent or at a higher effort than the printed one", () => {
    const calls = dispatchedCalls(first, BRIEF, LAUNCH)
    const keyFor = (agentType: string, effort: string, promptAgent = AGENT) =>
      packageKey([
        dispatchPrompt(first, promptAgent, BRIEF, PI_WORDS),
        "assignment-a",
        "sonnet",
        agentType,
        effort,
        null,
        null,
        null,
      ])
    for (const key of [
      keyFor("heavy-writer", "high"),
      keyFor("heavy-writer", "xhigh"),
      keyFor("heavy-writer", "xhigh", "heavy-writer"),
      keyFor(AGENT, "xhigh"),
    ])
      expect(calls).toContainEqual({ id: "assignment-a", key })
    // An agent of another kind did not run this Assignment.
    expect(calls).not.toContainEqual({ id: "assignment-a", key: keyFor("heavy-reader", "xhigh") })
  })

  test("differs per Assignment and per launch", () => {
    const keys = [first, second].flatMap((item) =>
      dispatchedCalls(item, BRIEF, LAUNCH).map(({ key }) => key),
    )
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe("piJournalReports", () => {
  const calls = [
    ...dispatchedCalls(first, BRIEF, LAUNCH).slice(0, 1),
    ...dispatchedCalls(second, "/clone/.git/holyagent/briefs/assignment-b.md", LAUNCH).slice(0, 1),
  ]
  const source = "/tmp/wf_0123456789ab.workflow.jsonl"
  const run = (journal: string) => Effect.runPromise(piJournalReports(journal, source, calls))

  test("returns each matched report by Assignment id and lists the rest as the Claude path does", async () => {
    const result = await run(
      lines(
        { index: 0, key: calls[0]?.key, ok: true, text: "result: done\nevidence:\nworks: ran it" },
        { index: 1, key: calls[1]?.key, ok: false },
        { index: 2, key: "0".repeat(32), ok: true, text: "stray" },
        { index: 3, key: "1".repeat(32), ok: true, text: "" },
      ),
    )
    expect(result.reports).toEqual([
      { id: "assignment-a", report: "result: done\nevidence:\nworks: ran it" },
    ])
    expect(result.notAssignmentIds).toEqual([
      { label: "assignment-b", agentId: "wf_0123456789ab#1 failed" },
      { label: "", agentId: "wf_0123456789ab#2 unmatched" },
      { label: "", agentId: "wf_0123456789ab#3 empty" },
    ])
  })

  test("counts an ok entry with empty text as no report", async () => {
    const result = await run(lines({ index: 0, key: calls[0]?.key, ok: true, text: "\n " }))
    expect(result.reports).toEqual([])
    expect(result.notAssignmentIds).toEqual([
      { label: "assignment-a", agentId: "wf_0123456789ab#0 empty" },
    ])
  })

  test("refuses a journal with a bad line as a usage error and reports nothing", async () => {
    await expect(
      run(`${lines({ index: 0, key: calls[0]?.key, ok: true, text: "x" })}\n{`),
    ).rejects.toThrow(/line 2 is not a workflow journal entry/)
  })
})

describe("piRecordReports", () => {
  const record = (id: string, over: object = {}) => ({
    type: "custom",
    customType: "subagents:record",
    id: `e-${id}`,
    parentId: null,
    timestamp: "2026-11-08T10:00:00.000Z",
    data: {
      id,
      type: "default-writer",
      description: "assignment-a",
      status: "completed",
      result: `report of ${id}`,
      startedAt: 1,
      ...over,
    },
  })
  const run = (session: string) =>
    Effect.runPromise(
      piRecordReports(session, "session.jsonl", [
        { id: "assignment-a", agentId: "pi:agent-1" },
        { id: "assignment-b", agentId: "pi:agent-2" },
        { id: "assignment-c", agentId: "pi:agent-3" },
      ]),
    )

  test("reads the report of each pi:<agent-id> and lists the agents without one", async () => {
    const result = await run(
      lines(
        { type: "session", version: 3 },
        record("agent-1"),
        record("agent-2", { status: "error", result: undefined, error: "boom" }),
      ),
    )
    expect(result.reports).toEqual([{ id: "assignment-a", report: "report of agent-1" }])
    expect(result.notAssignmentIds).toEqual([
      { label: "assignment-b", agentId: "pi:agent-2 error" },
      { label: "assignment-c", agentId: "pi:agent-3 missing" },
    ])
  })

  test("lists a pi-workflow: agent as not readable from a session file", async () => {
    const result = await Effect.runPromise(
      piRecordReports(lines(record("agent-1")), "session.jsonl", [
        { id: "assignment-a", agentId: "pi:agent-1" },
        { id: "assignment-b", agentId: "pi-workflow:run-1/assignment-b" },
      ]),
    )
    expect(result.reports).toEqual([{ id: "assignment-a", report: "report of agent-1" }])
    expect(result.notAssignmentIds).toEqual([
      { label: "assignment-b", agentId: "pi-workflow:run-1/assignment-b not in a session file" },
    ])
  })

  test("refuses a record that does not decode", async () => {
    await expect(run(lines(record("agent-1", { status: "done" })))).rejects.toThrow(
      /line 1 is not a subagents:record entry/,
    )
  })
})
