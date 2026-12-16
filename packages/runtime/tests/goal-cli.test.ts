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
    "--criterion=[metric|p95 -10%] p95 latency of /search drops",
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

  test("an addition without its why is refused by the domain with a clear error", async () => {
    const result = await agent("intent", "create", "--objective=x", "--addition=keep it small")
    expect(result.code).toBe(2)
    expect(result.stdout).toContain("AdditionWithoutWhy")
    expect(result.stdout).toContain("checkable or guardrail")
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
          { id: "c1", kind: "metric", threshold: "p95 -20%", text: "p95 drops 20%" },
          { id: "c3", source: "addition: guardrail" },
          { id: "c4", source: "user", text: "docs updated" },
        ],
      },
    })
  })

  test("a kind and threshold change alone keeps the text, and an edit that changes nothing is refused", async () => {
    await createGoal()
    const same = await agent(
      "intent",
      "update",
      "--full",
      "--edit-criterion=c1=[metric|p95 -10%]",
      "--edit-criterion=c2=no new test failures",
      "--material",
    )
    expect(same.code).toBe(2)
    expect(same.stdout).toContain("changes nothing")
    expect(data(await agent("intent", "show"))).toMatchObject({ revision: 1 })
    await agent("intent", "baseline", "--summary=p95 is 480ms", "--evidence=bench/before.txt")
    const edited = data(
      await agent(
        "intent",
        "update",
        "--full",
        "--edit-criterion=c1=[metric|p95 -20%]",
        "--material",
      ),
    )
    expect(edited).toMatchObject({
      revision: 2,
      goal: {
        criteria: [
          { id: "c1", kind: "metric", threshold: "p95 -20%", text: "p95 latency of /search drops" },
          { id: "c2" },
          { id: "c3" },
        ],
        baseline: "no baseline yet",
      },
    })
  })

  test("a criterion that looks like a kind prefix or an edit is stored verbatim and added", async () => {
    await agent("intent", "create", "--objective=x", "--criterion=check: all tests pass")
    const added = data(
      await agent("intent", "update", "--full", "--criterion=c1=keep this text", "--material"),
    )
    expect(added).toMatchObject({
      goal: {
        criteria: [
          { id: "c1", kind: "check", text: "check: all tests pass" },
          { id: "c2", kind: "check", text: "c1=keep this text" },
        ],
      },
    })
  })

  test("assumptions append without --material and an Intent id may be named", async () => {
    const created = data(await createGoal())
    const updated = data(
      await agent(
        "intent",
        "update",
        "--full",
        String(created["id"]),
        "--assumption=no cold starts",
      ),
    )
    expect(updated).toMatchObject({
      revision: 1,
      goal: { assumptions: ["the benchmark box is quiet", "no cold starts"] },
    })
  })

  test("baseline records once per revision and a material change clears it", async () => {
    await createGoal()
    const recorded = data(
      await agent(
        "intent",
        "baseline",
        "--summary=p95 is 480ms",
        "--evidence=bench/before.txt",
        "--sha=abc1234",
      ),
    )
    expect(recorded).toMatchObject({
      goal: {
        baseline: {
          rev: 1,
          summary: "p95 is 480ms",
          evidence: "bench/before.txt",
          sha: "abc1234",
        },
      },
    })
    const again = await agent("intent", "baseline", "--summary=again", "--evidence=x")
    expect(again.code).toBe(3)
    expect(again.stdout).toContain("BaselineAlreadyRecorded")
    expect(
      data(await agent("intent", "update", "--full", "--assumption=still quiet")),
    ).toMatchObject({
      goal: { baseline: { summary: "p95 is 480ms" } },
    })
    expect(data(await agent("status"))).toMatchObject({
      goal: { baseline: { summary: "p95 is 480ms" } },
    })

    await agent("intent", "update", "--full", "--remove-criterion=c3", "--material")
    expect(data(await agent("intent", "show"))).toMatchObject({
      goal: { baseline: "no baseline yet" },
    })
    expect(
      data(await agent("intent", "baseline", "--summary=p95 is 470ms", "--evidence=b2")),
    ).toMatchObject({ goal: { baseline: { rev: 2 } } })
  })

  test("baseline needs goal criteria", async () => {
    await agent("intent", "create", "--objective=plain")
    const result = await agent("intent", "baseline", "--summary=s", "--evidence=e")
    expect(result.code).toBe(3)
    expect(result.stdout).toContain("NoGoalCriteria")
  })

  test("status shows the criteria and the assumption count; show prints the assumptions", async () => {
    await createGoal()
    const status = data(await agent("status"))
    expect(status).toMatchObject({
      intents: [{ assumptions: 1 }],
      goal: {
        criteria: [{ id: "c1" }, { id: "c2" }, { id: "c3", source: "addition: guardrail" }],
        baseline: "no baseline yet",
      },
    })
    expect(status["goal"]).not.toHaveProperty("assumptions")
    expect(data(await agent("intent", "show"))).toMatchObject({
      goal: { assumptions: ["the benchmark box is quiet"] },
    })
  })

  test("an Intent without goal flags prints no goal", async () => {
    const view = data(await agent("intent", "create", "--objective=plain"))
    expect(view).not.toHaveProperty("goal")
    expect(data(await agent("status"))).not.toHaveProperty("goal")
  })

  test("the help documents the flags, the kind syntax and --serves", async () => {
    const help = (...path: Array<string>) =>
      agent(...path, "--help").then((result) => result.stdout)
    const create = await help("intent", "create")
    expect(create).toContain("--criterion")
    expect(create).toContain("--addition")
    expect(create).toContain("checkable|guardrail")
    expect(create).toContain("[metric|p95 -10%]")
    const update = await help("intent", "update")
    expect(update).toContain("--remove-criterion")
    expect(update).toContain("--edit-criterion")
    expect(update).toContain("--material")
    expect(await help("intent", "baseline")).toContain("--evidence")
    expect(await help("assignment", "create")).toContain("[--serves <ids>]")
    expect(await help("assignment", "dispatch")).toContain("[--serves <ids>]")
    expect(await help("intent", "baseline")).toContain("a new revision allows another")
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

  test("an Assignment draft names the criteria it serves, through flags and JSON", async () => {
    await createGoal()
    const flagged = data(
      await agent(
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        "--objective=Speed up search",
        "--criterion=blocking:behavior:parses",
        "--ownership-path=src/search.ts",
        "--serves=c1,c3",
      ),
    )
    expect(flagged["state"]).toBe("Ready")
    const shown = data(await agent("assignment", "show", String(flagged["id"]), "--full"))
    expect(shown["serves"]).toEqual(["c1", "c3"])
    const json = data(await hostCli(["assignment", "create"], draft({ serves: ["c2"] })))
    expect(json["state"]).toBe("Ready")
  })

  test("unknown ids and ids on an Intent with no goal are refused at creation", async () => {
    await createGoal()
    const unknown = await hostCli(["assignment", "create"], draft({ serves: ["c1", "c9"] }))
    expect(unknown.code).toBe(2)
    expect(unknown.stderr).toContain("UnknownCriterion")
    expect(unknown.stderr).toContain("c9")
    await agent("intent", "create", "--objective=plain")
    const none = await hostCli(["assignment", "create"], draft({ serves: ["c1"] }))
    expect(none.code).toBe(2)
    expect(none.stderr).toContain("UnknownCriterion")
    expect(none.stderr).toContain("it has none")
  })

  test("close --accept is refused naming a served criterion without support, and records nothing", async () => {
    await createGoal()
    const id = await dispatchAndRecord({ serves: ["c1", "c3"] })
    const refused = await close(id, evidence("parses: ran it", "tests: passed", "c1: p95 460ms"))
    expect(refused.code).toBe(3)
    expect(refused.stderr).toContain("InsufficientAcceptance")
    expect(refused.stderr).toContain('goal criterion c3 "bundle size stays flat"')
    expect(refused.stderr).not.toContain("goal criterion c1")
    expect(data(await hostCli(["assignment", "show", id, "--full"]))["state"]).toBe("Running")
  })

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
    const closed = await close(id, evidence("1: ran it", "c1: p95 460ms", "tests: passed"))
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

  test("an Assignment that serves none closes as before", async () => {
    await createGoal()
    const id = await dispatchAndRecord()
    const closed = await close(id, evidence("parses: ran it", "tests: passed"))
    expect(data(closed)).toMatchObject({ accepted: true })
    expect(data(await hostCli(["assignment", "show", id, "--full"]))).not.toHaveProperty("serves")
  })

  test("a criteria change makes a serving Assignment stale", async () => {
    await createGoal()
    const id = String(
      data(await hostCli(["assignment", "create"], draft({ serves: ["c1"] })))["id"],
    )
    await agent(
      "intent",
      "update",
      "--full",
      "--edit-criterion=c2=no test failures at all",
      "--material",
    )
    const dispatched = await hostCli(["assignment", "dispatch"], { id })
    expect(dispatched.code).toBe(3)
    expect(dispatched.stderr).toContain("StaleRevision")
  })

  test("the brief lists the criteria it serves", async () => {
    await createGoal()
    const dispatched = await hostCli(["assignment", "dispatch"], draft({ serves: ["c1"] }))
    const brief = await Bun.file(
      /at (\S+\.md) with/.exec(dispatched.stdout)?.[1] ?? "missing",
    ).text()
    expect(dispatched.stdout).toContain("state: Running")
    expect(brief).toContain("c1 [metric, p95 -10%] p95 latency of /search drops")
    expect(brief).toContain("<criterion id>: <support>")
  })
})

describe("goal flag parsing", () => {
  const input = (path: string, ...args: Array<string>) =>
    Effect.runSync(adaptAgentInput(path.split(" "), args))
  const invalid = (path: string, ...args: Array<string>) =>
    Effect.runSync(Effect.flip(adaptAgentInput(path.split(" "), args)))

  test("a criterion is a check unless its text starts with a marker; other text is verbatim", () => {
    expect(
      input(
        "intent create",
        "--objective=x",
        "--criterion=plain text",
        "--criterion=[metric|p95 -10%] latency",
        "--criterion=[rubric]reads well",
        "--criterion=check: all tests pass",
        "--criterion=Handles errors: network",
        "--criterion=metric(p95): not a marker",
        "--criterion=[unknown] kept as typed",
      ),
    ).toEqual({
      argv: [],
      input: {
        objective: "x",
        criteria: [
          { text: "plain text" },
          { text: "latency", kind: "metric", threshold: "p95 -10%" },
          { text: "reads well", kind: "rubric" },
          { text: "check: all tests pass" },
          { text: "Handles errors: network" },
          { text: "metric(p95): not a marker" },
          { text: "[unknown] kept as typed" },
        ],
      },
    })
  })

  test("an addition ends in its why, after any marker", () => {
    expect(
      input(
        "intent create",
        "--objective=x",
        "--addition=keep bundle small:guardrail",
        "--addition=[observation] logs stay quiet:checkable",
        "--addition=no why here",
      ),
    ).toMatchObject({
      input: {
        additions: [
          { text: "keep bundle small", why: "guardrail" },
          { text: "logs stay quiet", kind: "observation", why: "checkable" },
          { text: "no why here" },
        ],
      },
    })
  })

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

  test("refuses malformed goal flags", () => {
    expect(invalid("intent create", "--objective=x", "--criterion=[metric]")._tag).toBe("Usage")
    expect(invalid("intent create", "--objective=x", "--addition=[check]:guardrail")._tag).toBe(
      "Usage",
    )
    expect(invalid("intent create", "--objective=x", "--edit-criterion=c1=t")._tag).toBe("Usage")
    expect(invalid("intent update", "intent-a", "extra")._tag).toBe("Usage")
    expect(invalid("intent update", "--remove-criterion=bad")._tag).toBe("Usage")
    expect(invalid("intent update", "--edit-criterion=c1=")._tag).toBe("Usage")
    expect(invalid("intent update", "--edit-criterion=notanid=t")._tag).toBe("Usage")
    expect(invalid("intent baseline", "--evidence=e").message).toContain("Missing --summary")
    expect(invalid("intent baseline", "--summary=s").message).toContain("Missing --evidence")
    expect(
      invalid("intent baseline", "--summary=s", "--evidence=e", "--sha=a", "--sha=b").message,
    ).toContain("twice")
    expect(
      invalid(
        "assignment create",
        "--role-task=Worker.implementation",
        "--objective=o",
        "--criterion=blocking:tests:t",
        "--serves=c1,,c2",
      ).message,
    ).toContain("--serves")
  })

  test("--serves maps to the draft, comma-separated or repeated", () => {
    expect(
      input(
        "assignment create",
        "--role-task=Worker.implementation",
        "--objective=o",
        "--criterion=blocking:tests:t",
        "--ownership-path=src/a.ts",
        "--serves=c1,c3",
        "--serves=c4",
      ),
    ).toMatchObject({ input: { serves: ["c1", "c3", "c4"] } })
  })
})
