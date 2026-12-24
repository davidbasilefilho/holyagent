import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { statusFrom } from "@holyagent/core/api/status-views.ts"
import {
  Assignment,
  createAssignment,
  updateAssignment,
  launchOfAssignment,
  roleOfAssignment,
} from "@holyagent/core/domain/assignment.ts"
import { roleMatches, roleOf, roleText } from "@holyagent/core/domain/role.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { assignmentRow, assignmentView } from "../src/cli/views.ts"
import { assignment, intent, NOW, ok, project, refused, running, succeeded } from "./fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

describe("the role of an Assignment, in words", () => {
  test("a statement reads as a name and, after ` for `, a focus", () => {
    expect(roleOf("Reviewer.security", "security reviewer for the setup undo paths")).toEqual({
      name: "security reviewer",
      kind: "reader",
      focus: "the setup undo paths",
    })
    expect(roleOf("Worker.implementation", "release notes writer")).toEqual({
      name: "release notes writer",
      kind: "writer",
    })
    // The first ` for ` splits; a later one stays in the focus.
    expect(roleOf("Reviewer.code", "reviewer for tests for the parser").focus).toBe(
      "tests for the parser",
    )
    expect(roleText(roleOf("Reviewer.code", "reviewer for the parser"))).toBe(
      "reviewer for the parser",
    )
  })

  test("whitespace collapses so a role stays on one line", () => {
    expect(roleOf("Explorer.map", "  repo\n  mapper   for\tthe   CLI ")).toEqual({
      name: "repo mapper",
      kind: "reader",
      focus: "the CLI",
    })
  })

  test("the kind of work is that of the route, whatever the words say", () => {
    expect(roleOf("Worker.visual", "tidy-up crew").kind).toBe("visual")
    expect(roleOf("Reviewer.visual", "tidy-up crew").kind).toBe("inspector")
    expect(roleOf("Reviewer.code", "tidy-up crew").kind).toBe("reader")
    expect(roleOf("Worker.mechanical", "tidy-up crew").kind).toBe("writer")
  })

  test("with no statement the role is derived from the role task, for every route", () => {
    expect(roleOf("Worker.implementation")).toEqual({
      name: "implementation worker",
      kind: "writer",
    })
    expect(roleOf("Reviewer.security")).toEqual({ name: "security reviewer", kind: "reader" })
    for (const roleTask of RoleTask.literals) {
      const role = roleOf(roleTask)
      expect(role.name).toMatch(/^[a-z]+ [a-z]+$/)
      expect(role.focus).toBeUndefined()
    }
  })

  test("a filter by kind and by words never matches a record without a role", () => {
    const role = roleOf("Reviewer.security", "security reviewer for the setup undo paths")
    expect(roleMatches(role, {})).toBe(true)
    expect(roleMatches(undefined, {})).toBe(true)
    expect(roleMatches(role, { kind: "reader" })).toBe(true)
    expect(roleMatches(role, { kind: "writer" })).toBe(false)
    expect(roleMatches(role, { words: "UNDO paths" })).toBe(true)
    expect(roleMatches(role, { words: "parser" })).toBe(false)
    expect(roleMatches(undefined, { kind: "reader" })).toBe(false)
    expect(roleMatches(undefined, { words: "reviewer" })).toBe(false)
  })
})

const draft = (over: Record<string, unknown> = {}) =>
  ({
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
    ...over,
  }) as never

const plan = (over: Record<string, unknown> = {}) =>
  ok(createAssignment(project(), draft(over), { id: "assignment-new", now: NOW })).assignment

describe("creating and editing the role", () => {
  test("stores the role the root stated, with its kind from the route", () => {
    const planned = plan({
      roleTask: "Reviewer.security",
      ownershipPaths: [],
      role: "security reviewer for the setup undo paths",
    })
    expect(planned.role).toEqual({
      name: "security reviewer",
      kind: "reader",
      focus: "the setup undo paths",
    })
    expect(roleOfAssignment(planned)).toBe("security reviewer for the setup undo paths")
    expect(Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })(planned)).toEqual(
      planned,
    )
  })

  test("derives a role from the role task when the root gives none", () => {
    expect(plan().role).toEqual({ name: "implementation worker", kind: "writer" })
  })

  test("refuses a blank role", () => {
    expect(
      refused(createAssignment(project(), draft({ role: "  " }), { id: "x", now: NOW }))._tag,
    ).toBe("InvalidDraft")
  })

  test("restates the role of a Ready Assignment and keeps its kind", () => {
    const planned = plan()
    const edited = ok(
      updateAssignment(project([planned]), planned.id, { role: "parser builder for the lexer" }),
    ).assignment
    expect(edited.role).toEqual({
      name: "parser builder",
      kind: "writer",
      focus: "the lexer",
    })
    expect(edited.objective).toBe(planned.objective)
  })

  test("gives a Ready Assignment made before roles one by an edit", () => {
    const old = assignment()
    expect(old.role).toBeUndefined()
    const edited = ok(updateAssignment(project([old]), old.id, { role: "reviewer" })).assignment
    expect(edited.role).toEqual({ name: "reviewer", kind: "writer" })
  })
})

describe("a record made before roles and launches were kept", () => {
  const old = succeeded({}, 1)
  const stored = JSON.parse(JSON.stringify(old)) as Record<string, unknown>

  test("decodes strictly as it was written, with no role and no base agent", () => {
    expect(stored).not.toHaveProperty("role")
    const decoded = Schema.decodeUnknownSync(Assignment, { onExcessProperty: "error" })(stored)
    expect(decoded.role).toBeUndefined()
    expect(decoded.specialist?.tier).toBeUndefined()
    expect(decoded.specialist?.kind).toBeUndefined()
  })

  test("shows the role and the launch as unknown, in a row and in full", () => {
    expect(assignmentRow(old)).toMatchObject({
      role: "unknown",
      task: "Worker.implementation",
      launch: "unknown",
    })
    expect(assignmentView(old)).toMatchObject({
      role: "unknown",
      task: "Worker.implementation",
      launch: "unknown",
    })
  })

  test("shows it as unknown in the status of the Running and the unaccepted work", () => {
    const status = statusFrom({
      project: project([running({ id: "assignment-run" }), succeeded({ id: "assignment-done" })]),
      specialists: [],
      links: { branches: [], pulls: [] },
      activeIntent: "intent-a",
    } as never)
    expect(status).toMatchObject({
      running: [{ id: "assignment-run", role: "unknown", launch: "unknown" }],
      unaccepted: [{ id: "assignment-done", role: "unknown", launch: "unknown" }],
    })
  })

  test("a Ready one has no launch to show", () => {
    expect(launchOfAssignment(assignment())).toBeUndefined()
    expect(assignmentView(assignment())).not.toHaveProperty("launch")
  })
})

describe("the role in the views", () => {
  const stated = plan({
    roleTask: "Reviewer.security",
    ownershipPaths: [],
    role: "security reviewer for the setup undo paths",
  })

  test("a row and the full view carry the words, the parts and the route", () => {
    expect(assignmentRow(stated)).toMatchObject({
      role: "security reviewer for the setup undo paths",
      task: "Reviewer.security",
    })
    expect(assignmentView(stated)).toMatchObject({
      role: {
        says: "security reviewer for the setup undo paths",
        name: "security reviewer",
        kind: "reader",
        focus: "the setup undo paths",
      },
      task: "Reviewer.security",
    })
  })

  test("the status shows the role and the launch of the Running work", () => {
    const heavy = {
      ...stated,
      state: "Running" as const,
      specialist: {
        agentId: "agent-1",
        model: "opus" as const,
        effort: "high" as const,
        tier: "heavy" as const,
        kind: "reader" as const,
        startedAt: NOW,
      },
    }
    const status = statusFrom({
      project: project([heavy], [intent()]),
      specialists: [],
      links: { branches: [], pulls: [] },
      activeIntent: "intent-a",
    } as never)
    expect(status).toMatchObject({
      running: [
        {
          id: stated.id,
          role: "security reviewer for the setup undo paths",
          agent: "agent-1",
          launch: "heavy-reader opus high",
        },
      ],
    })
  })
})

let folder: string
let home: string
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-role-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-role-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const agent = (...argv: Array<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: folder,
        env: { HOME: home },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )
type Result = Awaited<ReturnType<typeof agent>>
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf("\nprompt:\n")
  return decode(at === -1 ? result.stdout : result.stdout.slice(0, at + 1)) as Record<
    string,
    unknown
  >
}
const rows = (result: Result): Array<Record<string, unknown>> =>
  data(result)["assignments"] as Array<Record<string, unknown>>

const create = async (...extra: Array<string>) =>
  String(
    data(
      await agent(
        "assignment",
        "create",
        "--objective=Check the undo paths",
        "--criterion=blocking:behavior:Every undo path is traced",
        ...extra,
      ),
    )["id"],
  )

describe("the role through the CLI", () => {
  test("--role is kept, shown, listed and filtered; the role task still routes", async () => {
    await agent("intent", "create", "--objective=Harden setup")
    const security = await create(
      "--role-task=Reviewer.security",
      "--role=security reviewer for the setup undo paths",
    )
    const derived = await create("--role-task=Explorer.map")

    const full = data(await agent("assignment", "show", security, "--full"))
    expect(full).toMatchObject({
      role: {
        says: "security reviewer for the setup undo paths",
        name: "security reviewer",
        kind: "reader",
        focus: "the setup undo paths",
      },
      task: "Reviewer.security",
    })

    const listed = rows(await agent("assignment", "list"))
    expect(listed.map((row) => [row["id"], row["role"]])).toEqual(
      [
        [security, "security reviewer for the setup undo paths"],
        [derived, "map explorer"],
      ].toSorted((a, b) => String(a[0]).localeCompare(String(b[0]))),
    )

    const byWords = rows(await agent("assignment", "list", "--role=undo PATHS"))
    expect(byWords.map((row) => row["id"])).toEqual([security])
    const byKind = rows(await agent("assignment", "list", "--kind=reader"))
    expect(byKind).toHaveLength(2)
    expect(rows(await agent("assignment", "list", "--kind=writer"))).toEqual([])
    const refused = await agent("assignment", "list", "--kind=wizard")
    expect(refused.code).toBe(2)
  })

  test("--role restates the role of a Ready Assignment", async () => {
    await agent("intent", "create", "--objective=Harden setup")
    const id = await create("--role-task=Reviewer.code")
    expect(
      data(await agent("assignment", "update", id, "--role=review lead for the lock", "--full"))[
        "role"
      ],
    ).toMatchObject({ says: "review lead for the lock", kind: "reader" })
  })

  test("the launch of a recorded agent is shown in the row, the view and the status", async () => {
    await agent("intent", "create", "--objective=Harden setup")
    const id = await create("--role-task=Reviewer.security", "--role=security reviewer")
    const dispatched = data(await agent("assignment", "dispatch", `--id=${id}`))
    expect(dispatched["state"]).toBe("Running")

    data(
      await agent(
        "assignment",
        "record",
        id,
        "--agent=a1",
        "--type=holyagent:heavy-reader",
        "--effort=max",
      ),
    )

    const full = data(await agent("assignment", "show", id, "--full"))
    expect(full["launch"]).toEqual({ tier: "heavy", kind: "reader", model: "opus", effort: "max" })
    expect(rows(await agent("assignment", "show", id))[0]).toMatchObject({
      launch: "heavy-reader opus max",
    })
    expect(data(await agent("status"))["running"]).toMatchObject([
      { id, role: "security reviewer", launch: "heavy-reader opus max" },
    ])
  })
})
