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

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-goal-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-goal-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (stdin?: string) => ({
  cwd: project,
  env: { HOME: home },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(stdin),
})

/** The structured agent CLI (`holyagent-cli`), flags only. */
const agent = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))
/** The host protocol (`holyagent`), JSON on stdin. */
const hostCli = (argv: ReadonlyArray<string>, stdin?: unknown) =>
  Effect.runPromise(
    run(
      argv,
      host(typeof stdin === "string" || stdin === undefined ? stdin : JSON.stringify(stdin)),
      "host",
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

const createGoal = () =>
  agent(
    "intent",
    "create",
    "--objective=Make search faster",
    "--criterion=[metric|p95 -10%|p95 -25%] p95 latency of /search drops",
    "--criterion=no new test failures",
    "--addition=bundle size stays flat:guardrail",
    "--assumption=the benchmark box is quiet",
  )

describe("intent flags on the agent surface", () => {
  test("create builds the goal and shows it", async () => {
    const view = data(await createGoal())
    expect(view).toMatchObject({
      revision: 1,
      goal: {
        criteria: [
          {
            id: "c1",
            source: "user",
            kind: "metric",
            threshold: "p95 -10%",
            stretch: "p95 -25%",
            text: "p95 latency of /search drops",
          },
          { id: "c2", source: "user", kind: "check", text: "no new test failures" },
          {
            id: "c3",
            source: "addition: guardrail",
            kind: "check",
            text: "bundle size stays flat",
          },
        ],
        assumptions: ["the benchmark box is quiet"],
        baseline: "no baseline yet",
      },
    })
  })

  test("update refuses criteria edits without --material, then applies them with it", async () => {
    await createGoal()
    const locked = await agent("intent", "update", "--full", "--edit-criterion=c1=p95 drops 20%")
    expect(locked.code).toBe(3)
    expect(locked.stdout).toContain("CriterionLocked")
    const removal = await agent("intent", "update", "--full", "--remove-criterion=c2")
    expect(removal.stdout).toContain("CriterionLocked")
    const unmarked = await agent("intent", "update", "--full", "--addition=docs updated:checkable")
    expect(unmarked.code).toBe(3)
    expect(unmarked.stdout).toContain("CriteriaChangeNotMaterial")

    const edited = data(
      await agent(
        "intent",
        "update",
        "--full",
        "--edit-criterion=c1=[metric|p95 -20%] p95 drops 20%",
        "--remove-criterion=c2",
        "--criterion=docs updated",
        "--material",
      ),
    )
    expect(edited).toMatchObject({
      revision: 2,
      goal: {
        criteria: [
          {
            id: "c1",
            kind: "metric",
            threshold: "p95 -20%",
            stretch: "p95 -25%",
            text: "p95 drops 20%",
          },
          { id: "c3", source: "addition: guardrail" },
          { id: "c4", source: "user", text: "docs updated" },
        ],
      },
    })
  })
})

describe("--serves and acceptance", () => {
  const evidence = (...lines: Array<string>) =>
    ["Done.", "", "evidence:", ...lines.map((line) => `- ${line}`)].join("\n")
  const draft = (over: Record<string, unknown> = {}) => ({
    roleTask: "Worker.implementation",
    objective: "Speed up search",
    criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
    evidence: ["tests"],
    ownershipPaths: ["src/search.ts"],
    ...over,
  })
  const dispatchAndRecord = async (over: Record<string, unknown> = {}) => {
    const id = String(data(await hostCli(["assignment", "dispatch"], draft(over)))["id"])
    data(await hostCli(["assignment", "record", id, "--agent", "agent-1"]))
    return id
  }
  const close = (id: string, report: string) =>
    hostCli(["assignment", "close", id, "--outcome", "success", "--accept", "checked"], report)

  test("close --accept is allowed by id or by text, ignoring case, spacing and trailing punctuation", async () => {
    await createGoal()
    const id = await dispatchAndRecord({ serves: ["c1", "c3"] })
    const closed = await close(
      id,
      evidence(
        "Parses: ran it",
        "tests: passed",
        "C1: p95 460ms",
        "Bundle   Size stays flat.: 1.02MB, unchanged",
      ),
    )
    expect(data(closed)).toMatchObject({ state: "Succeeded", accepted: true })
    expect(data(await hostCli(["assignment", "show", id, "--full"]))).toMatchObject({
      serves: ["c1", "c3"],
      acceptance: {
        goal: [
          { criterion: "c1", support: "p95 460ms" },
          { criterion: "c3", support: "1.02MB, unchanged" },
        ],
      },
    })
  })

  test("c1 stays the goal criterion while 1 names the first Assignment criterion", async () => {
    await createGoal()
    const id = await dispatchAndRecord({ serves: ["c1"] })
    const only = await close(id, evidence("1: ran it", "tests: passed"))
    expect(only.code).toBe(3)
    expect(only.stderr).toContain('goal criterion c1 "p95 latency of /search drops"')
    expect(only.stderr).not.toContain('criterion "parses"')
    const closed = await close(
      id,
      evidence("1: ran it", "goal criterion c1: p95 460ms", "tests: passed"),
    )
    expect(data(closed)).toMatchObject({ accepted: true })
    expect(data(await hostCli(["assignment", "show", id, "--full"]))).toMatchObject({
      acceptance: {
        criteria: [{ criterion: "parses", support: "ran it" }],
        goal: [{ criterion: "c1", support: "p95 460ms" }],
      },
    })
  })

  test("a line for text an Assignment criterion shares with a served goal criterion supports only the Assignment criterion", async () => {
    await createGoal()
    const same = {
      serves: ["c2"],
      criteria: [{ text: "No new test failures", blocking: true, dimension: "behavior" }],
    }
    const id = await dispatchAndRecord(same)
    const refused = await close(
      id,
      evidence("no new test failures: bun test passed", "tests: passed"),
    )
    expect(refused.code).toBe(3)
    expect(refused.stderr).toContain('goal criterion c2 "no new test failures"')
    expect(refused.stderr).not.toContain('criterion "No new test failures"')
    const closed = await close(
      id,
      evidence("no new test failures: bun test passed", "c2: p95 unchanged", "tests: passed"),
    )
    expect(data(closed)).toMatchObject({ accepted: true })
    expect(data(await hostCli(["assignment", "show", id, "--full"]))).toMatchObject({
      acceptance: {
        criteria: [{ criterion: "No new test failures", support: "bun test passed" }],
        goal: [{ criterion: "c2", support: "p95 unchanged" }],
      },
    })
  })
})

describe("goal flag parsing", () => {
  const input = (path: string, ...args: Array<string>) =>
    Effect.runSync(adaptAgentInput(path.split(" "), args))
  test("update takes edits with --edit-criterion, always adds with --criterion, and keeps the id and --material", () => {
    expect(
      input(
        "intent update",
        "intent-abc",
        "--edit-criterion=c1=new text",
        "--edit-criterion=c2=[metric|<5ms] faster",
        "--edit-criterion=c4=[rubric]",
        "--criterion=c9=brand new",
        "--remove-criterion=c3",
        "--assumption=a",
        "--material",
      ),
    ).toEqual({
      argv: ["intent-abc", "--material"],
      input: {
        criteria: [{ text: "c9=brand new" }],
        editCriteria: [
          { id: "c1", text: "new text" },
          { id: "c2", text: "faster", kind: "metric", threshold: "<5ms" },
          { id: "c4", kind: "rubric" },
        ],
        removeCriteria: ["c3"],
        assumptions: ["a"],
      },
    })
  })
})
