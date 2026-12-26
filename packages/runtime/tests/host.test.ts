import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { PI_WORDS } from "@holyagent/core/domain/host.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { agentHostOf, workflowsAvailable } from "../src/cli/config.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import * as runtime from "../src/index.ts"

// A test that makes a repository and a state worktree runs a dozen git processes; see cli.test.ts.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-host-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-host-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const PI = { HOLYAGENT_HOST: "pi" }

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

const writer = {
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  evidence: ["tests"],
  ownershipPaths: ["src/parser.ts"],
}

const reviewer = (roleTask: string) => ({
  roleTask,
  objective: `Review the parser (${roleTask})`,
  criteria: [{ text: "sound", blocking: true, dimension: "behavior" }],
})

const createIntent = async (env: Record<string, string> = {}) =>
  data(await cli(["intent", "create"], { objective: "Parse everything" }, env))

/** Two Ready reviews, which a workflow can run side by side. */
const readyPair = async (env: Record<string, string> = {}) => {
  await createIntent(env)
  const ids: Array<string> = []
  for (const task of ["Reviewer.code", "Reviewer.security"])
    ids.push(String(data(await cli(["assignment", "create"], reviewer(task), env)).id))
  return ids
}

/** The Claude Workflow tool, which the Claude help names and pi's `subagent_workflow` does not. */
const CLAUDE_WORKFLOW_TOOL = /(?<!Subagent)Workflow\b/

describe("the host and the workflow switch", () => {
  const available = (env: Record<string, string>) =>
    Effect.runPromise(workflowsAvailable(env, project))

  test("Claude is the default host and its own detection decides", async () => {
    expect(await Effect.runPromise(agentHostOf({}))).toBe("claude")
    expect(await available({ HOME: home })).toBe(true)
    expect(await available({ HOME: home, CLAUDE_CODE_DISABLE_WORKFLOWS: "1" })).toBe(false)
    expect(await available({ HOME: home, HOLYAGENT_HOST: "claude" })).toBe(true)
  })

  test("under pi workflows are unavailable until the extension says so", async () => {
    expect(await Effect.runPromise(agentHostOf(PI))).toBe("pi")
    expect(await available({ HOME: home, ...PI })).toBe(false)
    expect(await available({ HOME: home, ...PI, HOLYAGENT_WORKFLOWS: "1" })).toBe(true)
    expect(await available({ HOME: home, ...PI, HOLYAGENT_WORKFLOWS: " 0 " })).toBe(false)
  })

  test("HOLYAGENT_WORKFLOWS overrides Claude's detection too, and blank counts as unset", async () => {
    expect(
      await available({ HOME: home, CLAUDE_CODE_DISABLE_WORKFLOWS: "1", HOLYAGENT_WORKFLOWS: "1" }),
    ).toBe(true)
    expect(await available({ HOME: home, HOLYAGENT_WORKFLOWS: "0" })).toBe(false)
    expect(await available({ HOME: home, HOLYAGENT_WORKFLOWS: "  ", HOLYAGENT_HOST: "" })).toBe(
      true,
    )
  })

  test("a value that is not a host or a switch is a usage error that names the variable", async () => {
    const badHost = await cli(["plan"], undefined, { HOLYAGENT_HOST: "gemini" })
    expect(badHost.code).toBe(2)
    expect(badHost.stderr).toContain("HOLYAGENT_HOST must be claude, pi, codex or agy")
    const badSwitch = await cli(["plan"], undefined, { HOLYAGENT_WORKFLOWS: "yes" })
    expect(badSwitch.code).toBe(2)
    expect(badSwitch.stderr).toContain('HOLYAGENT_WORKFLOWS must be 1 or 0, not "yes"')
    // A bad host does not hide the failure being reported, which falls back to Claude's words.
    expect((await cli(["help", "nothing"], undefined, { HOLYAGENT_HOST: "gemini" })).code).toBe(2)
  })

  test("help under a bad host falls back to Claude's words, as the failures do", async () => {
    const bad = { HOLYAGENT_HOST: "gemini" }
    for (const argv of [["--help"], ["help", "assignment", "dispatch"], ["assignment", "--help"]]) {
      const shown = await cli(argv, undefined, bad)
      expect(shown.code).toBe(0)
      expect(shown).toEqual(await cli(argv))
    }
  })

  test("recording an agent needs only the host, so a bad workflows setting does not block it", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer)).id)
    const broken = { HOLYAGENT_WORKFLOWS: "yes" }
    expect((await cli(["plan"], undefined, broken)).code).toBe(2)
    expect(
      data(await cli(["assignment", "record", id, "--agent", "a-1"], undefined, broken)).agent,
    ).toBe("a-1")
    expect((await cli(["reconcile"], undefined, broken)).code).toBe(0)
  })
})

describe("plan under the pi host", () => {
  test("with workflows unavailable it prints the direct subagents, whether the switch is 0 or unset", async () => {
    const ids = await readyPair()
    for (const env of [{ ...PI, HOLYAGENT_WORKFLOWS: "0" }, PI]) {
      const plan = data(await cli(["plan"], undefined, env))
      expect(plan).toMatchObject({
        action: "subagent",
        assignments: ids,
        parallel: true,
        reason: "the subagent_workflow tool is disabled or unavailable",
      })
      expect(plan).not.toHaveProperty("fallback")
    }
  })

  test("Claude's detection plays no part under pi", async () => {
    const ids = await readyPair()
    await mkdir(join(project, ".claude"))
    await Bun.write(join(project, ".claude", "settings.local.json"), '{"enableWorkflows": false}')
    // Settings that disable Claude's workflows do not switch off a pi extension that says it has them.
    expect(data(await cli(["plan"], undefined, { ...PI, HOLYAGENT_WORKFLOWS: "1" }))).toMatchObject(
      { action: "workflow", assignments: ids },
    )
  })
})

describe("dispatch and the hints under the pi host", () => {
  test("the prompt names the read tool of pi and the output no tool of Claude's", async () => {
    await createIntent()
    const result = await cli(["assignment", "dispatch"], writer, PI)
    const dispatched = data(result)
    // Pi ships the agents under the bare name, which the root passes as the agent type.
    expect(dispatched).toMatchObject({ state: "Running", agent: "worker-implementation" })
    expect(String(dispatched.prompt)).toMatch(
      /with the read tool and follow it as your full task\.$/,
    )
    expect(result.stdout).not.toMatch(CLAUDE_WORKFLOW_TOOL)
  })
})

describe("agent ids", () => {
  const dispatchWriter = async (env: Record<string, string> = {}) => {
    await createIntent(env)
    return String(data(await cli(["assignment", "dispatch"], writer, env)).id)
  }
  const record = (id: string, agent: string, env: Record<string, string> = {}) =>
    cli(["assignment", "record", id, "--agent", agent], undefined, env)

  test("pi records a direct agent as pi:<agent-id> and a workflow's agent as pi-workflow:<run-id>/<id>", async () => {
    const id = await dispatchWriter(PI)
    for (const bad of [
      "pi:",
      "pi: x",
      "pi-workflow:run-1",
      `pi-workflow:run-1/other`,
      `pi-workflow:/${id}`,
      `pi-workflow:run-1/${id}/x`,
    ]) {
      const refused = await record(id, bad, PI)
      expect(refused.code).toBe(2)
      expect(refused.stderr).toMatch(/pi:<agent-id>|pi-workflow:<run-id>\//)
    }
    expect(data(await record(id, `pi-workflow:wf-3f9a/${id}`, PI))).toMatchObject({
      id,
      state: "Running",
      agent: `pi-workflow:wf-3f9a/${id}`,
    })
  })

  test("a direct pi agent is recorded under its prefix", async () => {
    const id = await dispatchWriter(PI)
    expect(data(await record(id, "pi:1c2d3e4f-5a6b-7c8", PI))).toMatchObject({
      state: "Running",
      agent: "pi:1c2d3e4f-5a6b-7c8",
    })
  })

  test("under pi a bare id or Claude's workflow form is refused with the pi forms", async () => {
    const id = await dispatchWriter(PI)
    for (const bad of ["1c2d3e4f-5a6b-7c8", `workflow:run-1/${id}`]) {
      const refused = await record(id, bad, PI)
      expect(refused.code).toBe(2)
      expect(refused.stderr).toContain(
        `Under the pi host an agent is recorded as pi:<agent-id>, or as pi-workflow:<run-id>/${id}`,
      )
    }
  })

  test("Claude still takes any host id and the workflow form, and also the pi forms", async () => {
    const id = await dispatchWriter()
    const refused = await record(id, `workflow:run-1`)
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain(`workflow:<run-id>/${id}`)
    expect((await record(id, `pi-workflow:run-1/other`)).stderr).toContain(
      `pi-workflow:<run-id>/${id}`,
    )
    expect(data(await record(id, "toolu_01ABC"))).toMatchObject({ agent: "toolu_01ABC" })
  })
})

describe("the session-start building blocks", () => {
  test("a pi handler builds the context from them", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer)).id)
    data(await cli(["assignment", "record", id, "--agent", "pi:agent-1"], undefined, PI))
    const directory = join(project, ".holyagent")
    expect(await Effect.runPromise(runtime.hasStateFolder(directory))).toBe(true)
    const { status, reconcile } = await Effect.runPromise(runtime.resumeOf(directory, PI_WORDS))
    const text = runtime.sessionContext(status, runtime.ROOT_CORE, reconcile)
    expect(text).toContain("holyagent status:")
    expect(text).toContain("pi:agent-1")
    expect(JSON.stringify(reconcile)).toContain("(get_subagent_result or transcript;")
    expect(text.length).toBeLessThanOrEqual(runtime.CONTEXT_BUDGET)
  })
})
