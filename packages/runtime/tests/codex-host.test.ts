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

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { agentHostOf, workflowsAvailable } from "../src/cli/config.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CLAUDE_WORDS, CODEX_WORDS, launchedAgent, PI_WORDS, wordsFor } from "../src/domain/host.ts"
import { ROUTES } from "../src/domain/route.ts"
import { codexRoleFiles } from "../src/setup/codex/assets.ts"

// A test that makes a repository and a state worktree runs a dozen git processes; see cli.test.ts.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-codex-host-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-codex-host-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const CODEX = { HOLYAGENT_HOST: "codex" }

/** Runs one command line in-process against the temp project, with stdin as JSON when given. */
const cli = (argv: ReadonlyArray<string>, stdin?: unknown, env: Record<string, string> = CODEX) =>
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

const createIntent = async (env: Record<string, string> = CODEX) =>
  data(await cli(["intent", "create"], { objective: "Parse everything" }, env))

/** Two Ready reviews, which a workflow could run side by side on a host that has one. */
const readyPair = async (env: Record<string, string> = CODEX) => {
  await createIntent(env)
  const ids: Array<string> = []
  for (const task of ["Reviewer.code", "Reviewer.security"])
    ids.push(String(data(await cli(["assignment", "create"], reviewer(task), env)).id))
  return ids
}

/** What no Codex text may name: the Claude tools and the workflow of either other host. */
const FOREIGN_TOOLS = /(?<!Subagent)Workflow\b|\bAgent (tool|result)\b|SendMessage|agent\(\)/

describe("the codex host", () => {
  const available = (env: Record<string, string>) =>
    Effect.runPromise(workflowsAvailable(env, project))

  test("the CLI accepts HOLYAGENT_HOST=codex and names it in the error for any other value", async () => {
    expect(await Effect.runPromise(agentHostOf(CODEX))).toBe("codex")
    expect(await Effect.runPromise(agentHostOf({ HOLYAGENT_HOST: " codex " }))).toBe("codex")
    const bad = await cli(["plan"], undefined, { HOLYAGENT_HOST: "gemini" })
    expect(bad.code).toBe(2)
    expect(bad.stderr).toContain("HOLYAGENT_HOST must be claude, pi or codex")
    expect((await cli(["status"])).code).toBe(0)
  })

  test("workflows are never available under codex, whatever the switch or Claude's settings say", async () => {
    expect(await available({ HOME: home, ...CODEX })).toBe(false)
    expect(await available({ HOME: home, ...CODEX, HOLYAGENT_WORKFLOWS: "1" })).toBe(false)
    expect(await available({ HOME: home, ...CODEX, HOLYAGENT_WORKFLOWS: "0" })).toBe(false)
    await mkdir(join(project, ".claude"))
    await Bun.write(join(project, ".claude", "settings.local.json"), '{"enableWorkflows": true}')
    expect(await available({ HOME: home, ...CODEX })).toBe(false)
    // The other hosts keep their own detection.
    expect(await available({ HOME: home, HOLYAGENT_HOST: "pi", HOLYAGENT_WORKFLOWS: "1" })).toBe(
      true,
    )
    expect(await available({ HOME: home })).toBe(true)
  })

  test("a bad workflows switch is still a usage error, so a typo is not hidden by the host", async () => {
    const badSwitch = await cli(["plan"], undefined, { ...CODEX, HOLYAGENT_WORKFLOWS: "yes" })
    expect(badSwitch.code).toBe(2)
    expect(badSwitch.stderr).toContain('HOLYAGENT_WORKFLOWS must be 1 or 0, not "yes"')
  })

  test("the words of each host are its own", () => {
    expect(wordsFor("codex")).toBe(CODEX_WORDS)
    expect(wordsFor("claude")).toBe(CLAUDE_WORDS)
    expect(wordsFor("pi")).toBe(PI_WORDS)
    expect(CODEX_WORDS).toMatchObject({
      agentTool: "spawn_agent",
      readTool: "shell",
      message: "send_input or followup_task",
      confirmGone: "wait_agent or transcript",
    })
    expect(CODEX_WORDS.workflowTool).toBeUndefined()
    expect(CODEX_WORDS.journal).toBeUndefined()
    expect(CLAUDE_WORDS.workflowTool).toBe("Workflow")
    expect(PI_WORDS.workflowTool).toBe("subagent_workflow")
  })

  test("each host launches a specialist under the name its setup gives the agent file: Claude the base agent of the role's kind and tier, Pi and Codex the role's own", () => {
    expect(launchedAgent("claude", "worker-implementation")).toBe("holyagent:default-writer")
    expect(launchedAgent("pi", "worker-implementation")).toBe("worker-implementation")
    expect(launchedAgent("codex", "worker-implementation")).toBe("holyagent-worker-implementation")
    for (const route of ROUTES) {
      expect(launchedAgent("claude", route.agent)).toBe(`holyagent:${route.baseAgent}`)
      expect(launchedAgent("pi", route.agent)).toBe(route.agent)
      expect(launchedAgent("codex", route.agent)).toBe(`holyagent-${route.agent}`)
    }
    // A name that is already a base agent is launched as it is.
    expect(launchedAgent("claude", "heavy-reader")).toBe("holyagent:heavy-reader")
  })
})

describe("plan under the codex host", () => {
  test("two Ready reviews go to direct subagents, together, with no workflow and no fallback", async () => {
    const ids = await readyPair()
    for (const env of [CODEX, { ...CODEX, HOLYAGENT_WORKFLOWS: "1" }]) {
      const result = await cli(["plan"], undefined, env)
      const plan = data(result)
      expect(plan).toMatchObject({
        action: "subagent",
        assignments: ids,
        parallel: true,
        reason: "Codex has no workflow tool",
      })
      expect(plan).not.toHaveProperty("fallback")
      expect(result.stdout).not.toMatch(FOREIGN_TOOLS)
    }
  })

  test("the routing profile of Claude and Pi changes nothing in the plan", async () => {
    await readyPair()
    const plain = data(await cli(["plan"]))
    for (const profile of ["fast", "normal"])
      expect(
        data(await cli(["plan"], undefined, { ...CODEX, HOLYAGENT_ROUTING_PROFILE: profile })),
      ).toEqual(plain)
  })
})

describe("dispatch, record and reconcile under the codex host", () => {
  test("the dispatch names the profile setup writes, gives no model or effort and reads the brief with the shell", async () => {
    await createIntent()
    const result = await cli(["assignment", "dispatch"], writer)
    const dispatched = data(result)
    expect(dispatched).toMatchObject({
      state: "Running",
      agent: "holyagent-worker-implementation",
    })
    expect(dispatched).not.toHaveProperty("model")
    expect(dispatched).not.toHaveProperty("effort")
    expect(String(dispatched.prompt)).toMatch(
      /with the shell tool and follow it as your full task\.$/,
    )
    expect(result.stdout).not.toMatch(FOREIGN_TOOLS)
    // The profile exists: setup writes agents/<name>.toml with this very name.
    const profiles = codexRoleFiles().map(({ path }) => path)
    expect(profiles).toContain("agents/holyagent-worker-implementation.toml")
  })

  test("every route a dispatch can name is a profile setup writes", async () => {
    const names = new Set(
      codexRoleFiles().map(({ path }) => /^agents\/(.*)\.toml$/.exec(path)?.[1] ?? path),
    )
    await createIntent()
    for (const roleTask of [
      "Explorer.map",
      "Librarian.lookup",
      "Reviewer.code",
      "Reviewer.security",
    ]) {
      const dispatched = data(await cli(["assignment", "dispatch"], reviewer(roleTask)))
      expect(names.has(String(dispatched.agent)), String(dispatched.agent)).toBe(true)
      expect(dispatched).not.toHaveProperty("model")
    }
  })

  test("a routing profile does not turn into a launch setting under codex, and the other hosts keep theirs", async () => {
    await createIntent()
    const withProfile = { ...CODEX, HOLYAGENT_ROUTING_PROFILE: "fast" }
    const dispatched = data(await cli(["assignment", "dispatch"], writer, withProfile))
    expect(dispatched).not.toHaveProperty("model")
    expect(dispatched).not.toHaveProperty("effort")
    await rm(join(project, ".holyagent"), { recursive: true, force: true })

    await createIntent({})
    const claude = data(await cli(["assignment", "dispatch"], writer, {}))
    expect(claude).toMatchObject({ agent: "holyagent:default-writer" })
    expect(claude).toHaveProperty("model")
  })

  test("an agent is recorded as the id spawn_agent returns, and the workflow forms are refused", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer)).id)
    for (const bad of [`workflow:run-1/${id}`, `pi-workflow:run-1/${id}`, "workflow:run-1"]) {
      const refused = await cli(["assignment", "record", id, "--agent", bad])
      expect(refused.code, bad).toBe(2)
      expect(refused.stderr).toContain("Codex has no workflow")
      expect(refused.stderr).not.toMatch(FOREIGN_TOOLS)
    }
    const blank = await cli(["assignment", "record", id, "--agent", "  "])
    expect(blank.code).toBe(2)
    expect(blank.stderr).toContain("the id spawn_agent returns")
    expect(blank.stderr).not.toContain("pi host")
    expect(
      data(await cli(["assignment", "record", id, "--agent", "019a-7c3e-agent"])),
    ).toMatchObject({ id, state: "Running", agent: "019a-7c3e-agent" })
  })

  test("a launch is recorded under the profile name the dispatch gave, and a type that no route allows is refused with the profile name to launch", async () => {
    await createIntent()
    const dispatched = data(await cli(["assignment", "dispatch"], writer))
    const id = String(dispatched.id)
    const profile = String(dispatched.agent)
    expect(profile).toBe("holyagent-worker-implementation")

    const wrong = await cli([
      "assignment",
      "record",
      id,
      "--agent",
      "019a-7c3e-agent",
      "--type",
      "holyagent-reviewer-code",
    ])
    expect(wrong.code).toBe(2)
    // Codex launches the profile, so that is the name the refusal gives, and no Claude agent's.
    expect(wrong.stderr).toContain(`launch ${profile}`)
    expect(wrong.stderr).not.toContain("holyagent:")
    expect(wrong.stderr).not.toContain("default-writer")

    expect(
      data(
        await cli(["assignment", "record", id, "--agent", "019a-7c3e-agent", "--type", profile]),
      ),
    ).toMatchObject({ id, state: "Running", agent: "019a-7c3e-agent" })
  })

  test("reconcile and an evidence gap name Codex's tools", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "dispatch"], writer)).id)
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))
    expect(String(data(await cli(["reconcile"])).next)).toContain("(wait_agent or transcript;")

    const refused = await cli(
      ["assignment", "close", id, "--outcome", "success", "--accept", "ok"],
      "Built it.\n\nevidence:\n- parses: yes",
    )
    expect(refused.code).toBe(3)
    expect(refused.stderr).toContain("InsufficientAcceptance")
    expect(refused.stderr).toContain(
      "Message the subagent with send_input or followup_task for the missing support",
    )
    expect(refused.stderr).not.toMatch(FOREIGN_TOOLS)
  })

  test("reports reads a workflow journal, which Codex has none of, and says to close with each report", async () => {
    await createIntent()
    const refused = await cli(["assignment", "reports", "run-1.workflow.jsonl"])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("no workflow journal")
    expect(refused.stderr).toContain("assignment close")
  })
})

describe("help under the codex host", () => {
  const COMMAND_LINE = /^(\S.*?) {2}\S/

  /** The usage of every command a host's top help lists, to ask for the help of each. */
  const listedCommands = async () =>
    (await cli(["help"])).stdout
      .split("\n")
      .slice(2, -2)
      .map((line) => COMMAND_LINE.exec(line)?.[1] ?? "")
      .map((usage) => usage.split(/\s+/).filter((word) => /^[a-z-]+$/.test(word)))

  test("no listed command's help, and no group's, names the Workflow tool, Agent, SendMessage or agent()", async () => {
    const commands = await listedCommands()
    expect(commands.length).toBeGreaterThan(20)
    const texts = [(await cli(["help"])).stdout]
    for (const words of commands) texts.push((await cli(["help", ...words])).stdout)
    for (const group of new Set(commands.map((words) => words[0] ?? "")))
      texts.push((await cli([group, "--help"])).stdout)
    for (const text of texts) expect(text).not.toMatch(FOREIGN_TOOLS)
  })

  test("the commands of Claude's hooks and workflow journal are not listed, the git hook is", async () => {
    const top = (await cli(["help"])).stdout
    for (const unlisted of ["hook session-start", "assignment reports", "vcs identity"])
      expect(top).not.toContain(unlisted)
    expect(top).toContain("hook commit-msg")
    expect((await cli(["assignment", "--help"])).stdout).not.toContain("assignment reports")
  })

  test("dispatch, plan and record help name Codex's controls and the profile names", async () => {
    const dispatch = (await cli(["help", "assignment", "dispatch"])).stdout
    expect(dispatch).toContain("to the spawn_agent tool")
    expect(dispatch).toContain("send_input or followup_task only for a warm continuation")
    expect(dispatch).toContain("reads it with the shell tool")
    expect(dispatch).toContain("agents/<agent>.toml")
    const plan = (await cli(["help", "plan"])).stdout
    expect(plan).toContain("continues a warm specialist, by send_input or followup_task")
    expect(plan).toContain("agent_type")
    const record = (await cli(["help", "assignment", "record"])).stdout
    expect(record).toContain("the id spawn_agent returns")
    expect(record).not.toContain("a hook records")
    const close = (await cli(["help", "assignment", "close"])).stdout
    expect(close).toContain("send_input or followup_task")
  })

  test("the help of Claude and Pi carries none of the codex words", async () => {
    for (const words of [["assignment", "dispatch"], ["plan"], ["assignment", "record"]]) {
      const claude = (await cli(["help", ...words], undefined, {})).stdout
      expect(claude).toMatch(/Workflow|SendMessage|Agent result/)
      expect(claude).not.toMatch(/spawn_agent|followup_task|wait_agent/)
      const pi = (await cli(["help", ...words], undefined, { HOLYAGENT_HOST: "pi" })).stdout
      expect(pi).not.toMatch(/spawn_agent|followup_task|wait_agent/)
      expect(pi).not.toMatch(/(?<!Subagent)Workflow\b|SendMessage/)
    }
  })
})
