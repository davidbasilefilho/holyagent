import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { accept } from "@holyagent/core/domain/acceptance.ts"
import { type AssignmentDraft, createAssignment } from "@holyagent/core/domain/assignment.ts"
import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import { Goal } from "@holyagent/core/domain/goal.ts"
import {
  createIntent,
  recordBaseline,
  reopenIntent,
  updateIntent,
} from "@holyagent/core/domain/intent.ts"
import { dispatch } from "@holyagent/core/domain/lifecycle.ts"
import { stateDirectory } from "@holyagent/core/state/layout.ts"
import { WorkTree } from "@holyagent/core/state/local.ts"
import { readState, updateState } from "@holyagent/core/state/store.ts"
import { Effect, Schema } from "effect"

import { after, NOW, ok, project, refused, succeeded } from "./fixtures.ts"

/** An Intent with two user criteria (c1 a metric, c2 a check) and one addition (c3). */
const goalIntent = () =>
  ok(
    createIntent(project([], []), {
      id: "intent-a",
      objective: "Make search faster",
      criteria: [
        { text: "p95 latency of /search drops", kind: "metric", target: "p95 -10%" },
        { text: "no new test failures" },
      ],
      additions: [{ text: "bundle size stays flat", why: "guardrail", kind: "metric" }],
      assumptions: ["the benchmark box is quiet"],
      now: NOW,
    }),
  ).intent

const withGoal = () => project([], [goalIntent()])
const update = (over: Record<string, unknown>, base = withGoal()) =>
  updateIntent(base, "intent-a", { material: false, ...over } as never)
const baselineOf = (base = withGoal()) =>
  ok(
    recordBaseline(
      base,
      "intent-a",
      { summary: "p95 is 480ms", evidence: "bench/before.txt", sha: "abc1234" },
      after(1),
    ),
  ).intent
const baselined = () => project([], [baselineOf()])

describe("createIntent with a goal", () => {
  test("numbers the criteria in order, the user's first, and defaults the kind to check", () => {
    expect(goalIntent().goal).toEqual({
      criteria: [
        {
          id: "c1",
          text: "p95 latency of /search drops",
          source: "user",
          kind: "metric",
          target: "p95 -10%",
        },
        { id: "c2", text: "no new test failures", source: "user", kind: "check" },
        {
          id: "c3",
          text: "bundle size stays flat",
          source: "addition",
          why: "guardrail",
          kind: "metric",
        },
      ],
      issued: 3,
      assumptions: ["the benchmark box is quiet"],
    })
  })
})

describe("updateIntent with a goal", () => {
  test("editing a user criterion without material is refused as locked, and changes nothing", () => {
    const base = withGoal()
    const error = refused(update({ editCriteria: [{ id: "c1", text: "p95 drops 20%" }] }, base))
    expect(error).toMatchObject({ _tag: "CriterionLocked", id: "c1", action: "edit" })
    expect(base.intents[0]).toEqual(goalIntent())
  })

  test("an edit that changes nothing is refused, even with material, and keeps the baseline", () => {
    const base = baselined()
    for (const edit of [
      {},
      { text: "p95 latency of /search drops" },
      { kind: "metric", target: "p95 -10%" },
      { text: "p95 latency of /search drops", kind: "metric" },
    ]) {
      const error = refused(update({ material: true, editCriteria: [{ id: "c1", ...edit }] }, base))
      expect(error).toMatchObject({ _tag: "InvalidDraft" })
      expect(error).toMatchObject({ message: expect.stringContaining("changes nothing") })
    }
    expect(
      ok(update({ material: true, editCriteria: [{ id: "c1", kind: "check" }] }, base)).intent.goal
        ?.criteria[0],
    ).toMatchObject({ kind: "check", target: "p95 -10%", text: "p95 latency of /search drops" })
  })

  test("any other criteria change without material is refused, not silently bumped", () => {
    for (const change of [
      { criteria: [{ text: "docs updated" }] },
      { additions: [{ text: "docs updated", why: "checkable" }] },
      { editCriteria: [{ id: "c3", text: "bundle shrinks" }] },
      { removeCriteria: ["c3"] },
    ])
      expect(refused(update(change))._tag).toBe("CriteriaChangeNotMaterial")
  })

  test("a material edit keeps the id and source, bumps the revision and clears the baseline", () => {
    const base = baselined()
    expect(base.intents[0]?.goal?.baseline).toBeDefined()
    const { intent } = ok(
      update(
        {
          material: true,
          editCriteria: [{ id: "c1", text: "p95 drops 20%", target: "p95 -20%" }],
        },
        base,
      ),
    )
    expect(intent.revision).toBe(2)
    expect(intent.goal?.baseline).toBeUndefined()
    expect(intent.goal?.criteria[0]).toEqual({
      id: "c1",
      text: "p95 drops 20%",
      source: "user",
      kind: "metric",
      target: "p95 -20%",
    })
  })

  test("a material removal and addition never reuse an id", () => {
    const removed = ok(update({ material: true, removeCriteria: ["c3"] })).intent
    expect(removed.goal?.criteria.map(({ id }) => id)).toEqual(["c1", "c2"])
    const added = ok(
      updateIntent(project([], [removed]), "intent-a", {
        material: true,
        additions: [{ text: "docs updated", why: "checkable" }],
        criteria: [{ text: "fewer allocations", kind: "observation" }],
      }),
    ).intent
    expect(added.goal?.criteria.map(({ id, source }) => `${id}:${source}`)).toEqual([
      "c1:user",
      "c2:user",
      "c4:user",
      "c5:addition",
    ])
    expect(added.goal?.issued).toBe(5)
  })

  test("an Intent without a goal updates as before, and gains one from assumptions or criteria", () => {
    const plain = project()
    const same = ok(updateIntent(plain, "intent-a", { objective: "Ship it now", material: false }))
    expect(same.intent).not.toHaveProperty("goal")
    const assumed = ok(updateIntent(plain, "intent-a", { assumptions: ["x"], material: false }))
    expect(assumed.intent.goal).toEqual({ criteria: [], issued: 0, assumptions: ["x"] })
    expect(
      refused(updateIntent(plain, "intent-a", { criteria: [{ text: "x" }], material: false }))._tag,
    ).toBe("CriteriaChangeNotMaterial")
    const grown = ok(updateIntent(plain, "intent-a", { criteria: [{ text: "x" }], material: true }))
    expect(grown.intent).toMatchObject({ revision: 2, goal: { criteria: [{ id: "c1" }] } })
  })
})

describe("recordBaseline", () => {
  test("records the summary, evidence and sha at the live revision", () => {
    expect(baselineOf().goal?.baseline).toEqual({
      summary: "p95 is 480ms",
      evidence: "bench/before.txt",
      sha: "abc1234",
      revision: 1,
      at: after(1),
    })
  })

  test("after a material change that leaves the criteria alone a baseline can be recorded at the new revision", () => {
    const bumped = ok(updateIntent(baselined(), "intent-a", { material: true })).intent
    const again = ok(
      recordBaseline(
        project([], [bumped]),
        "intent-a",
        { summary: "new", evidence: "b2" },
        after(3),
      ),
    ).intent
    expect(again.goal?.baseline).toMatchObject({ summary: "new", revision: 2 })
  })

  test("reopening keeps the goal, and a new revision allows a new baseline", () => {
    const closed = { ...baselineOf(), state: "Closed" as const, closeReason: "done" }
    const reopened = ok(reopenIntent(project([], [closed]), "intent-a")).intent
    expect(reopened).toMatchObject({ revision: 2, goal: { baseline: { revision: 1 } } })
    expect(
      ok(recordBaseline(project([], [reopened]), "intent-a", { summary: "s", evidence: "e" }, NOW))
        .intent.goal?.baseline?.revision,
    ).toBe(2)
  })
})

describe("stored goals", () => {
  test("a stored goal that breaks its own rules is refused", () => {
    const criterion = { id: "c1", text: "t", kind: "check" }
    const goal = (criteria: ReadonlyArray<unknown>, issued = 2) => ({
      criteria,
      issued,
      assumptions: [],
    })
    const decode = Schema.decodeUnknownExit(Goal)
    expect(decode(goal([{ ...criterion, source: "user" }]))._tag).toBe("Success")
    expect(decode(goal([{ ...criterion, source: "addition" }]))._tag).toBe("Failure")
    expect(decode(goal([{ ...criterion, source: "user", why: "guardrail" }]))._tag).toBe("Failure")
    expect(
      decode(
        goal([
          { ...criterion, source: "user" },
          { ...criterion, source: "user" },
        ]),
      )._tag,
    ).toBe("Failure")
    expect(decode(goal([{ ...criterion, id: "c3", source: "user" }]))._tag).toBe("Failure")
  })

  test("a target saved under its old name is read and written as the target", () => {
    const criterion = { id: "c1", text: "t", kind: "metric", source: "user" }
    const old = [{ ...criterion, threshold: "30 s", stretch: "15 s" }]
    const goal = Schema.decodeUnknownSync(Goal)({ criteria: old, issued: 1, assumptions: [] })

    expect(Schema.encodeSync(Goal)(goal).criteria).toEqual([
      { ...criterion, target: "30 s", stretch: "15 s" },
    ] as never)
  })
})

describe("an Assignment that serves goal criteria", () => {
  const draft = (over: Partial<AssignmentDraft> = {}): AssignmentDraft => ({
    intentId: "intent-a",
    intentRevision: 1,
    roleTask: "Worker.implementation",
    objective: "Build it",
    scope: [],
    constraints: [],
    criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
    evidence: ["tests"],
    ownershipPaths: ["src/a.ts"],
    dependencies: [],
    independentFrom: [],
    ...over,
  })
  const create = (over: Partial<AssignmentDraft>, base = withGoal()) =>
    createAssignment(base, draft(over), { id: "assignment-new", now: NOW })

  test("an unknown criterion id is refused at creation, naming it", () => {
    expect(refused(create({ serves: ["c1", "c7"] }))).toMatchObject({
      _tag: "UnknownCriterion",
      ids: ["c7"],
    })
  })

  test("a change to the criteria makes it stale like any other material change", () => {
    const planned = ok(create({ serves: ["c1"] })).assignment
    const changed = ok(
      update({ material: true, editCriteria: [{ id: "c2", text: "no failures" }] }),
    ).intent
    const base = project([planned], [changed])
    expect(refused(dispatch(base, "assignment-new", NOW, DEFAULT_CONFIG))).toMatchObject({
      _tag: "StaleRevision",
      given: 1,
      live: 2,
    })
  })
})

describe("accepting an Assignment that serves goal criteria", () => {
  const support = {
    rationale: "checked",
    criteria: [{ criterion: "works", support: "ran it" }],
    evidence: [{ label: "tests", support: "bun test passed" }],
  }
  const serving = (serves: ReadonlyArray<string>) => succeeded({ serves })
  const acceptOn = (
    input: Parameters<typeof accept>[2],
    row = serving(["c1", "c3"]),
    base = withGoal(),
  ) => accept({ ...base, assignments: [row] }, row.id, input)

  test("is refused when a served criterion has no support, naming it, and records nothing", () => {
    const error = refused(
      acceptOn({ ...support, goal: [{ criterion: "c1", support: "p95 460ms" }] }),
    )
    expect(error._tag).toBe("InsufficientAcceptance")
    expect(error).toMatchObject({ detail: 'goal criterion "c3" has no support' })
    expect(refused(acceptOn(support))).toMatchObject({
      detail: 'goal criterion "c1" has no support',
    })
  })

  test("is allowed when every served criterion is supported, and records which ones", () => {
    const accepted = ok(
      acceptOn({
        ...support,
        goal: [
          { criterion: "c1", support: "p95 460ms" },
          { criterion: "c3", support: "bundle 1.02MB, unchanged" },
        ],
      }),
    ).assignment
    expect(accepted.acceptance?.goal).toEqual([
      { criterion: "c1", support: "p95 460ms" },
      { criterion: "c3", support: "bundle 1.02MB, unchanged" },
    ])
  })

  test("a served criterion the user has since removed needs no support", () => {
    const base = project([], [ok(update({ material: true, removeCriteria: ["c3"] })).intent])
    const accepted = ok(
      acceptOn(
        { ...support, carryForward: true, goal: [{ criterion: "c1", support: "p95 460ms" }] },
        serving(["c1", "c3"]),
        base,
      ),
    ).assignment
    expect(accepted.acceptance).toMatchObject({
      revision: 2,
      carriedFrom: 1,
      goal: [{ criterion: "c1" }],
    })
  })
})

describe("goals in the state files", () => {
  let root: string
  let directory: string
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "holyagent-goal-"))
    directory = stateDirectory(root)
  })
  afterEach(() => rm(root, { recursive: true, force: true }))

  test("an Intent goal, a served criterion and a goal acceptance survive a write and a read", async () => {
    const intent = baselineOf()
    const planned = ok(
      createAssignment(
        project([], [intent]),
        {
          intentId: "intent-a",
          intentRevision: 1,
          roleTask: "Worker.implementation",
          objective: "Build it",
          scope: [],
          constraints: [],
          criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
          evidence: [],
          ownershipPaths: ["src/a.ts"],
          dependencies: [],
          independentFrom: [],
          serves: ["c1"],
        },
        { id: "assignment-new", now: NOW },
      ),
    ).assignment
    const accepted = {
      ...succeeded({ id: "assignment-new", serves: ["c1"], evidence: [] }, 1),
      acceptance: {
        revision: 1,
        rationale: "checked",
        criteria: [{ criterion: "works", support: "ran it" }],
        evidence: [],
        goal: [{ criterion: "c1", support: "p95 460ms" }],
      },
    }
    await Effect.runPromise(
      updateState(directory, () =>
        Effect.succeed({ intents: [intent], assignments: [planned], activeIntent: "intent-a" }),
      ).pipe(Effect.provideService(WorkTree, root)),
    )
    await Effect.runPromise(
      updateState(directory, () => Effect.succeed({ assignments: [accepted] })).pipe(
        Effect.provideService(WorkTree, root),
      ),
    )
    const state = await Effect.runPromise(
      readState(directory).pipe(Effect.provideService(WorkTree, root)),
    )
    expect(state.project.intents[0]).toEqual(intent)
    expect(state.project.assignments[0]).toMatchObject({
      serves: ["c1"],
      acceptance: { goal: [{ criterion: "c1", support: "p95 460ms" }] },
    })
    const file = await readFile(join(directory, "intents/make-search-faster-a/intent.json"), "utf8")
    expect(Object.keys(JSON.parse(file) as object)).toContain("goal")
  })
})
