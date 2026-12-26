import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Assignment } from "@holyagent/core/domain/assignment.ts"
import {
  addAssignmentCouncilStep,
  addIntentCouncilStep,
  CouncilStep,
} from "@holyagent/core/domain/council.ts"
import { Intent } from "@holyagent/core/domain/intent.ts"
import { readState } from "@holyagent/core/state/store.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { run } from "../src/cli/program.ts"
import { assignment, intent, NOW, ok, project, refused } from "./fixtures.ts"

const step = (over: Record<string, unknown> = {}) => ({
  member: "codex",
  role: "review",
  launch: {
    host: "codex",
    provider: "openai",
    model: "gpt-6.3-astra",
    effort: "xhigh",
    profile: "normal",
  },
  startedAt: NOW,
  finishedAt: "2026-01-02T12:05:00.000Z",
  outcome: "accepted",
  result: "No blocking findings.",
  ...over,
})

describe("a council step", () => {
  const decodeStep = (input: unknown) =>
    Schema.decodeUnknownSync(CouncilStep, { onExcessProperty: "error" })(input)

  test("records the member, role, launch, times, outcome and result", () => {
    expect(decodeStep(step())).toEqual(step() as never)
    // A step that is still running has no end yet.
    const { finishedAt: _, ...running } = step({ outcome: "stopped" })
    expect(decodeStep(running)).not.toHaveProperty("finishedAt")
    // An instant step ends when it starts.
    expect(decodeStep(step({ finishedAt: NOW }))).toHaveProperty("finishedAt", NOW)
  })

  test.each([
    ["a member that is no integration", { member: "gemini" }],
    ["a role that does not exist", { role: "merge" }],
    ["an outcome that does not exist", { outcome: "approved" }],
    ["a launch from another harness than the member's", { member: "pi" }],
    ["an empty result", { result: "" }],
    ["a field it does not have", { cost: 1 }],
    ["a start that is no time", { startedAt: "yesterday" }],
    ["an empty provider", { launch: { ...step().launch, provider: "" } }],
    ["an empty model", { launch: { ...step().launch, model: " " } }],
    ["an empty effort", { launch: { ...step().launch, effort: "" } }],
    ["an end before the start", { finishedAt: "2026-01-02T11:59:59.000Z" }],
  ])("refuses %s", (_, over) => {
    expect(() => decodeStep(step(over))).toThrow()
  })
})

describe("the council list of an Assignment", () => {
  test("grows by one step at a time, in order, and nothing else of the record changes", () => {
    const before = assignment()
    const first = ok(addAssignmentCouncilStep(project([before]), "assignment-a", step())).assignment
    expect(first).toEqual({ ...before, council: [step()] } as never)
    const second = ok(
      addAssignmentCouncilStep(project([first]), "assignment-a", step({ role: "delegate" })),
    )
    expect(second.assignment.council?.map(({ role }) => role)).toEqual(["review", "delegate"])
    expect(second.assignments).toEqual([second.assignment])
  })

  test("takes a step in any state, since a member may work around it at any point", () => {
    for (const state of ["Ready", "Running", "Succeeded"] as const)
      expect(
        ok(addAssignmentCouncilStep(project([assignment({ state })]), "assignment-a", step()))
          .assignment.council,
      ).toHaveLength(1)
  })

  test("refuses a step that is not valid or an Assignment that is not there, and changes nothing", () => {
    const base = project([assignment()])
    expect(
      refused(addAssignmentCouncilStep(base, "assignment-a", step({ role: "merge" })))._tag,
    ).toBe("InvalidDraft")
    expect(refused(addAssignmentCouncilStep(base, "assignment-z", step()))._tag).toBe(
      "UnknownRecord",
    )
  })

  test("a record written before the council existed still decodes, with no list", () => {
    const old = JSON.parse(JSON.stringify(assignment())) as Record<string, unknown>
    expect(old).not.toHaveProperty("council")
    const decoded = Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })(old)
    expect(decoded.council).toBeUndefined()
    const withCouncil = { ...old, council: [step()] }
    expect(
      Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })(withCouncil).council,
    ).toHaveLength(1)
  })
})

describe("the council list of an Intent", () => {
  test("takes opine steps of an open Intent", () => {
    const added = ok(
      addIntentCouncilStep(
        project([], [intent()]),
        "intent-a",
        step({ role: "opine", result: "Prefer the smaller change." }),
      ),
    )
    expect(added.intent.council?.map(({ role, result }) => [role, result])).toEqual([
      ["opine", "Prefer the smaller change."],
    ])
    expect(added.intents).toEqual([added.intent])
  })

  test("refuses a delegate or review step, which belongs to the Assignment it served", () => {
    for (const role of ["delegate", "review"])
      expect(refused(addIntentCouncilStep(project(), "intent-a", step({ role })))).toMatchObject({
        _tag: "InvalidDraft",
        message: expect.stringContaining("assignment council"),
      })
  })

  test("refuses a closed Intent", () => {
    const closed = intent({ state: "Closed", closeReason: "done" })
    expect(
      refused(addIntentCouncilStep(project([], [closed]), "intent-a", step({ role: "opine" })))
        ._tag,
    ).toBe("IntentClosed")
  })

  test("a record written before the council existed still decodes, with no list", () => {
    const old = JSON.parse(JSON.stringify(intent())) as Record<string, unknown>
    expect(old).not.toHaveProperty("council")
    expect(
      Schema.decodeUnknownSync(Intent, { onExcessProperty: "error" })(old).council,
    ).toBeUndefined()
  })
})

describe("the council commands", () => {
  let base: string
  let root: string
  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-council-records-")))
    root = join(base, "project")
    await mkdir(join(root, ".holyagent"), { recursive: true })
    await mkdir(join(base, "home"))
  })
  afterEach(() => rm(base, { recursive: true, force: true }))

  const call = (args: ReadonlyArray<string>, input?: unknown) =>
    Effect.runPromise(
      run(
        args,
        {
          cwd: root,
          env: { HOME: join(base, "home"), HOLYAGENT_HOME: join(base, "home") },
          stdin: Effect.succeed(input === undefined ? "" : JSON.stringify(input)),
        },
        "host",
      ),
    )
  const fields = async (args: ReadonlyArray<string>, input?: unknown) => {
    const result = await call(args, input)
    expect(result.code, result.stderr + result.stdout).toBe(0)
    return decode(result.stdout.split("\nprompt:\n")[0] ?? "") as Record<string, unknown>
  }
  const draft = {
    roleTask: "Reviewer.code",
    objective: "Review fixture",
    criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
  }

  test("assignment council and intent council add the step to the saved record", async () => {
    const created = await fields(["intent", "create"], { objective: "Council fixture" })
    const made = await fields(["assignment", "create"], draft)
    const id = String(made.id)
    const added = await fields(["assignment", "council", id], step())
    expect(added).toMatchObject({
      id,
      council: [{ member: "codex", role: "review", outcome: "accepted" }],
    })
    const opined = await fields(
      ["intent", "council", String(created.id)],
      step({ role: "opine", result: "Go on." }),
    )
    expect(opined).toMatchObject({ council: [{ member: "codex", role: "opine" }] })
    const snapshot = await Effect.runPromise(readState(join(root, ".holyagent")))
    expect(snapshot.project.assignments[0]?.council).toEqual([step()] as never)
    expect(snapshot.project.intents[0]?.council).toHaveLength(1)
    // The shows print the list the commands built, and print none for a record without steps.
    expect(await fields(["assignment", "show", id, "--full"])).toMatchObject({
      council: [{ member: "codex", role: "review", model: "gpt-6.3-astra", outcome: "accepted" }],
    })
    expect(await fields(["intent", "show", String(created.id)])).toMatchObject({
      council: [{ member: "codex", role: "opine", result: "Go on." }],
    })
    const other = await fields(["assignment", "create"], { ...draft, objective: "Another" })
    expect(await fields(["assignment", "show", String(other.id), "--full"])).not.toHaveProperty(
      "council",
    )
  })

  test("the agent CLI takes the step as flags and prints the list it now has", async () => {
    const env = { HOME: join(base, "home"), HOLYAGENT_HOME: join(base, "home") }
    const agent = (args: ReadonlyArray<string>) =>
      Effect.runPromise(run(args, { cwd: root, env, stdin: Effect.succeed("") }, "agent"))
    const created = await agent(["intent", "create", "--objective", "Council fixture"])
    expect(created.code, created.stderr + created.stdout).toBe(0)
    const made = await fields(["assignment", "create"], draft)
    const flags = [
      "--member",
      "codex",
      "--role",
      "review",
      "--provider",
      "openai",
      "--model",
      "gpt-6.3-astra",
      "--effort",
      "xhigh",
      "--started-at",
      NOW,
      "--outcome",
      "rejected",
      "--result",
      "Missed the error path.",
    ]
    const result = await agent(["assignment", "council", String(made.id), ...flags])
    expect(result.code, result.stderr + result.stdout).toBe(0)
    expect(result.stdout).toContain("rejected")
    expect(result.stdout).toContain("Missed the error path.")
    expect(result.stdout).toContain("gpt-6.3-astra")
    const snapshot = await Effect.runPromise(readState(join(root, ".holyagent")))
    expect(snapshot.project.assignments[0]?.council?.[0]).toMatchObject({
      member: "codex",
      launch: { host: "codex", profile: "normal", model: "gpt-6.3-astra" },
    })
    // The Intent takes an opinion the same way, and a flag that is missing or wrong is a usage error.
    const opinion = flags.map((word) => (word === "review" ? "opine" : word))
    expect((await agent(["intent", "council", ...opinion])).code).toBe(0)
    const noModel = await agent(["assignment", "council", String(made.id), ...flags.slice(0, 6)])
    expect(noModel.code).toBe(2)
    expect(noModel.stdout).toContain("Missing --model")
    const asJson = await agent([
      "assignment",
      "council",
      String(made.id),
      "--input",
      JSON.stringify(step()),
    ])
    expect(asJson.code).toBe(2)
  })

  test("the commands refuse a step that does not fit and leave the record as it was", async () => {
    await fields(["intent", "create"], { objective: "Council fixture" })
    const made = await fields(["assignment", "create"], draft)
    const id = String(made.id)
    for (const bad of [step({ member: "pi" }), step({ cost: 1 }), step({ outcome: "ok" })]) {
      const result = await call(["assignment", "council", id], bad)
      expect(result.code).not.toBe(0)
    }
    const intentRefused = await call(["intent", "council"], step({ role: "review" }))
    expect(intentRefused.code).not.toBe(0)
    const snapshot = await Effect.runPromise(readState(join(root, ".holyagent")))
    expect(snapshot.project.assignments[0]?.council).toBeUndefined()
    expect(snapshot.project.intents[0]?.council).toBeUndefined()
  })

  test("an edit cannot write the list, whichever record it is", async () => {
    await fields(["intent", "create"], { objective: "Council fixture" })
    const made = await fields(["assignment", "create"], draft)
    const edited = await call(["assignment", "update", String(made.id)], { council: [step()] })
    expect(edited.code).not.toBe(0)
    expect(edited.stdout + edited.stderr).toContain("council steps are added only through")
    const updated = await call(["intent", "update"], { council: [step({ role: "opine" })] })
    expect(updated.code).not.toBe(0)
    expect(updated.stdout + updated.stderr).toContain("council steps are added only through")
  })
})
