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

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { adaptAgentInput } from "../src/cli/agent-input.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-assignment-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-assignment-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (stdin?: string) => ({
  cwd: folder,
  env: { HOME: home },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(stdin),
})

/** The structured agent CLI (`holyagent-cli`), flags only. */
const agent = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))
/** The host protocol (`holyagent`), JSON on stdin. */
const viaHost = (argv: ReadonlyArray<string>, stdin?: unknown) =>
  Effect.runPromise(
    run(argv, host(stdin === undefined ? undefined : JSON.stringify(stdin)), "host"),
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

/** Everything a refused command printed. */
const said = (result: Result) => `${result.stderr}${result.stdout}`

const intentId = async () =>
  String(data(await agent("intent", "create", "--objective=Ship the parser"))["id"])

/** Plans a Ready Assignment with a few items in each list. */
const plan = async (...extra: Array<string>) => {
  await intentId()
  return String(
    data(
      await agent(
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        "--objective=Build the printer",
        "--scope=alpha",
        "--scope=beta",
        "--scope=gamma",
        "--constraint=no new deps",
        "--criterion=blocking:behavior:works",
        "--criterion=advisory:style:tidy",
        "--evidence=tests",
        "--evidence=lint",
        "--ownership-path=src/a.ts",
        ...extra,
      ),
    )["id"],
  )
}

const shown = async (id: string) => data(await agent("assignment", "show", id, "--full"))

describe("assignment update: one field", () => {
  test("appends to each list without resending it", async () => {
    const id = await plan()

    data(
      await agent(
        "assignment",
        "update",
        id,
        "--add-scope=delta",
        "--add-constraint=keep the API",
        "--add-evidence=docs",
        "--add-ownership-path=src/b.ts",
        "--add-criterion=advisory:tests:covered",
        `--add-operational-path=${join(tmpdir(), "agent")}`,
      ),
    )

    expect(await shown(id)).toMatchObject({
      scope: ["alpha", "beta", "gamma", "delta"],
      constraints: ["no new deps", "keep the API"],
      evidence: ["tests", "lint", "docs"],
      paths: ["src/a.ts", "src/b.ts"],
      operationalResources: [{ kind: "local-path", target: join(tmpdir(), "agent") }],
    })
    expect(JSON.stringify((await shown(id))["criteria"])).toContain("covered")
  })

  test("removes an item by its exact text", async () => {
    const id = await plan()

    data(await agent("assignment", "update", id, "--remove-scope=beta", "--remove-evidence=lint"))

    expect(await shown(id)).toMatchObject({ scope: ["alpha", "gamma"], evidence: ["tests"] })
  })

  test("replaces one item and leaves the others", async () => {
    const id = await plan()

    data(
      await agent(
        "assignment",
        "update",
        id,
        "--replace-scope=3=GAMMA",
        "--replace-criterion=2=blocking:style:tidy",
      ),
    )

    const record = await shown(id)
    expect(record["scope"]).toEqual(["alpha", "beta", "GAMMA"])
    expect(JSON.stringify(record["criteria"])).toContain("tidy")
  })

  test("takes the same edits as JSON through the host protocol", async () => {
    const id = await plan()

    const result = await viaHost(["assignment", "update", id], {
      objective: "Build the lexer",
      scope: { remove: [1], add: ["delta"] },
    })

    expect(result.code).toBe(0)
    expect(await shown(id)).toMatchObject({
      objective: "Build the lexer",
      scope: ["beta", "gamma", "delta"],
    })
  })
})

describe("assignment update: several edits at once", () => {
  test("applies fields and items together, positions as they were before the call", async () => {
    const id = await plan()

    const edited = data(
      await agent(
        "assignment",
        "update",
        id,
        "--objective=Build the lexer",
        "--remove-scope-at=1",
        "--replace-scope=2=BETA",
        "--add-scope=delta",
        "--add-constraint=keep the API",
        "--screen",
      ),
    )

    expect(edited["changed"]).toEqual(["objective", "scope", "constraints", "screen"])
    expect(await shown(id)).toMatchObject({
      objective: "Build the lexer",
      scope: ["BETA", "gamma", "delta"],
      constraints: ["no new deps", "keep the API"],
    })
  })

  test("applies none of them when one is refused", async () => {
    const id = await plan()

    const result = await agent(
      "assignment",
      "update",
      id,
      "--objective=Changed",
      "--add-evidence=docs",
      "--remove-scope-at=9",
    )

    expect(result.code).toBe(2)
    expect(said(result)).toContain("scope: position 9 is outside the list, which has 3 items")
    expect(await shown(id)).toMatchObject({
      objective: "Build the printer",
      evidence: ["tests", "lint"],
    })
  })
})

describe("assignment update: a finished Assignment", () => {
  test("takes other words for what it says, and nothing that changes what it records", async () => {
    const id = await plan()
    data(await agent("assignment", "dispatch", `--id=${id}`))
    data(await agent("assignment", "close", id, "--outcome=stopped"))

    data(await agent("assignment", "update", id, "--replace-constraint=1=add no dependency"))
    const more = await agent("assignment", "update", id, "--add-constraint=keep the API")
    const paths = await agent("assignment", "update", id, "--add-ownership-path=src/b.ts")

    expect([more.code, paths.code]).toEqual([3, 3])
    expect(await shown(id)).toMatchObject({
      constraints: ["add no dependency"],
      paths: ["src/a.ts"],
    })
  })
})

describe("assignment update: refused combinations", () => {
  const input = (...args: string[]) =>
    Effect.runSync(Effect.flip(adaptAgentInput(["assignment", "update"], args)))

  test("an edit that sets nothing, or no id, is a usage error", async () => {
    const id = await plan()

    const nothing = await agent("assignment", "update", id)
    const noId = await agent("assignment", "update", "--objective=x")

    expect(nothing.code).toBe(2)
    expect(said(nothing)).toContain("Supply at least one field to change")
    expect(noId.code).toBe(2)
    expect(said(noId)).toContain("exactly one Assignment id")
  })

  test("opposite flags are refused", () => {
    expect(
      input("assignment-a", "--follow-up-of=assignment-b", "--clear-follow-up-of").message,
    ).toContain("either --follow-up-of or --clear-follow-up-of")
    expect(input("assignment-a", "--screen", "--no-screen").message).toContain(
      "either --screen or --no-screen",
    )
  })

  test("malformed items are refused where they are typed", () => {
    expect(input("assignment-a", "--add-criterion=works").message).toContain(
      "<blocking|advisory>:<dimension>:<text>",
    )
    expect(input("assignment-a", "--remove-scope-at=zero").message).toContain(
      "position counted from 1",
    )
    expect(input("assignment-a", "--replace-scope=text").message).toContain("<position>=<new item>")
  })

  test("a relative operational path is refused", async () => {
    const id = await plan()

    const result = await agent("assignment", "update", id, "--add-operational-path=relative/dir")

    expect(result.code).toBe(2)
    expect(await shown(id)).not.toHaveProperty("operationalResources")
  })
})

describe("assignment update: fields that never change", () => {
  test("--id is refused: the id names the Assignment, it is not a field", async () => {
    const id = await plan()

    const result = await agent("assignment", "update", id, "--id=assignment-other", "--objective=x")

    expect(result.code).toBe(2)
    expect(said(result)).toContain("--id cannot be edited")
  })
})
