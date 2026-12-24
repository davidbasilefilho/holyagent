import { describe, expect, test } from "bun:test"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { updateAssignment, IMMUTABLE_ASSIGNMENT_FIELDS } from "@holyagent/core/domain/assignment.ts"

import { assignment, intent, NOW, ok, project, refused, running, succeeded } from "./fixtures.ts"

const withGoal = () =>
  intent({
    goal: {
      criteria: [
        { id: "c1", text: "faster", source: "user", kind: "check" },
        { id: "c2", text: "smaller", source: "user", kind: "check" },
      ],
      issued: 2,
      assumptions: [],
    },
  })

/** Edits assignment-a of a project that holds it and the fixtures' open Intent. */
const edit = (input: Record<string, unknown>, base = project([assignment()])) =>
  updateAssignment(base, "assignment-a", input as never)
const edited = (input: Record<string, unknown>, base = project([assignment()])) =>
  ok(edit(input, base)).assignment

describe("updateAssignment: one field", () => {
  test("changes the objective and keeps everything else, including the file name", () => {
    const before = assignment()
    const after = edited({ objective: "Build it well" })
    expect(after).toEqual({ ...before, objective: "Build it well" })
    expect(after.slug).toBe("build-it")
  })

  test("returns the edited record as the only change", () => {
    const result = ok(edit({ objective: "Build it well" }))
    expect(result.assignments).toEqual([result.assignment])
  })

  test("appends an item to each plain list", () => {
    expect(edited({ scope: { add: ["the parser"] } }).scope).toEqual(["the parser"])
    expect(edited({ constraints: { add: ["no new deps"] } }).constraints).toEqual(["no new deps"])
    expect(edited({ evidence: { add: ["lint"] } }).evidence).toEqual(["tests", "lint"])
    expect(edited({ ownershipPaths: { add: ["src/b.ts"] } }).ownershipPaths).toEqual([
      "src/a.ts",
      "src/b.ts",
    ])
  })

  test("appends a criterion and records an operational target", () => {
    const criterion = { text: "docs", blocking: false, dimension: "style" }
    expect(edited({ criteria: { add: [criterion] } }).criteria.map(({ text }) => text)).toEqual([
      "works",
      "tidy",
      "docs",
    ])
    const target = join(tmpdir(), "agent")
    expect(
      edited({ operationalResources: { add: [{ kind: "local-path", target }] } })
        .operationalResources,
    ).toEqual([{ kind: "local-path", target }])
  })

  test("names the Assignments it builds on or must be judged apart from", () => {
    const base = project([assignment(), assignment({ id: "assignment-b", slug: "other" })])
    expect(edited({ dependencies: { add: ["assignment-b"] } }, base).dependencies).toEqual([
      "assignment-b",
    ])
    expect(edited({ independentFrom: { add: ["assignment-b"] } }, base).independentFrom).toEqual([
      "assignment-b",
    ])
    expect(edited({ followUpOf: "assignment-b" }, base).followUpOf).toBe("assignment-b")
    expect(
      edited(
        { followUpOf: null },
        project([assignment({ followUpOf: "assignment-b" }), assignment({ id: "assignment-b" })]),
      ),
    ).not.toHaveProperty("followUpOf")
  })

  test("serves the goal criteria the Intent holds and turns the screen capability on and off", () => {
    const base = project([assignment()], [withGoal()])
    expect(edited({ serves: { add: ["c1", "c2"] } }, base).serves).toEqual(["c1", "c2"])
    expect(edited({ screen: true }).screen).toBe(true)
    expect(edited({ screen: false }, project([assignment({ screen: true })]))).not.toHaveProperty(
      "screen",
    )
  })
})

describe("updateAssignment: one item of a list", () => {
  const listed = () =>
    project([
      assignment({ scope: ["alpha", "beta", "gamma"], evidence: ["tests", "lint", "docs"] }),
    ])

  test("removes an item by its 1-based position", () => {
    expect(edited({ scope: { remove: [2] } }, listed()).scope).toEqual(["alpha", "gamma"])
  })

  test("removes an item by its exact text", () => {
    expect(edited({ scope: { remove: ["beta"] } }, listed()).scope).toEqual(["alpha", "gamma"])
  })

  test("replaces the item at a position and leaves the others in place", () => {
    expect(edited({ scope: { replace: [{ at: 3, with: "delta" }] } }, listed()).scope).toEqual([
      "alpha",
      "beta",
      "delta",
    ])
  })

  test("positions always refer to the list before the edit", () => {
    const result = edited(
      { scope: { remove: [1], replace: [{ at: 2, with: "BETA" }], add: ["omega"] } },
      listed(),
    )
    expect(result.scope).toEqual(["BETA", "gamma", "omega"])
  })

  test("a criterion is removed by its text and replaced by position", () => {
    const base = project([assignment()])
    expect(
      edited({ criteria: { remove: ["tidy"] } }, base).criteria.map(({ text }) => text),
    ).toEqual(["works"])
    const replaced = edited(
      {
        criteria: {
          replace: [{ at: 2, with: { text: "tidy up", blocking: false, dimension: "style" } }],
        },
      },
      base,
    )
    expect(replaced.criteria.map(({ text }) => text)).toEqual(["works", "tidy up"])
  })

  test("refuses a position outside the list and says how long the list is", () => {
    const error = refused(edit({ scope: { remove: [4] } }, listed()))
    expect(error).toMatchObject({ _tag: "InvalidDraft" })
    expect(error.message).toContain("scope: position 4 is outside the list, which has 3 items")
    expect(refused(edit({ scope: { remove: [1] } }))).toMatchObject({
      message: expect.stringContaining("the list, which is empty"),
    })
  })

  test("refuses a text that matches no item or several", () => {
    expect(refused(edit({ scope: { remove: ["zeta"] } }, listed())).message).toContain(
      'no item reads "zeta"',
    )
    const twice = project([assignment({ scope: ["same", "other", "same"] })])
    expect(refused(edit({ scope: { remove: ["same"] } }, twice)).message).toContain(
      "matches 2 items (positions 1, 3); remove them by position",
    )
  })

  test("refuses an item named twice and an edit that changes nothing", () => {
    expect(refused(edit({ scope: { remove: [1, "alpha"] } }, listed())).message).toContain(
      "removed more than once",
    )
    expect(
      refused(edit({ scope: { remove: [1], replace: [{ at: 1, with: "x" }] } }, listed())).message,
    ).toContain("both replaced and removed")
    expect(
      refused(edit({ scope: { replace: [{ at: 1, with: "alpha" }] } }, listed())).message,
    ).toContain("the edit changes nothing")
  })

  test("refuses a list that could not be left empty or incoherent", () => {
    const onlyCriteria = refused(edit({ criteria: { remove: [1, 2] } }))
    expect(onlyCriteria.message).toContain("needs at least one criterion")
    expect(refused(edit({ ownershipPaths: { remove: [1] } }))).toMatchObject({
      _tag: "MissingOwnership",
    })
    expect(refused(edit({ evidence: { add: ["tests"] } })).message).toContain(
      "Duplicate evidence label: tests",
    )
    expect(refused(edit({ serves: { add: ["c9"] } }))).toMatchObject({ _tag: "UnknownCriterion" })
    expect(refused(edit({ dependencies: { add: ["assignment-missing"] } }))).toMatchObject({
      _tag: "UnknownRecord",
    })
    expect(refused(edit({ ownershipPaths: { add: ["/etc/passwd"] } }))).toMatchObject({
      _tag: "InvalidPath",
    })
  })
})

describe("updateAssignment: several edits in one call", () => {
  test("applies every field and item together", () => {
    const base = project([
      assignment({ scope: ["alpha", "beta"] }),
      assignment({ id: "assignment-b", slug: "other" }),
    ])
    const result = edited(
      {
        objective: "Build it well",
        scope: { remove: ["alpha"], add: ["gamma"] },
        constraints: { add: ["no new deps"] },
        evidence: { replace: [{ at: 1, with: "bun test" }] },
        dependencies: { add: ["assignment-b"] },
        screen: true,
      },
      base,
    )
    expect(result).toMatchObject({
      objective: "Build it well",
      scope: ["beta", "gamma"],
      constraints: ["no new deps"],
      evidence: ["bun test"],
      dependencies: ["assignment-b"],
      screen: true,
    })
  })

  test("applies none of them when one is refused", () => {
    const base = project([assignment({ scope: ["alpha"] })])
    const result = edit(
      { objective: "Changed", constraints: { add: ["kept out"] }, scope: { remove: [5] } },
      base,
    )
    expect(refused(result)).toMatchObject({ _tag: "InvalidDraft" })
    // The input record is untouched: the edit is a pure function of the project.
    expect(base.assignments[0]).toEqual(assignment({ scope: ["alpha"] }))
  })

  test("refuses an edit that gives nothing to change", () => {
    expect(refused(edit({})).message).toContain("Nothing to edit")
  })
})

describe("updateAssignment: fields that never change", () => {
  const given: Record<string, unknown> = {
    roleTask: "Reviewer.code",
    intentId: "intent-b",
    intentRevision: 2,
    slug: "renamed",
    state: "Succeeded",
    specialist: { agentId: "agent-9", model: "sonnet", effort: "xhigh", startedAt: NOW },
    result: "done",
    acceptance: { revision: 1 },
    usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1, calls: 1 },
    snooze: { until: NOW },
    council: [],
    createdAt: NOW,
  }

  for (const [field, reason] of Object.entries(IMMUTABLE_ASSIGNMENT_FIELDS))
    test(`${field} is refused with its reason`, () => {
      const error = refused(edit({ [field]: given[field] }))
      expect(error._tag).toBe("InvalidDraft")
      expect(error.message).toBe(`${field} cannot be edited: ${reason}`)
    })

  test("every reason is given at once, and nothing else is applied", () => {
    const error = refused(edit({ objective: "Other", state: "Succeeded", slug: "renamed" }))
    expect(error.message).toContain("slug cannot be edited")
    expect(error.message).toContain("state cannot be edited")
  })

  test("a field the Assignment does not have at all is an unknown field", () => {
    expect(refused(edit({ surprise: 1 }))._tag).toBe("InvalidDraft")
  })
})

describe("updateAssignment: what the lifecycle forbids", () => {
  test("a Running Assignment keeps the brief its agent holds", () => {
    const error = refused(edit({ objective: "Changed" }, project([running()])))
    expect(error).toMatchObject({ _tag: "InvalidTransition", id: "assignment-a", action: "edit" })
    expect(error.message).toContain("Running (it is under way")
    expect(error.message).toContain("plan a follow-up with followUpOf")
  })

  test("a finished Assignment records what came back", () => {
    for (const state of [
      succeeded(),
      succeeded({}, 1),
      assignment({ state: "Failed", result: "no" }),
      assignment({ state: "Cancelled" }),
    ])
      expect(refused(edit({ objective: "Changed" }, project([state])))).toMatchObject({
        _tag: "InvalidTransition",
        action: "edit",
      })
  })

  test("an Assignment planned against an older revision can no longer be dispatched", () => {
    const error = refused(
      edit({ objective: "Changed" }, project([assignment()], [intent({ revision: 2 })])),
    )
    expect(error).toMatchObject({ _tag: "InvalidTransition", action: "edit" })
    expect(error.message).toContain("planned against revision 1, the Intent is at 2")
  })

  test("a closed Intent takes no edits", () => {
    const closed = intent({ state: "Closed", closeReason: "done" })
    expect(
      refused(edit({ objective: "Changed" }, project([assignment()], [closed]))),
    ).toMatchObject({
      _tag: "IntentClosed",
    })
  })

  test("an unknown Assignment is reported as unknown", () => {
    expect(
      refused(updateAssignment(project(), "assignment-zzz", { objective: "x" } as never)),
    ).toMatchObject({
      _tag: "UnknownRecord",
    })
  })

  test("an Assignment cannot name itself or depend on one that depends on it", () => {
    const base = project([
      assignment(),
      assignment({ id: "assignment-b", slug: "other", dependencies: ["assignment-a"] }),
    ])
    expect(refused(edit({ dependencies: { add: ["assignment-a"] } }, base)).message).toContain(
      "cannot name itself",
    )
    expect(refused(edit({ dependencies: { add: ["assignment-b"] } }, base)).message).toContain(
      "already depends on assignment-a",
    )
  })
})
