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
})

describe("assignment update: refused combinations", () => {
  const input = (...args: string[]) =>
    Effect.runSync(Effect.flip(adaptAgentInput(["assignment", "update"], args)))

  test("malformed items are refused where they are typed", () => {
    expect(input("assignment-a", "--add-criterion=works").message).toContain(
      "<blocking|advisory>:<dimension>:<text>",
    )
    expect(input("assignment-a", "--remove-scope-at=zero").message).toContain(
      "position counted from 1",
    )
    expect(input("assignment-a", "--replace-scope=text").message).toContain("<position>=<new item>")
  })
})
