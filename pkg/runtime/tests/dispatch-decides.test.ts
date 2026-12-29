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

setDefaultTimeout(30_000)
afterAll(() => setDefaultTimeout(30_000))

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-decides-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-decides-home-")))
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
        env: { HOME: home, HOLYAGENT_TELEMETRY: "off" },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin" })),
      },
      "agent",
    ),
  )

type Result = Awaited<ReturnType<typeof agent>>

const parse = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf("\nprompt:\n")
  if (at === -1) return decode(result.stdout) as Record<string, unknown>
  return {
    ...(decode(result.stdout.slice(0, at + 1)) as Record<string, unknown>),
    prompt: result.stdout.slice(at + "\nprompt:\n".length).replace(/\n$/, ""),
  }
}

const createIntent = async () =>
  parse(await agent("intent", "create", "--objective=Ship the change"))

const briefOf = async (id: string) => {
  const path = join(folder, ".holyagent", "local", "briefs", `${id}.md`)
  return Bun.file(path).text()
}

const shown = async (id: string) => parse(await agent("assignment", "show", id, "--full"))

describe("assignment dispatch with decides", () => {
  test("moves a new Worker.implementation draft without decides to light Worker.mechanical", async () => {
    await createIntent()
    const dispatched = parse(
      await agent(
        "assignment",
        "dispatch",
        "--role-task=Worker.implementation",
        "--objective=Rename the helper",
        "--criterion=blocking:behavior:renamed everywhere",
        "--ownership-path=src/a.ts",
      ),
    )

    expect(dispatched).toMatchObject({
      state: "Running",
      agent: "holyagent:light-writer",
      model: "sonnet",
      effort: "low",
    })
    expect(String(dispatched["why"])).toContain("nothing to decide")
    expect(String(dispatched["why"])).toContain("light")
    expect(String(dispatched["why"])).toContain("--decides")

    const id = String(dispatched["id"])
    const record = await shown(id)
    expect(record["task"]).toBe("Worker.mechanical")
    expect(record["objective"]).toBe("Rename the helper")
    expect(record).not.toHaveProperty("decides")
    expect(await briefOf(id)).toStartWith("Role: Worker.mechanical (holyagent:light-writer).")
  })

  test("keeps Worker.implementation on default and appends decides to the brief", async () => {
    await createIntent()
    const dispatched = parse(
      await agent(
        "assignment",
        "dispatch",
        "--role-task=Worker.implementation",
        "--objective=Build the cache",
        "--decides=which eviction policy to use",
        "--criterion=blocking:behavior:bounds memory",
        "--ownership-path=src/cache.ts",
      ),
    )

    expect(dispatched).toMatchObject({
      state: "Running",
      agent: "holyagent:default-writer",
      model: "opus",
      effort: "low",
    })
    expect(dispatched).not.toHaveProperty("why")

    const id = String(dispatched["id"])
    const expected = "Build the cache\n\nLeft to you to decide: which eviction policy to use"
    const record = await shown(id)
    expect(record["task"]).toBe("Worker.implementation")
    expect(record["objective"]).toBe(expected)
    expect(record).not.toHaveProperty("decides")
    expect(await briefOf(id)).toContain(`Objective: ${expected}`)
  })

  test("handles decides in --file JSON drafts", async () => {
    await createIntent()
    const file = join(home, "drafts.json")
    await Bun.write(
      file,
      JSON.stringify([
        {
          roleTask: "Worker.implementation",
          objective: "Mechanical edit",
          criteria: [{ text: "done", blocking: true, dimension: "behavior" }],
          ownershipPaths: ["src/one.ts"],
        },
        {
          roleTask: "Worker.implementation",
          objective: "Judgment edit",
          decides: "the error message shape",
          criteria: [{ text: "done", blocking: true, dimension: "behavior" }],
          ownershipPaths: ["src/two.ts"],
        },
        {
          roleTask: "Reviewer.code",
          objective: "Review the API",
          decides: "whether the edge cases matter",
          criteria: [{ text: "reviewed", blocking: true, dimension: "behavior" }],
        },
      ]),
    )

    const result = parse(await agent("assignment", "dispatch", `--file=${file}`))
    expect(result["dispatched"]).toBe(3)
    const launches = result["launches"] as Array<Record<string, unknown>>

    expect(launches[0]).toMatchObject({ agent: "holyagent:light-writer", model: "sonnet" })
    expect(String(launches[0]?.["why"])).toContain("--decides")

    expect(launches[1]).toMatchObject({ agent: "holyagent:default-writer", model: "opus" })
    expect(launches[1]).not.toHaveProperty("why")
    expect(await briefOf(String(launches[1]?.["id"]))).toContain(
      "Objective: Judgment edit\n\nLeft to you to decide: the error message shape",
    )

    expect(launches[2]).toMatchObject({ agent: "holyagent:default-reader", model: "opus" })
    expect(launches[2]).not.toHaveProperty("why")
    expect(await briefOf(String(launches[2]?.["id"]))).toContain(
      "Objective: Review the API\n\nLeft to you to decide: whether the edge cases matter",
    )
  })

  test("keeps the given role on create, plan, and dispatch --id", async () => {
    await createIntent()
    const created = parse(
      await agent(
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        "--objective=Planned work",
        "--criterion=blocking:behavior:works",
        "--ownership-path=src/planned.ts",
      ),
    )
    const id = String(created["id"])
    expect((await shown(id))["task"]).toBe("Worker.implementation")

    const planned = parse(await agent("plan"))
    expect(planned["assignments"]).toEqual([id])

    const dispatched = parse(await agent("assignment", "dispatch", `--id=${id}`))
    expect(dispatched).toMatchObject({
      id,
      state: "Running",
      agent: "holyagent:default-writer",
      model: "opus",
      effort: "low",
    })
    expect(dispatched).not.toHaveProperty("why")
    expect((await shown(id))["task"]).toBe("Worker.implementation")
  })

  test("refuses decides on create, with --id, and when blank", async () => {
    await createIntent()
    const onCreate = await agent(
      "assignment",
      "create",
      "--role-task=Worker.implementation",
      "--objective=Work",
      "--decides=something",
      "--criterion=blocking:behavior:works",
      "--ownership-path=src/a.ts",
    )
    expect(onCreate.code).toBe(2)

    const created = parse(
      await agent(
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        "--objective=Work",
        "--criterion=blocking:behavior:works",
        "--ownership-path=src/a.ts",
      ),
    )
    const onId = await agent(
      "assignment",
      "dispatch",
      `--id=${String(created["id"])}`,
      "--decides=choice",
    )
    expect(onId.code).toBe(2)

    const blank = await agent(
      "assignment",
      "dispatch",
      "--role-task=Worker.implementation",
      "--objective=Work",
      "--decides=   ",
      "--criterion=blocking:behavior:works",
      "--ownership-path=src/b.ts",
    )
    expect(blank.code).toBe(2)
  })
})
