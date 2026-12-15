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
import { IMMUTABLE_INTENT_FIELDS, updateIntent } from "../src/domain/intent.ts"
import { assignment, intent, ok, project, refused } from "./fixtures.ts"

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

describe("intent update item flags", () => {
  test("adds one requirement without resending the list", async () => {
    const id = await create()

    const updated = data(await agent("intent", "update", "--full", id, "--add-requirement=fourth"))

    expect(updated["requirements"]).toEqual(["first", "second", "third", "fourth"])
    expect(updated["revision"]).toBe(1)
  })

  test("removes a requirement by its 1-based position", async () => {
    const id = await create()

    const updated = data(await agent("intent", "update", "--full", id, "--remove-requirement-at=2"))

    expect(updated["requirements"]).toEqual(["first", "third"])
  })

  test("removes a requirement by its exact text", async () => {
    const id = await create()

    const updated = data(
      await agent("intent", "update", "--full", id, "--remove-requirement=second"),
    )

    expect(updated["requirements"]).toEqual(["first", "third"])
  })

  test("replaces one requirement and leaves the others", async () => {
    const id = await create()

    const updated = data(
      await agent("intent", "update", "--full", id, "--replace-requirement=3=THIRD"),
    )

    expect(updated["requirements"]).toEqual(["first", "second", "THIRD"])
  })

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

  test("refuses a text that matches no requirement, and an edit that changes nothing", async () => {
    const id = await create()

    const missing = await agent("intent", "update", "--full", id, "--remove-requirement=zeroth")
    const same = await agent("intent", "update", "--full", id, "--replace-requirement=1=first")

    expect(missing.code).toBe(2)
    expect(said(missing)).toContain("no item reads")
    expect(said(missing)).toContain("zeroth")
    expect(same.code).toBe(2)
    expect(said(same)).toContain("the edit changes nothing")
  })

  test("refuses an item named twice and a malformed position or replacement", async () => {
    const id = await create()

    const twice = await agent(
      "intent",
      "update",
      "--full",
      id,
      "--remove-requirement-at=1",
      "--remove-requirement=first",
    )
    const position = await agent("intent", "update", "--full", id, "--remove-requirement-at=first")
    const zero = await agent("intent", "update", "--full", id, "--remove-requirement-at=0")
    const replacement = await agent("intent", "update", "--full", id, "--replace-requirement=text")

    expect(twice.code).toBe(2)
    expect(said(twice)).toContain("removed more than once")
    for (const result of [position, zero])
      expect(said(result)).toContain("expects a position counted from 1")
    expect(replacement.code).toBe(2)
    expect(said(replacement)).toContain("<position>=<new item>")
  })

  test("--requirement still replaces the list and --clear-requirements still clears it", async () => {
    const id = await create()

    const replaced = data(
      await agent("intent", "update", "--full", id, "--requirement=only", "--requirement=two"),
    )
    const cleared = data(await agent("intent", "update", "--full", id, "--clear-requirements"))

    expect(replaced["requirements"]).toEqual(["only", "two"])
    expect(cleared["requirements"]).toBeUndefined()
  })

  test("refuses item flags beside a flag that replaces or clears the list", async () => {
    const id = await create()

    for (const replacing of ["--requirement=x", "--clear-requirements"]) {
      const result = await agent("intent", "update", "--full", id, replacing, "--add-requirement=y")
      expect(result.code).toBe(2)
      expect(said(result)).toContain("replace the whole list")
    }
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

  test("refuses to edit assumptions an Intent does not have", async () => {
    const id = await create()

    const result = await agent("intent", "update", "--full", id, "--remove-assumption-at=1")

    expect(result.code).toBe(2)
    expect(said(result)).toContain("assumptions: position 1 is outside the list, which is empty")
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
  const flags: ReadonlyArray<readonly [string, string]> = [
    ["--slug=x", "slug"],
    ["--revision=3", "revision"],
    ["--state=Closed", "state"],
    ["--close-reason=done", "closeReason"],
    ["--created-at=2026-01-01T00:00:00.000Z", "createdAt"],
    ["--snooze=x", "snooze"],
    ["--parked=x", "parked"],
    ["--goal=x", "goal"],
    ["--baseline=x", "baseline"],
  ]

  for (const [flag, field] of flags)
    test(`${flag} is refused with its reason`, async () => {
      const id = await create()

      const result = await agent("intent", "update", "--full", id, "--objective=Changed", flag)

      expect(result.code).toBe(2)
      expect(said(result)).toContain(
        `${flag.split("=")[0]} cannot be edited: ${IMMUTABLE_INTENT_FIELDS[field as keyof typeof IMMUTABLE_INTENT_FIELDS]}`,
      )
      expect((await shown(id))["objective"]).toBe("Ship the parser")
    })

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

  test("the host protocol refuses the same fields with the same reasons", async () => {
    const id = await create()

    const result = await viaHost(["intent", "update", "--full", id], { slug: "x" })

    expect(result.code).toBe(2)
    expect(said(result)).toContain(`slug cannot be edited: ${IMMUTABLE_INTENT_FIELDS.slug}`)
  })
})

describe("updateIntent: single items", () => {
  const base = () => project([], [intent({ requirements: ["a", "b", "c"] })])
  const update = (input: Record<string, unknown>, from = base()) =>
    updateIntent(from, "intent-a", { material: false, ...input } as never)

  test("appends, removes by position or text, and replaces one requirement", () => {
    expect(ok(update({ editRequirements: { add: ["d"] } })).intent.requirements).toEqual([
      "a",
      "b",
      "c",
      "d",
    ])
    expect(ok(update({ editRequirements: { remove: [2] } })).intent.requirements).toEqual([
      "a",
      "c",
    ])
    expect(ok(update({ editRequirements: { remove: ["c"] } })).intent.requirements).toEqual([
      "a",
      "b",
    ])
    expect(
      ok(update({ editRequirements: { replace: [{ at: 1, with: "A" }] } })).intent.requirements,
    ).toEqual(["A", "b", "c"])
  })

  test("a material edit moves the revision like any material update", () => {
    const result = ok(update({ material: true, editRequirements: { add: ["d"] } }))
    expect(result.intent.revision).toBe(2)
  })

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
      goal: {},
      baseline: {},
    }
    for (const [field, reason] of Object.entries(IMMUTABLE_INTENT_FIELDS)) {
      const error = refused(update({ [field]: given[field] }))
      expect(error.message).toBe(`${field} cannot be edited: ${reason}`)
    }
  })

  test("a goal's assumptions are edited in place and an assumption edit is not material", () => {
    const withGoal = ok(
      update({ assumptions: ["x", "y"] }, project([assignment()], [intent()])),
    ).intent
    const result = ok(
      updateIntent(project([], [withGoal]), "intent-a", {
        material: false,
        editAssumptions: { remove: ["x"], add: ["z"] },
      } as never),
    ).intent
    expect(result.goal?.assumptions).toEqual(["y", "z"])
    expect(result.revision).toBe(1)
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
