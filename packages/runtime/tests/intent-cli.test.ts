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

import { Intent, IMMUTABLE_INTENT_FIELDS, updateIntent } from "@holyagent/core/domain/intent.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { adaptAgentInput } from "../src/cli/agent-input.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CONTEXT_BUDGET, sessionContext } from "../src/cli/sessioncontext.ts"
import { intent, project, refused } from "./fixtures.ts"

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

  test("a blank status is refused, and closing the Intent drops it", async () => {
    const id = await create()
    expect((await agent("intent", "update", id, "--status=  ")).code).not.toBe(0)
    await agent("intent", "update", id, "--status=next: close")
    await agent("intent", "close", "--reason=done")
    expect((await shown(id))["status"]).toBeUndefined()
  })

  test("a record written before the field decodes without it", () => {
    const old = {
      id: "intent-a",
      slug: "ship-it",
      objective: "Ship it",
      requirements: ["first"],
      revision: 1,
      state: "Open",
      createdAt: "2026-01-01T00:00:00.000Z",
    }
    const decode = Schema.decodeUnknownSync(Intent, { onExcessProperty: "error" })
    expect(decode(old).status).toBeUndefined()
    expect(decode({ ...old, status: "next: ship" }).status).toBe("next: ship")
  })

  test("status and the session-start context stay small however many assumptions the work logged", async () => {
    const id = await create("--criterion=tests pass")
    const logged = Array.from(
      { length: 150 },
      (_, at) => `assumption ${at}: ${"detail ".repeat(30)}`,
    )
    await agent(
      "intent",
      "update",
      id,
      "--status=next: merge PR 7",
      ...logged.map((a) => `--assumption=${a}`),
    )

    const status = await agent("status")
    const whole = await agent("intent", "show", id)
    expect(whole.stdout.length).toBeGreaterThan(30_000)
    expect(status.stdout.length).toBeLessThan(1500)
    expect(status.stdout).not.toContain("assumption 0:")
    expect(data(status)).toMatchObject({
      intents: [{ id, status: "next: merge PR 7", requirements: 3, assumptions: 150 }],
      goal: { criteria: [{ id: "c1" }] },
    })

    const context = sessionContext(data(status))
    expect(context.length).toBeLessThan(CONTEXT_BUDGET / 2)
    expect(context).toContain("next: merge PR 7")
    expect(context).not.toContain("assumption 0:")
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

  test("refuses item flags beside the flag that drops the list", async () => {
    const id = await create()

    const result = await agent(
      "intent",
      "update",
      "--full",
      id,
      "--clear-requirements",
      "--add-requirement=y",
    )

    expect(result.code).toBe(2)
    expect(said(result)).toContain("drops the whole list")
    expect((await shown(id))["requirements"]).toEqual(["first", "second", "third"])
  })

  test("refuses an update that sets nothing", async () => {
    const id = await create()

    const result = await agent("intent", "update", "--full", id)

    expect(result.code).toBe(2)
    expect(said(result)).toContain("--add-requirement")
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

  test("the host protocol takes the same edits as JSON", async () => {
    const id = await create()

    const result = await viaHost(["intent", "update", "--full", id], {
      editRequirements: { remove: [1], add: ["fourth"] },
    })

    expect(result.code).toBe(0)
    expect((await shown(id))["requirements"]).toEqual(["second", "third", "fourth"])
  })
})

describe("intent update refuses what never changes", () => {
  test("--id is refused: the id names the Intent, it is not a field", async () => {
    const id = await create()

    const result = await agent(
      "intent",
      "update",
      "--full",
      id,
      "--id=intent-other",
      "--objective=Changed",
    )

    expect(result.code).toBe(2)
    expect(said(result)).toContain("--id cannot be edited")
  })
})

describe("updateIntent: single items", () => {
  const base = () => project([], [intent({ requirements: ["a", "b", "c"] })])
  const update = (input: Record<string, unknown>, from = base()) =>
    updateIntent(from, "intent-a", { material: false, ...input } as never)

  test("refuses editRequirements together with requirements", () => {
    const error = refused(update({ requirements: ["x"], editRequirements: { add: ["d"] } }))
    expect(error._tag).toBe("InvalidDraft")
    expect(error.message).toContain("give one of them")
  })

  test("refuses edits of a closed Intent and of a position outside the list", () => {
    const closed = project([], [intent({ state: "Closed", closeReason: "done" })])
    expect(refused(update({ editRequirements: { add: ["d"] } }, closed))._tag).toBe("IntentClosed")
    expect(refused(update({ editRequirements: { remove: [4] } })).message).toContain(
      "position 4 is outside the list, which has 3 items",
    )
  })

  test("refuses each fixed field with its reason", () => {
    const given: Record<string, unknown> = {
      slug: "x",
      revision: 5,
      state: "Closed",
      closeReason: "done",
      createdAt: "2026-01-01T00:00:00.000Z",
      snooze: {},
      parked: {},
      council: [],
      goal: {},
      baseline: {},
    }
    for (const [field, reason] of Object.entries(IMMUTABLE_INTENT_FIELDS)) {
      const error = refused(update({ [field]: given[field] }))
      expect(error.message).toBe(`${field} cannot be edited: ${reason}`)
    }
  })
})

describe("agent flag parsing of item flags", () => {
  const input = (...args: string[]) => Effect.runSync(adaptAgentInput(["intent", "update"], args))

  test("maps the flags to the typed edits", () => {
    expect(
      input(
        "--add-requirement=d",
        "--remove-requirement=a",
        "--remove-requirement-at=2",
        "--replace-requirement=3=C",
        "--remove-assumption-at=1",
      ),
    ).toEqual({
      argv: [],
      input: {
        editRequirements: {
          add: ["d"],
          remove: ["a", 2],
          replace: [{ at: 3, with: "C" }],
        },
        editAssumptions: { remove: [1] },
      },
    })
  })
})
