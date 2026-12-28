import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdir, mkdtemp, realpath, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { dispatchedAssignment } from "@holyagent/core/api/report.ts"
import { fromGitPath } from "@holyagent/core/domain/paths.ts"
import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect } from "effect"

import { parseArgs, readFlags } from "../src/cli/args.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { shownVersion } from "../src/cli/version.ts"
import { cliBundle } from "./run-cli.ts"

const BUNDLE = await cliBundle()

// A test that makes a repository and a state worktree runs a dozen git processes, and process
// creation on Windows is slow enough on the CI runner (2.7 seconds for one such test, a stall of 5
// for another) to pass Bun's 5 second default; a slow test there is not a hung one. Linux and macOS
// keep the default.
// Git-heavy tests run close to the 5 second default on the macOS runner too; slow is not hung.
setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  // The real path: on Windows the temporary folder is named by its 8.3 short form (`RUNNER~1`), and
  // git and the CLI report the long form, so a path built from the short one would never match.
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-home-")))
})
afterEach(() =>
  Promise.all([
    // A git process or a scanner can still hold a file of the folder when the test ends (EBUSY on
    // Windows), so the removal retries, as in stdin.test.ts.
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

/** Runs one command line in-process against the temp project, with stdin as JSON when given. */
const cli = (argv: ReadonlyArray<string>, stdin?: unknown, env: Record<string, string> = {}) =>
  Effect.runPromise(
    run(argv, {
      cwd: project,
      env: { HOME: home, ...env },
      stdin:
        stdin === undefined
          ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
          : Effect.succeed(typeof stdin === "string" ? stdin : JSON.stringify(stdin)),
    }),
  )

type Result = Awaited<ReturnType<typeof cli>>

const TRAILER = "\nprompt:\n"

/** The TOON a successful command printed, decoded; a `prompt:` trailer is added as `prompt`. */
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf(TRAILER)
  if (at === -1) return decode(result.stdout) as Record<string, unknown>
  return {
    ...(decode(result.stdout.slice(0, at + 1)) as Record<string, unknown>),
    prompt: result.stdout.slice(at + TRAILER.length).replace(/\n$/, ""),
  }
}

/** The path of the brief file a dispatch prompt names. */
const briefPathOf = (prompt: string): string => /at (\S+\.md) with/.exec(prompt)?.[1] ?? ""

const writer = (over: Record<string, unknown> = {}) => ({
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  evidence: ["tests"],
  ownershipPaths: ["src/parser.ts"],
  ...over,
})

const reviewer = (roleTask: string, over: Record<string, unknown> = {}) => ({
  roleTask,
  objective: `Review the parser (${roleTask})`,
  criteria: [{ text: "sound", blocking: true, dimension: "behavior" }],
  ...over,
})

/** A specialist's report: prose, then the evidence block `close --accept` reads. */
const report = (...evidence: ReadonlyArray<string>) =>
  [
    "Built the parser.",
    "It handles nested input.",
    "",
    "evidence:",
    ...evidence.map((l) => `- ${l}`),
  ].join("\n")

const FULL_REPORT = report("parses: ran the parser", "tests: bun test passed")

const createIntent = async () =>
  String(data(await cli(["intent", "create"], { objective: "Parse everything" })).id)

/** Dispatch, record and close one Assignment; returns its id. */
const runToClose = async (draft: object, agent: string, accept = false) => {
  const id = String(data(await cli(["assignment", "dispatch"], draft)).id)
  data(await cli(["assignment", "record", id, "--agent", agent]))
  data(
    await cli(
      [
        "assignment",
        "close",
        id,
        "--outcome",
        "success",
        ...(accept ? ["--accept", "checked"] : []),
      ],
      FULL_REPORT,
    ),
  )
  return id
}

describe("lifecycle", () => {
  test("an Assignment runs from draft to accepted in three calls after the Intent exists", async () => {
    const intentId = await createIntent()

    const dispatched = data(await cli(["assignment", "dispatch"], writer()))
    expect(dispatched).toMatchObject({
      state: "Running",
      agent: "holyagent:default-writer",
      model: "opus",
      effort: "low",
    })
    const id = String(dispatched.id)

    expect(data(await cli(["assignment", "record", id, "--agent", "agent-1"]))).toMatchObject({
      id,
      state: "Running",
      agent: "agent-1",
    })

    expect(
      data(
        await cli(
          ["assignment", "close", id, "--outcome", "success", "--accept", "checked"],
          FULL_REPORT,
        ),
      ),
    ).toMatchObject({ id, state: "Succeeded", accepted: true })

    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      intent: intentId,
      state: "Succeeded",
      agent: "agent-1",
      result: FULL_REPORT,
      acceptance: { revision: 1, rationale: "checked" },
    })
    expect(data(await cli(["status"]))).not.toHaveProperty("running")
  })

  test("a failed launch rolls the Assignment back to Ready, and it can be dispatched by id", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer())).id)

    expect(data(await cli(["assignment", "record", id, "--failed"]))).toMatchObject({
      id,
      state: "Ready",
    })
    expect(data(await cli(["assignment", "dispatch"], { id }))).toMatchObject({
      id,
      state: "Running",
    })
  })

  test("reconcile lists Running Assignments and closing one as interrupted cancels it", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer())).id)
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))

    expect(data(await cli(["reconcile"]))).toMatchObject({ running: [{ id, agent: "agent-1" }] })
    expect(
      data(await cli(["assignment", "close", id, "--outcome", "interrupted"], "agent lost")),
    ).toMatchObject({ state: "Cancelled", accepted: false })
    expect(data(await cli(["reconcile"]))).toEqual({ running: [] })
  })

  test("create --id-only prints the bare id, which a later call takes by name", async () => {
    await createIntent()
    const created = await cli(["assignment", "create", "--id-only"], reviewer("Reviewer.code"))

    expect(created.code).toBe(0)
    expect(created.stderr).toBe("")
    expect(created.stdout).toMatch(/^assignment-[a-z0-9-]+\n$/)
    const id = created.stdout.trim()
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      id,
      state: "Ready",
    })
    // Without the flag the result stays the TOON record.
    expect(data(await cli(["assignment", "create"], reviewer("Reviewer.code")))).toMatchObject({
      state: "Ready",
    })
  })

  test("direct work is created, started, closed and accepted with no agent", async () => {
    await createIntent()
    const id = String(
      data(await cli(["assignment", "create"], writer({ ownershipPaths: ["."] }))).id,
    )

    expect(data(await cli(["assignment", "start", id]))).toEqual({
      id,
      state: "Running",
      agent: "direct",
    })
    expect(data(await cli(["reconcile"]))).toMatchObject({
      running: [{ id, agent: "direct" }],
    })
    // The whole tree owned by the Running work blocks any other writer of the work tree.
    const blocked = await cli(["assignment", "dispatch"], writer())
    expect(blocked.code).toBe(3)
    expect(blocked.stderr).toContain("OwnershipConflict")
    // Nor can a launch be recorded for it.
    expect((await cli(["assignment", "record", id, "--agent", "agent-1"])).code).toBe(3)

    const gap = await cli(
      ["assignment", "close", id, "--outcome", "success", "--accept", "ok"],
      report("parses: ran the parser"),
    )
    expect(gap.code).toBe(3)
    expect(gap.stderr).toContain("error: InsufficientAcceptance:")
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      state: "Running",
    })

    expect(
      data(
        await cli(
          ["assignment", "close", id, "--outcome", "success", "--accept", "ok"],
          FULL_REPORT,
        ),
      ),
    ).toMatchObject({ id, state: "Succeeded", accepted: true })
    expect(data(await cli(["status"]))).not.toHaveProperty("running")
  })
})

describe("workflow runs", () => {
  const dispatchWriter = async () =>
    String(data(await cli(["assignment", "dispatch"], writer())).id)

  test("closes from the JSON report a workflow returned, evidence included", async () => {
    await createIntent()
    const id = await dispatchWriter()
    data(await cli(["assignment", "record", id, "--agent", `workflow:run-1/${id}`]))
    const json = {
      status: "done",
      changed_paths: ["src/parser.ts"],
      checks: [{ command: "bun test", exit: 0 }],
      blockers: [],
      notes: ["none"],
      evidence: [
        { key: "parses", support: "ran the parser" },
        { key: "tests", support: "bun test passed" },
      ],
    }
    expect(
      data(
        await cli(
          ["assignment", "close", id, "--outcome", "success", "--accept", "ok", "--report-json"],
          json,
        ),
      ),
    ).toMatchObject({ state: "Succeeded", accepted: true })
    const stored = data(await cli(["assignment", "show", id, "--full"]))
    expect(stored.result).toBe(
      [
        "status: done",
        "changed:",
        "- src/parser.ts",
        "checks:",
        "- bun test -> exit 0",
        "notes:",
        "- none",
        "evidence:",
        "- parses: ran the parser",
        "- tests: bun test passed",
      ].join("\n"),
    )
  })

  test("refuses --accept for a report whose status is not done, and closes nothing", async () => {
    await createIntent()
    const id = await dispatchWriter()
    data(await cli(["assignment", "record", id, "--agent", `workflow:run-1/${id}`]))
    const partial = {
      status: "partial",
      changed_paths: [],
      checks: [],
      blockers: ["no access"],
      notes: [],
      evidence: [
        { key: "parses", support: "ran the parser" },
        { key: "tests", support: "bun test passed" },
      ],
    }
    const refused = await cli(
      ["assignment", "close", id, "--outcome", "success", "--accept", "ok", "--report-json"],
      partial,
    )
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("status done")
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      state: "Running",
    })
    // Without --accept the root still records the partial report.
    expect(
      data(
        await cli(["assignment", "close", id, "--outcome", "success", "--report-json"], partial),
      ),
    ).toMatchObject({ state: "Succeeded", accepted: false })
  })
})

describe("report and prompt", () => {
  const dispatchWriter = async () =>
    String(data(await cli(["assignment", "dispatch"], writer())).id)
  const closeWith = async (id: string, stdin: string, ...flags: Array<string>) => {
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))
    return cli(["assignment", "close", id, "--outcome", "success", ...flags], stdin)
  }

  test("refuses an evidence block that misses a label, naming it, and closes nothing", async () => {
    await createIntent()
    const id = await dispatchWriter()
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))
    const accept = ["assignment", "close", id, "--outcome", "success", "--accept", "ok"]

    const refused = await cli(accept, report("parses: ran it"))
    expect(refused.code).toBe(3)
    expect(refused.stderr).toContain("error: InsufficientAcceptance:")
    expect(refused.stderr).toContain(
      `holyagent-cli assignment close ${id} --outcome success --report-file <path> --accept <rationale>`,
    )
    expect(refused.stderr).toContain(
      `holyagent-cli assignment accept ${id} --rationale <text> --report-file <path>`,
    )
    expect(refused.stderr).toContain("with the corrected report")
    expect(refused.stderr).toContain('evidence label "tests"')
    expect(refused.stderr).not.toContain('criterion "parses"')
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      state: "Running",
    })

    const withoutBlock = await cli(accept, "all done, trust me")
    expect(withoutBlock.stderr).toContain('criterion "parses", evidence label "tests"')
  })

  test("a Succeeded Assignment whose report lacks the evidence block takes a corrected report by close again", async () => {
    await createIntent()
    const id = await dispatchWriter()
    expect(data(await closeWith(id, "all done, trust me"))).toMatchObject({ accepted: false })
    // The stored report cannot be accepted, and the hint names a command that works.
    const gap = await cli(["assignment", "accept", id, "--rationale", "reviewed"])
    expect(gap.code).toBe(3)
    expect(gap.stderr).toContain("error: InsufficientAcceptance:")
    expect(gap.stderr).toContain(
      `assignment close ${id} --outcome success --report-file <path> --accept`,
    )
    expect(gap.stderr).toContain(`assignment accept ${id} --rationale <text> --report-file <path>`)
    // A corrected report still short of the evidence stores nothing.
    const still = await cli(
      ["assignment", "close", id, "--outcome", "success", "--accept", "ok"],
      report("parses: ran it"),
    )
    expect(still.code).toBe(3)
    expect(data(await cli(["assignment", "show", id, "--full"])).result).toBe("all done, trust me")

    expect(
      data(
        await cli(
          ["assignment", "close", id, "--outcome", "success", "--accept", "ok"],
          FULL_REPORT,
        ),
      ),
    ).toMatchObject({ id, state: "Succeeded", accepted: true })
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      result: FULL_REPORT,
    })
    // An accepted Assignment is final: closing it again is refused.
    const again = await cli(["assignment", "close", id, "--outcome", "success"], FULL_REPORT)
    expect(again.code).toBe(3)
    expect(again.stderr).toContain("error: InvalidTransition:")
  })

  test("the prompt's first line names its Assignment, and nothing else is taken for a dispatch", async () => {
    await createIntent()
    const dispatched = data(await cli(["assignment", "dispatch"], writer()))
    const prompt = String(dispatched.prompt)
    expect(dispatchedAssignment(prompt)).toBe(String(dispatched.id))
    expect(dispatchedAssignment(`${prompt}\nExtra`)).toBe(String(dispatched.id))
    for (const other of [
      "Fix the bug",
      `Please run\n${prompt}`,
      `Role: x. Assignment: ${String(dispatched.id)}.`,
      prompt.replace("Assignment: assignment-", "Assignment: intent-"),
      "",
    ])
      expect(dispatchedAssignment(other)).toBeUndefined()
  })

  test("dispatch writes the Assignment to a brief file and prints a short prompt that names it", async () => {
    await createIntent()
    const draft = writer({ scope: ["the parser"], constraints: ["no deps"] })
    const raw = await cli(["assignment", "dispatch"], draft)
    const spawn = data(raw)
    const prompt = String(spawn.prompt)
    // The output names the checkout the brief sends the specialist to: the one dispatch ran in.
    expect(spawn.workTree).toBe(project)
    // The fields come first, then `prompt:` alone on its line, then the short prompt verbatim.
    const [fields = "", trailer = ""] = raw.stdout.split(TRAILER)
    expect(fields).not.toContain("Role:")
    expect(trailer).toBe(`${prompt}\n`)
    expect(trailer).toStartWith("Role: Worker.implementation (holyagent:default-writer)")
    expect(trailer).not.toContain("\\n")
    expect(prompt.split("\n")).toHaveLength(2)
    expect(prompt).toContain("Read tool")
    // The path and the brief's role are each named once.
    expect(prompt.split("full task")).toHaveLength(2)
    expect(prompt.split("briefs")).toHaveLength(2)
    // The brief text is not printed.
    for (const text of ["Objective:", "Build the parser", "Acceptance criteria", "no deps"])
      expect(raw.stdout).not.toContain(text)

    const path = briefPathOf(prompt)
    expect(path).toBe(join(project, ".holyagent", "local", "briefs", `${String(spawn.id)}.md`))
    const brief = await Bun.file(path).text()
    const order = [
      "Role: Worker.implementation",
      "Objective: Build the parser",
      `Work tree: ${project}`,
      "Scope:\n- the parser",
      "Constraints:\n- no deps",
      `Ownership paths (write only here):\n- ${join(project, "src", "parser.ts")}`,
      "Standing rule: ",
      "Acceptance criteria:\n1. [blocking] parses (behavior)",
      "Required evidence:\n- tests",
      "End your report with an `evidence:` line",
    ].map((part) => brief.indexOf(part))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual(order.toSorted((a, b) => a - b))

    const first = String(spawn.id)
    await closeWith(first, FULL_REPORT, "--accept", "ok")
    const followUp = writer({ objective: "Fix the parser", followUpOf: first })
    const nextRaw = await cli(["assignment", "dispatch"], followUp)
    expect(nextRaw.stdout.indexOf("agent: ")).toBeLessThan(nextRaw.stdout.indexOf(TRAILER))
    const next = data(nextRaw)
    expect(next).toMatchObject({ agent: "holyagent:default-writer", workTree: project })
    expect(next).not.toHaveProperty("continue")
    expect(nextRaw.stdout).not.toContain("Fix the parser")
    expect(String(next.prompt)).toContain("Read tool")
    const nextBrief = await Bun.file(briefPathOf(String(next.prompt))).text()
    expect(nextBrief).toContain("Objective: Fix the parser")
    expect(nextBrief).toContain("End your report with an `evidence:` line")
  })

  test("a brief that cannot be written leaves the Assignment Ready, and a later dispatch works", async () => {
    await createIntent()
    const created = String(data(await cli(["assignment", "create"], writer())).id)
    // A file where the brief folder belongs makes the write fail after the dispatch was decided.
    const folder = join(project, ".holyagent", "local", "briefs")
    await mkdir(join(project, ".holyagent", "local"), { recursive: true })
    await Bun.write(folder, "not a folder")

    const refused = await cli(["assignment", "dispatch"], { id: created })
    expect(refused.code).toBe(4)
    expect(refused.stderr).toContain("error:")
    const shown = data(await cli(["assignment", "show", created]))
    expect(shown).toMatchObject({ assignments: [{ id: created, state: "Ready" }] })

    await rm(folder)
    const dispatched = data(await cli(["assignment", "dispatch"], { id: created }))
    expect(dispatched).toMatchObject({ id: created, state: "Running" })
    expect(await Bun.file(briefPathOf(String(dispatched.prompt))).exists()).toBe(true)
  })

  test("in a repository the brief lives in the git common directory, outside every work tree", async () => {
    await $`git init -q -b main`.cwd(project).quiet()
    await $`git config holyagent.stateMode branch`.cwd(project).quiet()
    await $`git -c user.name=Octo -c user.email=octo@example.com commit -q --allow-empty -m seed`
      .cwd(project)
      .quiet()
    await createIntent()
    const dispatched = data(await cli(["assignment", "dispatch"], writer()))
    const path = briefPathOf(String(dispatched.prompt))
    expect(path).toBe(join(project, ".git", "holyagent", "briefs", `${String(dispatched.id)}.md`))
    expect(await Bun.file(path).text()).toContain("Objective: Build the parser")
    // Neither the work tree nor the state worktree holds it, so no commit can carry it.
    expect((await $`git status --porcelain`.cwd(project).quiet().text()).trim()).toBe("")
    expect(await $`git ls-files`.cwd(project).quiet().text()).not.toContain("briefs")
    expect(
      await $`git ls-tree -r --name-only holyagent/state`.cwd(project).quiet().text(),
    ).not.toContain("briefs")
  })
})

describe("close without a report, and report matching", () => {
  const running = async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer())).id)
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))
    return id
  }

  test("a lost or stopped specialist closes with empty stdin, keeping which outcome it was", async () => {
    const id = await running()
    expect(data(await cli(["assignment", "close", id, "--outcome", "interrupted"]))).toMatchObject({
      state: "Cancelled",
    })
    expect(data(await cli(["assignment", "show", id, "--full"]))).toMatchObject({
      result: "interrupted",
    })

    const other = String(
      data(await cli(["assignment", "dispatch"], writer({ objective: "Second" }))).id,
    )
    data(await cli(["assignment", "close", other, "--outcome", "stopped"], "user pressed stop"))
    expect(data(await cli(["assignment", "show", other, "--full"]))).toMatchObject({
      state: "Cancelled",
      result: "stopped: user pressed stop",
    })
  })
})

describe("command line", () => {
  test("help is --help as a word, for the top level, a group and a command", async () => {
    for (const [word, flag] of [
      [["help"], ["--help"]],
      [
        ["help", "assignment"],
        ["assignment", "--help"],
      ],
      [
        ["help", "assignment", "close"],
        ["assignment", "close", "--help"],
      ],
      [
        ["help", "plan"],
        ["plan", "--help"],
      ],
    ] as const) {
      const words = await cli(word)
      expect(words.code).toBe(0)
      expect(words).toEqual(await cli(flag))
    }
    expect((await cli(["help", "nothing"])).code).toBe(2)
  })

  test("a group's help leaves the notes to each command's own help", async () => {
    const agent = (argv: ReadonlyArray<string>) =>
      Effect.runPromise(
        run(
          argv,
          {
            cwd: project,
            env: { HOME: home, HOLYAGENT_HOST: "claude" },
            stdin: Effect.fail(new StdinMissing({ reason: "unused" })),
          },
          "agent",
        ),
      )
    const intentGroup = data(await agent(["intent", "--help"])) as {
      commands: Array<Record<string, unknown>>
    }
    expect(intentGroup.commands.length).toBeGreaterThan(1)
    for (const command of intentGroup.commands) expect(command).not.toHaveProperty("notes")

    const renderGroup = data(await agent(["render", "--help"])) as {
      commands: Array<Record<string, unknown>>
    }
    expect(renderGroup.commands).toHaveLength(1)
    expect(renderGroup.commands[0]).not.toHaveProperty("notes")

    const renderDetect = data(await agent(["render", "detect", "--help"])) as {
      commands: Array<Record<string, unknown>>
    }
    expect(renderDetect.commands[0]).toHaveProperty("notes")
  })
})

describe("plan", () => {
  const readyPair = async () => {
    await createIntent()
    const ids = []
    for (const task of ["Reviewer.code", "Reviewer.security"])
      ids.push(String(data(await cli(["assignment", "create"], reviewer(task))).id))
    return ids
  }

  test("two independent Ready reviews run as a workflow when workflows are available", async () => {
    const ids = await readyPair()
    const plan = data(await cli(["plan"]))
    expect(plan).toMatchObject({
      action: "workflow",
      assignments: ids,
      fallback: { action: "subagent", assignments: ids, parallel: true },
    })
    // The root writes the script itself, so the plan names no prebuilt workflow.
    expect(plan).not.toHaveProperty("workflow")
  })

  test("without workflows the same set runs as parallel subagents", async () => {
    const ids = await readyPair()
    const disabled = data(await cli(["plan"], undefined, { CLAUDE_CODE_DISABLE_WORKFLOWS: "1" }))
    expect(disabled).toMatchObject({
      action: "subagent",
      assignments: ids,
      parallel: true,
      reason: "the Workflow tool is disabled or unavailable",
    })
    expect(disabled).not.toHaveProperty("fallback")

    await mkdir(join(project, ".claude"))
    await Bun.write(join(project, ".claude", "settings.local.json"), '{"enableWorkflows": false}')
    expect(data(await cli(["plan"]))).toMatchObject({ action: "subagent", assignments: ids })
  })
})

describe("status", () => {
  test("lists the Running and unaccepted Assignments of the Intent in use only, and counts the others'", async () => {
    const first = await createIntent()
    const firstRunning = String(data(await cli(["assignment", "dispatch"], writer())).id)
    const firstDone = await runToClose(writer({ ownershipPaths: ["src/b.ts"] }), "agent-2")
    const second = String(data(await cli(["intent", "create"], { objective: "Other" })).id)
    const secondRunning = String(
      data(await cli(["assignment", "dispatch"], writer({ ownershipPaths: ["src/c.ts"] }))).id,
    )
    const secondDone = await runToClose(writer({ ownershipPaths: ["src/d.ts"] }), "agent-3")
    await runToClose(writer({ ownershipPaths: ["src/e.ts"] }), "agent-4", true)

    // The second Intent is in use: its rows are listed and the first one gets counts.
    const inSecond = data(await cli(["status"])) as {
      inUse: string
      intents: Array<Record<string, unknown>>
      running: Array<{ id: string }>
      unaccepted: Array<{ id: string }>
    }
    expect(inSecond.inUse).toBe(second)
    expect(inSecond.running.map((row) => row.id)).toEqual([secondRunning])
    expect(inSecond.unaccepted.map((row) => row.id)).toEqual([secondDone])
    expect(inSecond.intents.find((row) => row.id === first)).toMatchObject({
      running: 1,
      unaccepted: 1,
    })
    expect(inSecond.intents.find((row) => row.id === second)).not.toHaveProperty("running")
    const text = (await cli(["status"])).stdout
    expect(text).not.toContain(firstRunning)
    expect(text).not.toContain(firstDone)

    data(await cli(["intent", "use", first]))
    const inFirst = data(await cli(["status"])) as typeof inSecond
    expect(inFirst.running.map((row) => row.id)).toEqual([firstRunning])
    expect(inFirst.unaccepted.map((row) => row.id)).toEqual([firstDone])
    expect(inFirst.intents.find((row) => row.id === second)).toMatchObject({
      running: 1,
      unaccepted: 1,
    })
  })

  test("only open Intents are read, so closed history is never loaded", async () => {
    const closed = await createIntent()
    data(await cli(["intent", "close", "--reason", "shipped"]))
    const folder = join(
      project,
      ".holyagent",
      "intents",
      `parse-everything-${closed}`,
      "assignments",
    )
    await mkdir(folder, { recursive: true })
    await Bun.write(join(folder, "broken.json"), "{")

    expect((await cli(["status"])).stdout).toBe("intents: []\n")
    expect((await cli(["assignment", "list", "--all"])).code).toBe(4)
  })

  test("work of an older revision shows until it is stopped or carried forward", async () => {
    const id = await createIntent()
    const readyId = String(
      data(await cli(["assignment", "create"], writer({ ownershipPaths: ["src/ready.ts"] }))).id,
    )
    const doneId = await runToClose(writer({ ownershipPaths: ["src/done.ts"] }), "agent-2")
    data(await cli(["intent", "update", id, "--material"], { objective: "Changed scope" }))

    const status = data(await cli(["status"])) as {
      staleReady?: Array<{ id: string; rev: number }>
      next?: string
    }
    expect(status.staleReady).toMatchObject([{ id: readyId, rev: 1 }])

    const reconciled = data(await cli(["reconcile"])) as {
      staleReady?: Array<{ id: string; rev: number; liveRev: number; intent: string }>
      next?: string
    }
    expect(reconciled.staleReady).toMatchObject([{ id: readyId, rev: 1, liveRev: 2, intent: id }])

    const acceptRefused = await cli(["assignment", "accept", doneId, "--rationale", "still holds"])
    expect(acceptRefused.code).toBe(3)

    const accepted = await cli([
      "assignment",
      "accept",
      doneId,
      "--carry-forward",
      "--rationale",
      "still holds",
    ])
    expect(accepted.code).toBe(0)

    data(await cli(["assignment", "close", readyId, "--outcome", "stopped"], "stale"))
    expect(data(await cli(["reconcile"]))).toEqual({ running: [] })
    expect(data(await cli(["status"]))).not.toHaveProperty("staleReady")
  })
})

describe("Intent in use", () => {
  test("with several open and none in use, a command that needs one lists them", async () => {
    const first = await createIntent()
    const second = String(data(await cli(["intent", "create"], { objective: "Other" })).id)
    expect(data(await cli(["intent", "show"]))).toMatchObject({ id: second })

    // A fresh clone has the Intents but no pointer to one of them.
    await rm(join(project, ".holyagent", "local", "active-intent"), { recursive: true })
    const refused = await cli(["assignment", "list"])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("error: NoActiveIntent:")
    expect(refused.stderr).toContain(first)
    expect(refused.stderr).toContain(second)

    data(await cli(["intent", "use", first]))
    expect(data(await cli(["assignment", "list"]))).toEqual({ assignments: [] })
  })
})

describe("failures", () => {
  test("a usage error exits 2 with an error line and a hint line", async () => {
    const result = await cli(["assignment", "close", "assignment-x"])
    expect(result.code).toBe(2)
    expect(result.stdout).toBe("")
    const [error, hint, end] = result.stderr.split("\n")
    expect(error).toBe("error: Usage: Missing --outcome")
    expect(hint).toStartWith("hint: Usage: holyagent assignment close ")
    expect(end).toBe("")
    expect((await cli(["bogus"])).code).toBe(2)
    await createIntent()
    expect((await cli(["plan"], undefined, { HOLYAGENT_WORKFLOWS: "yes" })).code).toBe(2)
  })

  test("a corrupt state file exits 4 and names the file", async () => {
    await mkdir(join(project, ".holyagent", "intents", "x"), { recursive: true })
    await Bun.write(join(project, ".holyagent", "intents", "x", "intent.json"), "{}")
    const result = await cli(["status"])
    expect(result.code).toBe(4)
    expect(result.stderr).toContain("error: CorruptRecord:")
    expect(result.stderr).toContain("intent.json")
  })

  test("stdin with an unknown field is refused and nothing is written", async () => {
    const intent = await cli(["intent", "create"], { objective: "Parse", extra: true })
    expect(intent.code).toBe(2)
    expect(intent.stderr).toContain("error: InvalidDraft:")
    expect(await cli(["status"])).toMatchObject({ stdout: "intents: []\n" })

    await createIntent()
    const draft = await cli(["assignment", "dispatch"], writer({ priority: "high" }))
    expect(draft.code).toBe(2)
    expect(draft.stderr).toContain("error: InvalidDraft:")
    expect(data(await cli(["assignment", "list", "--all"]))).toEqual({ assignments: [] })
  })

  test("a command that reads stdin and finds none exits 2", async () => {
    const result = await cli(["intent", "create"])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain("error: StdinMissing:")
    expect(result.stderr).toContain("hint: Give the input as --input '<json>' or pipe it in")
  })
})

describe("process", () => {
  test("the state lives in the shared state worktree, and the entry point sets the exit code", async () => {
    await $`git init -q -b main`.cwd(project).quiet()
    await $`git config holyagent.stateMode branch`.cwd(project).quiet()
    await $`git -c user.name=Octo -c user.email=octo@example.com commit -q --allow-empty -m seed`
      .cwd(project)
      .quiet()
    const inner = join(project, "packages", "app")
    await mkdir(inner, { recursive: true })

    const created = await $`bun ${BUNDLE} intent create < ${new Response('{"objective":"Parse"}')}`
      .cwd(inner)
      .env({ ...process.env, HOME: home })
      .quiet()
      .nothrow()
    expect(created.exitCode).toBe(0)
    // Not in the work tree, nor in the folder the command ran in: in the worktree of the state branch.
    expect(await Bun.file(join(project, ".holyagent")).exists()).toBe(false)
    expect(await Bun.file(join(inner, ".holyagent")).exists()).toBe(false)
    const listed = (await $`git worktree list --porcelain`.cwd(project).quiet().text()).split(
      "\n\n",
    )
    const worktree = listed
      .find((block) => block.includes("\nbranch refs/heads/holyagent/state"))
      ?.split("\n")[0]
      ?.replace("worktree ", "")
    // Git prints `C:/repo/...` on Windows, and join() gives backslashes there.
    expect(worktree === undefined ? undefined : fromGitPath(worktree)).toStartWith(
      join(project, ".git", "holyagent"),
    )
    expect((await stat(join(worktree ?? "", ".holyagent", "intents"))).isDirectory()).toBe(true)

    const unknown = await $`bun ${BUNDLE} bogus`.cwd(inner).quiet().nothrow()
    expect(unknown.exitCode).toBe(2)
    expect(unknown.stderr.toString()).toStartWith("error: Usage:")
    expect((await $`bun ${BUNDLE} --version`.quiet()).text()).toMatch(/^\d+\.\d+\.\d+(?:-\d+)?\n$/)
  })
})

test("--version names the commit of a copy that Claude Code installed at one", () => {
  const at = (folder: string) => join("plugins/cache/holyagent/holyagent", folder, "scripts/x.js")
  expect(shownVersion("0.5.1", at("dea61617f012"))).toBe("0.5.1 (dea61617f012)")
  expect(shownVersion("0.5.0", at("0.5.0"))).toBe("0.5.0")
  expect(shownVersion("0.5.1", "node_modules/holyagent/scripts/x.js")).toBe("0.5.1")
})

describe("one flag parser for every command", () => {
  const SPEC = { title: "string", force: "boolean" } as const

  test("after -- every argument is a positional, so a positional may start with dashes", async () => {
    const parsed = await Effect.runPromise(
      parseArgs(["--title", "t", "--", "--force", "--title"], SPEC, "x"),
    )
    expect(parsed).toEqual({ positionals: ["--force", "--title"], flags: { title: "t" } })
  })

  test("reads --name value, --name=value and switches", async () => {
    const parsed = await Effect.runPromise(
      parseArgs(["a", "--title=--t", "--force", "b"], SPEC, "x"),
    )
    expect(parsed).toEqual({ positionals: ["a", "b"], flags: { title: "--t", force: true } })
  })

  test.each<readonly [string, ReadonlyArray<string>, string]>([
    ["an unknown flag", ["--nope"], "Unknown flag --nope"],
    ["an unknown short flag", ["-x"], "Unknown flag -x"],
    ["the text -undefined, which no flag spells", ["-undefined", "v"], "Unknown flag -undefined"],
    ["a switch given a value", ["--force=yes"], "Flag --force takes no value"],
    ["a missing value", ["--title"], "Flag --title needs a value"],
    ["a value that looks like a flag", ["--title", "--force"], "Flag --title needs a value"],
    ["a flag given twice", ["--title", "a", "--title", "b"], "Flag --title was given twice"],
  ])("refuses %s", async (_label, args, message) => {
    const failure = await Effect.runPromise(Effect.flip(parseArgs(args, SPEC, "x")))
    expect(failure).toMatchObject({ _tag: "Usage", message })
  })

  test("repeats, declared short flags and a lone dash are read for flags that allow them", async () => {
    const parsed = await Effect.runPromise(
      readFlags(["-m", "a", "-m", "b", "-", "--"], { message: { kind: "many", short: "m" } }, "x"),
    )
    expect(parsed.values).toEqual({ message: ["a", "b"] })
    expect(parsed.positionals).toEqual(["-"])
  })
})
