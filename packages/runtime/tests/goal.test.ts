import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { accept } from "../src/domain/acceptance.ts"
import { type AssignmentDraft, createAssignment } from "../src/domain/assignment.ts"
import { DEFAULT_CONFIG } from "../src/domain/directive.ts"
import { Goal } from "../src/domain/goal.ts"
import {
  Intent,
  createIntent,
  recordBaseline,
  reopenIntent,
  updateIntent,
} from "../src/domain/intent.ts"
import { dispatch } from "../src/domain/lifecycle.ts"
import { stateDirectory } from "../src/state/layout.ts"
import { WorkTree } from "../src/state/local.ts"
import { readState, updateState } from "../src/state/store.ts"
import { after, intent as intentFixture, NOW, ok, project, refused, succeeded } from "./fixtures.ts"

/** An Intent with two user criteria (c1 a metric, c2 a check) and one addition (c3). */
const goalIntent = () =>
  ok(
    createIntent(project([], []), {
      id: "intent-a",
      objective: "Make search faster",
      criteria: [
        { text: "p95 latency of /search drops", kind: "metric", threshold: "p95 -10%" },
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
          threshold: "p95 -10%",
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

  test("an Intent without goal fields is stored exactly as before, with no goal key", () => {
    const created = ok(
      createIntent(project([], []), { id: "intent-x", objective: "Ship", now: NOW }),
    )
    expect(created.intent).not.toHaveProperty("goal")
    expect(Object.keys(created.intent)).toEqual([
      "id",
      "slug",
      "objective",
      "requirements",
      "revision",
      "state",
      "createdAt",
    ])
  })

  test("an addition without a why is refused", () => {
    const error = refused(
      createIntent(project([], []), {
        id: "intent-x",
        objective: "Ship",
        additions: [{ text: "keep it small" }],
        now: NOW,
      }),
    )
    expect(error).toMatchObject({ _tag: "AdditionWithoutWhy", text: "keep it small" })
  })

  test("criteria that match after acceptance's normalization are duplicates", () => {
    for (const second of [
      "p95-latency drops.",
      "P95_latency  DROPS!",
      "[blocking] p95 latency drops (tests)",
    ]) {
      const error = refused(
        createIntent(project([], []), {
          id: "intent-x",
          objective: "Ship",
          criteria: [{ text: "p95 latency drops" }, { text: second }],
          now: NOW,
        }),
      )
      expect(error._tag).toBe("InvalidDraft")
      expect(error).toMatchObject({ message: expect.stringContaining("Duplicate") })
    }
  })

  test("a duplicate criterion text is refused, ignoring case", () => {
    const error = refused(
      createIntent(project([], []), {
        id: "intent-x",
        objective: "Ship",
        criteria: [{ text: "It is fast" }, { text: "it is FAST" }],
        now: NOW,
      }),
    )
    expect(error._tag).toBe("InvalidDraft")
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
      { kind: "metric", threshold: "p95 -10%" },
      { text: "p95 latency of /search drops", kind: "metric" },
    ]) {
      const error = refused(update({ material: true, editCriteria: [{ id: "c1", ...edit }] }, base))
      expect(error).toMatchObject({ _tag: "InvalidDraft" })
      expect(error).toMatchObject({ message: expect.stringContaining("changes nothing") })
    }
    expect(
      ok(update({ material: true, editCriteria: [{ id: "c1", kind: "check" }] }, base)).intent.goal
        ?.criteria[0],
    ).toMatchObject({ kind: "check", threshold: "p95 -10%", text: "p95 latency of /search drops" })
  })

  test("removing a user criterion without material is refused as locked", () => {
    expect(refused(update({ removeCriteria: ["c2"] }))).toMatchObject({
      _tag: "CriterionLocked",
      id: "c2",
      action: "remove",
    })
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
          editCriteria: [{ id: "c1", text: "p95 drops 20%", threshold: "p95 -20%" }],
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
      threshold: "p95 -20%",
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

  test("an addition without a why is refused even with material", () => {
    expect(refused(update({ material: true, additions: [{ text: "docs updated" }] }))._tag).toBe(
      "AdditionWithoutWhy",
    )
  })

  test("an unknown criterion id is refused", () => {
    expect(refused(update({ material: true, removeCriteria: ["c9"] }))).toMatchObject({
      _tag: "UnknownCriterion",
      ids: ["c9"],
      known: ["c1", "c2", "c3"],
    })
  })

  test("assumptions are appended without material and keep the baseline and the revision", () => {
    const { intent } = ok(update({ assumptions: ["no cold starts"] }, baselined()))
    expect(intent.revision).toBe(1)
    expect(intent.goal?.assumptions).toEqual(["the benchmark box is quiet", "no cold starts"])
    expect(intent.goal?.baseline).toMatchObject({ summary: "p95 is 480ms", revision: 1 })
  })

  test("a material change that leaves the criteria alone keeps the baseline", () => {
    const { intent } = ok(
      update({ material: true, objective: "Make search much faster" }, baselined()),
    )
    expect(intent.revision).toBe(2)
    expect(intent.goal?.baseline).toMatchObject({ revision: 1 })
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

  test("a second baseline at the same revision is refused", () => {
    expect(
      refused(
        recordBaseline(baselined(), "intent-a", { summary: "again", evidence: "x" }, after(2)),
      ),
    ).toMatchObject({ _tag: "BaselineAlreadyRecorded", revision: 1 })
  })

  test("after a material change to the criteria it can be recorded again", () => {
    const changed = ok(
      updateIntent(baselined(), "intent-a", { material: true, removeCriteria: ["c3"] }),
    ).intent
    expect(changed.goal?.baseline).toBeUndefined()
    const again = ok(
      recordBaseline(
        project([], [changed]),
        "intent-a",
        { summary: "p95 is 470ms", evidence: "b2" },
        after(3),
      ),
    ).intent
    expect(again.goal?.baseline).toMatchObject({ summary: "p95 is 470ms", revision: 2 })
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

  test("an Intent without goal criteria cannot record one", () => {
    expect(
      refused(recordBaseline(project(), "intent-a", { summary: "s", evidence: "e" }, NOW)),
    ).toMatchObject({ _tag: "NoGoalCriteria" })
    const emptied = ok(
      updateIntent(withGoal(), "intent-a", { material: true, removeCriteria: ["c1", "c2", "c3"] }),
    ).intent
    expect(
      refused(
        recordBaseline(project([], [emptied]), "intent-a", { summary: "s", evidence: "e" }, NOW),
      )._tag,
    ).toBe("NoGoalCriteria")
  })

  test("a closed Intent cannot record one, and a blank summary is refused", () => {
    const closed = project([], [{ ...goalIntent(), state: "Closed", closeReason: "done" }])
    expect(
      refused(recordBaseline(closed, "intent-a", { summary: "s", evidence: "e" }, NOW))._tag,
    ).toBe("IntentClosed")
    expect(
      refused(recordBaseline(withGoal(), "intent-a", { summary: " ", evidence: "e" }, NOW))._tag,
    ).toBe("InvalidDraft")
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
  test("an Intent record without a goal decodes and encodes as it was", () => {
    const stored = JSON.parse(JSON.stringify(intentFixture())) as unknown
    const decoded = Schema.decodeUnknownSync(Intent)(stored)
    expect(decoded).not.toHaveProperty("goal")
    expect(Schema.encodeSync(Intent)(decoded)).toEqual(stored as never)
  })

  test("a goal round-trips through its stored form", () => {
    const stored = JSON.parse(JSON.stringify(baselineOf())) as unknown
    const decoded = Schema.decodeUnknownSync(Intent)(stored)
    expect(decoded).toEqual(baselineOf())
    expect(Schema.encodeSync(Intent)(decoded)).toEqual(stored as never)
  })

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

  test("records the criteria it serves", () => {
    expect(ok(create({ serves: ["c1", "c3"] })).assignment.serves).toEqual(["c1", "c3"])
  })

  test("an Assignment that serves none is stored as before", () => {
    expect(ok(create({})).assignment).not.toHaveProperty("serves")
    expect(ok(create({ serves: [] })).assignment).not.toHaveProperty("serves")
    expect(ok(create({}, project())).assignment.state).toBe("Ready")
  })

  test("an unknown criterion id is refused at creation, naming it", () => {
    expect(refused(create({ serves: ["c1", "c7"] }))).toMatchObject({
      _tag: "UnknownCriterion",
      ids: ["c7"],
    })
  })

  test("an Intent with no goal holds no criterion to serve", () => {
    expect(refused(create({ serves: ["c1"] }, project()))).toMatchObject({
      _tag: "UnknownCriterion",
      ids: ["c1"],
      known: [],
    })
  })

  test("a repeated served id is refused", () => {
    expect(refused(create({ serves: ["c1", "c1"] }))._tag).toBe("InvalidDraft")
  })

  test("a change to the criteria makes it stale like any other material change", () => {
    const planned = ok(create({ serves: ["c1"] })).assignment
    const changed = ok(
      update({ material: true, editCriteria: [{ id: "c2", text: "no failures" }] }),
    ).intent
    const base = project([planned], [changed])
    expect(refused(dispatch(base, [], "assignment-new", NOW, DEFAULT_CONFIG))).toMatchObject({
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

  test("support for a criterion it does not serve is refused", () => {
    const error = refused(
      acceptOn({
        ...support,
        goal: [
          { criterion: "c1", support: "a" },
          { criterion: "c3", support: "b" },
          { criterion: "c2", support: "c" },
        ],
      }),
    )
    expect(error).toMatchObject({ detail: "c2 is not a declared goal criterion" })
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

  test("an Assignment that serves none is accepted as before and records no goal", () => {
    const accepted = ok(acceptOn(support, succeeded())).assignment
    expect(accepted.acceptance).not.toHaveProperty("goal")
    expect(
      refused(acceptOn({ ...support, goal: [{ criterion: "c1", support: "x" }] }, succeeded()))
        ._tag,
    ).toBe("InsufficientAcceptance")
  })

  test("acceptance at an older revision still needs the carry-forward the existing rules ask for", () => {
    const base = project([], [ok(update({ material: true, objective: "Faster search" })).intent])
    const error = refused(
      acceptOn(
        {
          ...support,
          goal: [
            { criterion: "c1", support: "x" },
            { criterion: "c3", support: "y" },
          ],
        },
        serving(["c1", "c3"]),
        base,
      ),
    )
    expect(error._tag).toBe("StaleRevision")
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
    const file = await readFile(
      join(directory, "intents/make-search-faster-intent-a/intent.json"),
      "utf8",
    )
    expect(Object.keys(JSON.parse(file) as object)).toContain("goal")
  })
})
