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

import { recordedLaunch } from "../src/cli/agent-launch.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { readOutcome, readRoleTask } from "../src/cli/synonyms.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-dispatch-many-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-dispatch-many-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const env = () => ({ HOME: home, HOLYAGENT_WRITER_BUDGET: "8" })

const agent = (...argv: Array<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: folder,
        env: env(),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )

type Result = Awaited<ReturnType<typeof agent>>
const data = (output: Result): Record<string, unknown> => {
  expect(output.stderr).toBe("")
  expect(output.code).toBe(0)
  return decode(output.stdout) as Record<string, unknown>
}

const review = (objective: string) => ({
  roleTask: "Reviewer.code",
  objective,
  criteria: [{ text: `${objective} holds`, blocking: true, dimension: "behavior" }],
})
const writer = (objective: string, path: string) => ({
  roleTask: "Worker.implementation",
  objective,
  criteria: [{ text: `${objective} works`, blocking: true, dimension: "behavior" }],
  ownershipPaths: [path],
})

const list = async (name: string, items: ReadonlyArray<unknown>) => {
  const file = join(home, name)
  await Bun.write(file, JSON.stringify(items))
  return file
}

const state = async (id: string) =>
  (
    data(await agent("assignment", "show", id))["assignments"] as Array<Record<string, unknown>>
  )[0] ?? {}

const intent = async () => data(await agent("intent", "create", "--objective=Ship the parser"))

describe("assignment dispatch with several Assignments", () => {
  test("a file of drafts starts them all in one call, one launch each", async () => {
    await intent()
    const file = await list("drafts.json", [review("the parser"), review("the printer")])

    const started = data(await agent("assignment", "dispatch", `--file=${file}`))

    expect(started["dispatched"]).toBe(2)
    expect(started["failed"]).toBeUndefined()
    const launches = started["launches"] as Array<Record<string, unknown>>
    expect(launches.map(({ state }) => state)).toEqual(["Running", "Running"])
    for (const launch of launches) {
      expect(launch["agent"]).toBe("holyagent:default-reader")
      expect(String(launch["prompt"])).toContain(String(launch["id"]))
      expect((await state(String(launch["id"])))["state"]).toBe("Running")
    }
  })

  test("repeated --id starts Ready Assignments together, and one --id stays a single dispatch", async () => {
    await intent()
    const [one, two, three] = await Promise.all(
      ["a", "b", "c"].map(async (name) =>
        String(
          data(
            await agent(
              "assignment",
              "create",
              "--role-task=Reviewer.code",
              `--objective=Review ${name}`,
              `--criterion=blocking:behavior:${name} holds`,
            ),
          )["id"],
        ),
      ),
    )

    const several = data(await agent("assignment", "dispatch", `--id=${one}`, `--id=${two}`))
    const single = await agent("assignment", "dispatch", `--id=${three}`)

    expect(several["dispatched"]).toBe(2)
    expect((several["launches"] as Array<Record<string, unknown>>).map(({ id }) => id)).toEqual([
      one,
      two,
    ])
    expect(single.stdout).toContain(`id: ${three}`)
    expect(single.stdout).not.toContain("launches")
  })

  test("one that cannot start is reported and the others still start", async () => {
    await intent()
    const file = await list("writers.json", [
      writer("the parser", "src"),
      writer("the printer", "src"),
      review("the lexer"),
    ])

    const started = data(await agent("assignment", "dispatch", `--file=${file}`))

    expect(started["dispatched"]).toBe(2)
    expect(started["failed"]).toEqual([
      expect.objectContaining({ item: 2, tag: expect.any(String), message: expect.any(String) }),
    ])
  })

  test("a call where none can start fails as a single dispatch does", async () => {
    await intent()
    const file = await list("missing.json", [{ id: "assignment-zzzzzzzzz-zzzz" }])

    const refused = await agent("assignment", "dispatch", `--file=${file}`)

    expect(refused.code).not.toBe(0)
    expect(refused.stdout).toContain("UnknownRecord")
  })

  test("an item that is not a dispatch input leaves every item unstarted", async () => {
    await intent()
    const file = await list("bad.json", [review("the parser"), { roleTask: "Reviewer.code" }])

    const refused = await agent("assignment", "dispatch", `--file=${file}`)

    expect(refused.code).toBe(2)
    expect(refused.stdout).toContain("Dispatch item 2")
    expect(data(await agent("assignment", "list"))["assignments"]).toEqual([])
  })

  test("a file cannot be mixed with the flags of a draft", async () => {
    await intent()
    const file = await list("drafts.json", [review("the parser")])

    const refused = await agent("assignment", "dispatch", `--file=${file}`, "--objective=x")

    expect(refused.code).toBe(2)
    expect(refused.stdout).toContain("on its own")
  })
})

describe("synonyms", () => {
  test("a role given as the task alone is read as the one role that has it, with a hint", async () => {
    await intent()

    const made = data(
      await agent(
        "assignment",
        "create",
        "--role-task=implementation",
        "--objective=Build the printer",
        "--criterion=blocking:behavior:works",
        "--ownership-path=src",
      ),
    )

    expect(made["hints"]).toEqual(["--role-task implementation was read as Worker.implementation"])
    const shown = data(await agent("assignment", "show", String(made["id"]), "--full"))
    expect(shown["task"]).toBe("Worker.implementation")
  })

  test("a task two roles share is refused with the roles it could mean", async () => {
    await intent()

    const refused = await agent(
      "assignment",
      "create",
      "--role-task=visual",
      "--objective=Look at it",
      "--criterion=blocking:behavior:works",
    )

    expect(refused.code).toBe(2)
    expect(refused.stdout).toContain("Worker.visual and Reviewer.visual")
  })

  test("a word that means an outcome closes as it, and says how it was read", async () => {
    await intent()
    const created = data(
      await agent(
        "assignment",
        "create",
        "--role-task=Reviewer.code",
        "--objective=Review it",
        "--criterion=blocking:behavior:it holds",
      ),
    )
    const id = String(created["id"])
    data(await agent("assignment", "dispatch", `--id=${id}`))
    data(await agent("assignment", "record", id, "--agent=agent-close"))
    const report = join(home, "report.md")
    await Bun.write(report, "result: it holds\n")

    const closed = data(
      await agent("assignment", "close", id, "--outcome=accepted", `--report-file=${report}`),
    )

    expect(closed).toMatchObject({ id, state: "Succeeded", accepted: false })
    expect(String((closed["hints"] as Array<string>)[0])).toContain("--accept <rationale>")
  })

  test("a word that means no outcome is refused with the outcomes", async () => {
    await intent()
    const id = String(
      data(
        await agent(
          "assignment",
          "create",
          "--role-task=Reviewer.code",
          "--objective=Review it",
          "--criterion=blocking:behavior:it holds",
        ),
      )["id"],
    )

    const refused = await agent("assignment", "close", id, "--outcome=finished")

    expect(refused.code).toBe(2)
    for (const outcome of ["success", "failure", "errored", "interrupted", "stopped"])
      expect(refused.stdout).toContain(outcome)
  })

  test("the readings are the names, case aside, and the words that mean them", () => {
    expect(readOutcome("Success")).toEqual({ value: "success" })
    expect(readOutcome("cancelled")?.value).toBe("stopped")
    expect(readOutcome("failed")?.value).toBe("failure")
    expect(readOutcome("finished")).toBeUndefined()
    expect(readRoleTask("Implementation")?.value).toBe("Worker.implementation")
    expect(readRoleTask("worker.implementation")).toBeUndefined()
  })
})

describe("a launch the hook recorded", () => {
  test("needs no record step: recording the same agent writes the hook's note in, then changes nothing", async () => {
    await intent()
    const created = data(
      await agent(
        "assignment",
        "create",
        "--role-task=Reviewer.code",
        "--objective=Review it",
        "--criterion=blocking:behavior:it holds",
      ),
    )
    const id = String(created["id"])
    const started = data(await agent("assignment", "dispatch", `--id=${id}`))
    const note = await Effect.runPromise(
      recordedLaunch({
        prompt: String(started["prompt"]),
        type: "holyagent:heavy-reader",
        effort: "high",
        host: "claude",
        agentId: "agent-hook",
        cwd: folder,
        env: env(),
      }),
    )
    expect(note).toContain("recorded agent agent-hook")

    // The first call writes the note the hook left into the record, keeping its type and effort.
    const first = data(await agent("assignment", "record", id, "--agent=agent-hook"))
    expect(first["alreadyRecorded"]).toBeUndefined()
    expect(JSON.stringify(data(await agent("assignment", "show", id, "--full")))).toContain("heavy")

    const again = data(await agent("assignment", "record", id, "--agent=agent-hook"))

    expect(again).toMatchObject({
      id,
      state: "Running",
      agent: "agent-hook",
      alreadyRecorded: true,
    })
    const shown = data(await agent("assignment", "show", id, "--full"))
    expect(JSON.stringify(shown)).toContain("heavy")
  })

  test("a different agent is still recorded", async () => {
    await intent()
    const id = String(
      data(
        await agent(
          "assignment",
          "create",
          "--role-task=Reviewer.code",
          "--objective=Review it",
          "--criterion=blocking:behavior:it holds",
        ),
      )["id"],
    )
    data(await agent("assignment", "dispatch", `--id=${id}`))
    data(await agent("assignment", "record", id, "--agent=agent-one"))

    const moved = data(await agent("assignment", "record", id, "--agent=agent-two"))

    expect(moved).toMatchObject({ id, agent: "agent-two" })
    expect(moved["alreadyRecorded"]).toBeUndefined()
  })
})
