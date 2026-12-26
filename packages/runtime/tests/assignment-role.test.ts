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

import { Assignment, createAssignment } from "@holyagent/core/domain/assignment.ts"
import { roleOf, roleText } from "@holyagent/core/domain/role.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { assignmentRow, assignmentView } from "../src/cli/views.ts"
import { NOW, project, refused, succeeded } from "./fixtures.ts"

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

describe("creating and editing the role", () => {
  test("refuses a blank role", () => {
    expect(
      refused(createAssignment(project(), draft({ role: "  " }), { id: "x", now: NOW }))._tag,
    ).toBe("InvalidDraft")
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
