import { describe, expect, test } from "bun:test"

import {
  Assignment,
  type AssignmentDraft as Draft,
  createAssignment,
} from "@holyagent/core/domain/assignment.ts"
import { Schema } from "effect"

import { assignment, intent, NOW, ok, project, refused, running, succeeded } from "./fixtures.ts"

const draft = (over: Partial<Draft> = {}): Draft => ({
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

const create = (
  over: Partial<Draft> = {},
  base = project([assignment({ id: "assignment-dep" })]),
) => createAssignment(base, draft(over), { id: "assignment-new", now: NOW })

describe("createAssignment", () => {
  test("plans a Ready Assignment at the Intent's revision", () => {
    expect(ok(create()).assignment).toMatchObject({
      id: "assignment-new",
      state: "Ready",
      intentRevision: 1,
      slug: "build-it",
    })
  })

  test("a writing route needs an ownership path; a read-only route does not", () => {
    expect(refused(create({ ownershipPaths: [] }))._tag).toBe("MissingOwnership")
    expect(ok(create({ roleTask: "Reviewer.code", ownershipPaths: [] })).assignment.state).toBe(
      "Ready",
    )
  })

  test.each(["/abs/path", "../up", "src/../../up"])("refuses the non-portable path %s", (path) => {
    expect(refused(create({ ownershipPaths: [path] }))._tag).toBe("InvalidPath")
  })

  test("refuses a stale revision and a closed Intent", () => {
    expect(refused(create({ intentRevision: 2 }))).toMatchObject({ _tag: "StaleRevision", live: 1 })
    const closed = project([], [intent({ state: "Closed", closeReason: "done" })])
    expect(refused(create({}, closed))._tag).toBe("IntentClosed")
  })

  test("refuses references to Assignments outside the Intent and repeated criteria or labels", () => {
    expect(refused(create({ dependencies: ["assignment-missing"] }))._tag).toBe("UnknownRecord")
    expect(ok(create({ dependencies: ["assignment-dep"] })).assignment.dependencies).toEqual([
      "assignment-dep",
    ])
    const twice = { text: "works", blocking: true, dimension: "behavior" } as const
    expect(refused(create({ criteria: [twice, twice] }))._tag).toBe("InvalidDraft")
    expect(refused(create({ evidence: ["tests", "tests"] }))._tag).toBe("InvalidDraft")
  })
})

describe("stored Assignment", () => {
  const decode = Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })

  test("states must agree with the run they record", () => {
    expect(decode(assignment())).toEqual(assignment())
    expect(decode(running())).toEqual(running())
    expect(decode(succeeded({}, 1))).toEqual(succeeded({}, 1))
    expect(() => decode({ ...running(), result: "early" })).toThrow()
    expect(() => decode({ ...assignment(), specialist: running().specialist })).toThrow()
    expect(() => decode({ ...succeeded(), result: undefined })).toThrow()
    expect(() => decode({ ...running(), acceptance: succeeded({}, 1).acceptance })).toThrow()
  })
})
