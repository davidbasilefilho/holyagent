import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { HEADLESS_SCREEN_LINE, systemScreenLine } from "@holyagent/core/api/report.ts"
import { RoleTask } from "@holyagent/core/domain/route.ts"
import { bindSpecialist } from "@holyagent/core/domain/specialists.ts"
import { CODEX_ROUTES } from "@holyagent/core/pi/codex/routes.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { recordLaunch } from "../src/cli/assignment.ts"
import { AgentMismatch, StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import type { Call } from "../src/cli/types.ts"
import { assignment, ok, project as projectOf, refused, running } from "./fixtures.ts"

// A test that makes a repository and a state worktree runs a dozen git processes; see cli.test.ts.
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-screen-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-screen-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

// The form is detected from the environment the command runs in: a display makes it `normal`, a
// cloud session or CI `headless`; the process's own environment never counts.
const PI = { HOLYAGENT_HOST: "pi", DISPLAY: ":0" }
const HEADLESS = { HOLYAGENT_HOST: "pi", CI: "1" }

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

const draft = (roleTask: string, over: Record<string, unknown> = {}) => {
  const given = over["objective"]
  const objective = typeof given === "string" ? given : `Check the screen (${roleTask})`
  return {
    roleTask,
    ...(roleTask === "Worker.implementation" ? { decides: "how to handle the interaction" } : {}),
    criteria: [{ text: "it works", blocking: true, dimension: "behavior" }],
    // One path for each objective, so two writers dispatched in a row own nothing in common.
    ...(roleTask.startsWith("Worker.") && roleTask !== "Worker.validation"
      ? { ownershipPaths: [`src/${objective.replace(/\W+/g, "-")}.ts`] }
      : {}),
    ...over,
    objective,
  }
}

const configure = async (config: unknown) => {
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await writeFile(join(home, ".holyagent", "config.json"), JSON.stringify(config))
}

const createIntent = () => cli(["intent", "create"], { objective: "See the screen" }, PI)

describe("dispatching a screen Assignment under the pi host", () => {
  test("under Codex it runs on GPT-6.3 Astra at medium or higher, whatever the role", async () => {
    await configure({ pi: { provider: "openai-codex" } })
    await createIntent()
    for (const roleTask of RoleTask.literals) {
      const row = CODEX_ROUTES[roleTask]
      const plain = data(
        await cli(
          ["assignment", "dispatch"],
          draft(roleTask, { objective: `Plain ${roleTask}` }),
          PI,
        ),
      )
      const screen = data(
        await cli(
          ["assignment", "dispatch"],
          draft(roleTask, { objective: `Screen ${roleTask}`, screen: true }),
          PI,
        ),
      )
      expect(plain["model"], roleTask).toBe(`openai-codex/${row.model}`)
      expect(plain["effort"], roleTask).toBe(row.thinking)
      expect(screen["model"], roleTask).toBe("openai-codex/gpt-6.3-astra")
      expect(["medium", "high", "xhigh", "max"], roleTask).toContain(String(screen["effort"]))
    }
    // The light specialists stay at medium; an effort above medium stays.
    const lookup = data(
      await cli(
        ["assignment", "dispatch"],
        draft("Explorer.lookup", { objective: "Look at the screen", screen: true }),
        PI,
      ),
    )
    expect(lookup).toMatchObject({ model: "openai-codex/gpt-6.3-astra", effort: "medium" })
    const visual = data(
      await cli(
        ["assignment", "dispatch"],
        draft("Worker.visual", { objective: "Build from the screen", screen: true }),
        PI,
      ),
    )
    expect(visual).toMatchObject({ model: "openai-codex/gpt-6.3-astra", effort: "xhigh" })
  })

  test("the brief file holds the screen line and the screen agent in its role line", async () => {
    await createIntent()
    const dispatched = data(
      await cli(["assignment", "dispatch"], draft("Worker.implementation", { screen: true }), PI),
    )
    const path = String(dispatched["prompt"]).match(/Read the brief at (\S+) with/)?.[1] ?? ""
    const brief = await readFile(path, "utf8")
    expect(brief).toContain("(default-writer-screen)")
    expect(brief).toContain("Screen capability: this Assignment carries it")
  })

  test("on a headless machine it names the -headless-screen agent and tells the specialist so", async () => {
    await createIntent()
    const screen = data(
      await cli(
        ["assignment", "dispatch"],
        draft("Worker.implementation", { objective: "Drive the headless browser", screen: true }),
        HEADLESS,
      ),
    )
    expect(screen["agent"]).toBe("default-writer-headless-screen")
    const path = String(screen["prompt"]).match(/Read the brief at (\S+) with/)?.[1] ?? ""
    const brief = await readFile(path, "utf8")
    expect(brief).toContain("(default-writer-headless-screen)")
    expect(brief).toContain(HEADLESS_SCREEN_LINE)
    // An Assignment without the capability keeps the plain agent on the same machine.
    const plain = data(
      await cli(["assignment", "dispatch"], draft("Worker.implementation"), HEADLESS),
    )
    expect(plain["agent"]).toBe("default-writer")
  })

  test("where the system gives agents a screen, the brief names that screen and how to use it", async () => {
    await createIntent()
    const bin = join(home, "bin")
    await mkdir(bin)
    const program = join(bin, "t1omarchy")
    await writeFile(program, "#!/bin/sh\n")
    await chmod(program, 0o755)
    const env = { ...PI, PATH: `${bin}:${process.env.PATH ?? ""}` }
    const briefOf = async (objective: string) => {
      const dispatched = data(
        await cli(
          ["assignment", "dispatch"],
          draft("Worker.implementation", { objective, screen: true }),
          env,
        ),
      )
      expect(dispatched["agent"]).toBe("default-writer-headless-screen")
      const path = String(dispatched["prompt"]).match(/Read the brief at (\S+) with/)?.[1] ?? ""
      return readFile(path, "utf8")
    }

    const command = await briefOf("Through its commands")
    expect(command).toContain(systemScreenLine({ kind: "command", command: "t1omarchy screen" }))
    expect(command).toContain("`t1omarchy screen`")
    expect(command).not.toContain(HEADLESS_SCREEN_LINE)

    await writeFile(
      join(home, ".claude.json"),
      JSON.stringify({ mcpServers: { desktop: { command: program, args: ["serve"] } } }),
    )
    expect(await briefOf("Through its server")).toContain("mcp__desktop__*")
  })
})

describe("recording the launch of a screen Assignment", () => {
  // The state transition the command would commit, applied to a snapshot held in memory.
  const recorded = (screen: boolean | undefined, type: string | undefined) => {
    const target = running(screen === undefined ? {} : { screen })
    const snapshot = { project: projectOf([target]), specialists: [], links: {}, workTrees: {} }
    const update = ((transition: (value: typeof snapshot) => Effect.Effect<unknown>) =>
      transition(snapshot)) as unknown as Call["update"]
    return Effect.runPromise(
      Effect.flip(recordLaunch(update, target.id, "agent-1", { type })).pipe(
        Effect.catch(() => Effect.succeed(undefined)),
      ),
    )
  }

  test("refuses a screen Assignment launched as an agent without the screen tools", async () => {
    for (const wrong of [
      "default-writer",
      "worker-implementation",
      "holyagent:default-writer",
      "default-reader-screen",
      "general-purpose",
      undefined,
    ]) {
      const error = await recorded(true, wrong)
      expect(error, String(wrong)).toBeInstanceOf(AgentMismatch)
    }
  })

  test("accepts either form's screen agent for a screen Assignment, with or without the namespace", async () => {
    for (const right of [
      "default-writer-screen",
      "heavy-writer-headless-screen",
      "holyagent:default-writer-headless-screen",
      "worker-implementation-screen",
    ])
      expect(await recorded(true, right), right).toBeUndefined()
  })

  test("accepts a plain Assignment launched as its old role name or any base agent of its kind, namespaced or not, and refuses another kind", async () => {
    // The Assignment is Worker.implementation, a writer: the root may launch it on any tier.
    for (const right of [
      "default-writer",
      "light-writer",
      "heavy-writer",
      "holyagent:default-writer",
      "holyagent:heavy-writer",
      "holyagent:worker-implementation",
    ])
      expect(await recorded(undefined, right), right).toBeUndefined()
    for (const wrong of [
      "default-reader",
      "heavy-reader",
      "default-visual",
      "holyagent:light-reader",
      "holyagent:reviewer-code",
      "holyagent:light-visual",
    ]) {
      const error = await recorded(undefined, wrong)
      expect(error, wrong).toBeInstanceOf(AgentMismatch)
      expect(error).toMatchObject({
        expected: "light-writer or default-writer or heavy-writer",
      })
    }
  })
})

describe("the screen capability under the Claude host", () => {
  test("is refused at dispatch, naming the host, and starts nothing", async () => {
    await cli(["intent", "create"], { objective: "See the screen" })
    const refusal = await cli(
      ["assignment", "dispatch"],
      draft("Worker.implementation", { screen: true }),
    )
    expect(refusal.code).not.toBe(0)
    expect(refusal.stderr).toContain("pi host only")
    const listed = data(await cli(["assignment", "list", "--all"]))
    expect(JSON.stringify(listed)).not.toContain("Running")
    // Without the capability the same draft dispatches as it always did.
    const plain = data(await cli(["assignment", "dispatch"], draft("Worker.implementation")))
    expect(plain["agent"]).toBe("holyagent:default-writer")
  })
})

describe("a screen specialist", () => {
  test("binding registers the capability, and a specialist cannot take work of the other kind", () => {
    const registry = ok(
      bindSpecialist([], assignment({ screen: true }), {
        agentId: "agent-1",
        model: "sonnet",
        effort: "high",
      }),
    )
    expect(registry[0]).toMatchObject({ agentId: "agent-1", screen: true })
    const plain = ok(
      bindSpecialist([], assignment(), { agentId: "agent-2", model: "sonnet", effort: "high" }),
    )
    expect(plain[0]?.screen).toBeUndefined()
    const mismatch = refused(
      bindSpecialist(
        [{ ...registry[0]!, running: false }],
        assignment({ id: "assignment-other" }),
        { agentId: "agent-1", model: "sonnet", effort: "high" },
      ),
    )
    expect(mismatch._tag).toBe("SpecialistMismatch")
  })
})
