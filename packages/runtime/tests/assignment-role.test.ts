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

import { roleOf, roleText } from "@holyagent/core/domain/role.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { assignmentRow, assignmentView } from "../src/cli/views.ts"
import { succeeded } from "./fixtures.ts"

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

describe("a record made before roles and launches were kept", () => {
  const old = succeeded({}, 1)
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
})
