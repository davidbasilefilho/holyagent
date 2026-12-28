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

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-intent-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-intent-home-")))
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

/** Everything a refused command printed. */
const said = (result: Result) => `${result.stderr}${result.stdout}`

const create = async (...extra: Array<string>) =>
  String(
    data(
      await agent(
        "intent",
        "create",
        "--objective=Ship the parser",
        "--requirement=first",
        "--requirement=second",
        "--requirement=third",
        ...extra,
      ),
    )["id"],
  )

const shown = async (id: string) => data(await agent("intent", "show", id))

describe("intent update output", () => {
  test("prints what the edit changed and the list sizes, and the whole record only with --full", async () => {
    const id = await create()

    const compact = data(await agent("intent", "update", id, "--add-requirement=fourth"))
    expect(compact).toMatchObject({
      id,
      revision: 1,
      changed: ["editRequirements"],
      requirements: 4,
    })
    expect(compact["objective"]).toBeUndefined()

    const full = data(await agent("intent", "update", "--full", id, "--add-requirement=fifth"))
    expect(full["requirements"]).toEqual(["first", "second", "third", "fourth", "fifth"])
  })
})

describe("the Intent status", () => {
  test("--status sets it, a second --status replaces it, and show and status print it", async () => {
    const id = await create()
    expect((await shown(id))["status"]).toBeUndefined()

    const first = data(await agent("intent", "update", id, "--status=next: write the parser"))
    expect(first).toMatchObject({ revision: 1, changed: ["status"] })
    expect((await shown(id))["status"]).toBe("next: write the parser")

    await agent("intent", "update", id, "--status=PR 12 open; next: merge it")
    expect((await shown(id))["status"]).toBe("PR 12 open; next: merge it")
    expect(data(await agent("status"))).toMatchObject({
      intents: [{ id, status: "PR 12 open; next: merge it", requirements: 3 }],
    })
  })

  test("a line of the status changes without sending the rest again", async () => {
    const id = await create()
    await agent("intent", "update", id, "--status=PR 12 open\n\nNext: merge it\nWaits: nothing")
    await agent(
      "intent",
      "update",
      id,
      "--replace-status-line=3=Next: release",
      "--remove-status-line-at=4",
    )
    expect((await shown(id))["status"]).toBe("PR 12 open\n\nNext: release")
    const refused = await agent("intent", "update", id, "--status=new", "--add-status-line=more")
    expect(refused.code).not.toBe(0)
    expect((await shown(id))["status"]).toBe("PR 12 open\n\nNext: release")
  })

  test("intent show --status prints the status alone, with its line breaks", async () => {
    const id = await create()
    const empty = await agent("intent", "show", id, "--status")
    expect(empty.code).toBe(0)
    expect(empty.stdout).toBe("no status recorded\n")

    const multi = "Line one: PR open\nLine two: merge after CI"
    await agent("intent", "update", id, `--status=${multi}`)
    const statusOnly = await agent("intent", "show", id, "--status")
    expect(statusOnly.code).toBe(0)
    expect(statusOnly.stdout).toBe(`${multi}\n`)

    const full = (await agent("intent", "show", id)).stdout
    expect(full.indexOf("\nstatus:")).toBeLessThan(full.indexOf("\nobjective:"))
  })
})

describe("intent update item flags", () => {
  test("applies several edits and the objective in one call, positions as they were before it", async () => {
    const id = await create()

    const updated = data(
      await agent(
        "intent",
        "update",
        "--full",
        id,
        "--objective=Ship the lexer",
        "--remove-requirement-at=1",
        "--replace-requirement=2=SECOND",
        "--add-requirement=fourth",
        "--add-requirement=fifth",
      ),
    )

    expect(updated).toMatchObject({
      objective: "Ship the lexer",
      requirements: ["SECOND", "third", "fourth", "fifth"],
    })
  })

  test("a refused item leaves the whole call unapplied", async () => {
    const id = await create()

    const result = await agent(
      "intent",
      "update",
      "--full",
      id,
      "--objective=Changed",
      "--add-requirement=fourth",
      "--remove-requirement-at=9",
    )

    expect(result.code).toBe(2)
    expect(said(result)).toContain(
      "requirements: position 9 is outside the list, which has 3 items",
    )
    expect(await shown(id)).toMatchObject({
      objective: "Ship the parser",
      requirements: ["first", "second", "third"],
    })
  })

  test("--requirement keeps what is recorded, and only --clear-requirements drops it", async () => {
    const id = await create()
    const update = async (...flags: ReadonlyArray<string>) =>
      data(await agent("intent", "update", "--full", id, ...flags))["requirements"]

    expect(await update("--requirement=fourth", "--add-requirement=fifth")).toEqual([
      "first",
      "second",
      "third",
      "fourth",
      "fifth",
    ])
    expect(await update("--clear-requirements", "--requirement=only")).toEqual(["only"])
    expect(await update("--clear-requirements")).toBeUndefined()
  })

  test("edits the assumptions of the goal one at a time", async () => {
    const id = await create("--assumption=quiet box", "--assumption=warm cache", "--assumption=ssd")

    data(await agent("intent", "update", "--full", id, "--remove-assumption-at=2"))
    data(await agent("intent", "update", "--full", id, "--replace-assumption=2=hdd"))
    data(
      await agent(
        "intent",
        "update",
        "--full",
        id,
        "--remove-assumption=quiet box",
        "--assumption=new",
      ),
    )

    const goal = (await shown(id))["goal"] as { assumptions: Array<string> }
    expect(goal.assumptions).toEqual(["hdd", "new"])
  })
})
