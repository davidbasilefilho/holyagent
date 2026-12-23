import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test"
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { PROCESS_TIMEOUT_MS, TELEMETRY_OFF } from "../../../runtime/tests/fixtures.ts"
import { runCli } from "../../../runtime/tests/run-cli.ts"
import { completeSetup } from "../../../runtime/tests/setup-fixture.ts"
import { BUN_FOLDER, pathEnv } from "./host.ts"

/** The project folder the hooks of the calling file run in, which holds no state. */
export let project: string
/** The home folder of the calling file's hooks, already set up. */
export let home: string
/** The CLI bundle {@link hookProcess} starts. */
let bundle: string

/**
 * Gives the calling file a project and a home of its own, and names the CLI bundle that its process
 * runs start. Call it once, at the top level of the test file.
 */
export const useHooks = (cliBundle: string) => {
  bundle = cliBundle
  // Process start on a loaded Windows runner alone can take most of the 5 s default.
  setDefaultTimeout(PROCESS_TIMEOUT_MS)
  afterAll(() => setDefaultTimeout(30_000))
  beforeAll(async () => {
    project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-hook-project-")))
    home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-hook-home-")))
    // A set-up home keeps the SessionStart setup line out of the exact contexts the tests assert.
    await completeSetup(home)
  })
  afterAll(() =>
    Promise.all([
      rm(project, { recursive: true, force: true }),
      rm(home, { recursive: true, force: true }),
    ]),
  )
}

/** The environment of a hook run: a search path, the home and what the test adds. */
const environmentOf = (env: Record<string, string>): Record<string, string> => ({
  ...TELEMETRY_OFF,
  ...pathEnv([BUN_FOLDER]),
  HOME: home,
  USERPROFILE: home,
  // The test run's writer budget (scripts/test-setup.ts), so a busy machine does not refuse the
  // writers a test dispatches.
  HOLYAGENT_WRITER_BUDGET: process.env.HOLYAGENT_WRITER_BUDGET ?? "64",
  ...env,
})

/** The variables that name the temporary folder: `TMPDIR` on POSIX, `TEMP` and `TMP` on Windows. */
const TEMPORARY = ["TMPDIR", "TEMP", "TMP"] as const

/**
 * Runs a command of the CLI with the text on stdin, in this process: the program the bundle holds
 * (the tests of the hooks as the host runs them compare the two). The session markers go to the
 * process's temporary folder, so one that `env` names is this process's own for the run, which is
 * why runs of this kind must follow each other; a race takes {@link cliProcess}.
 */
export const cli = async (
  args: ReadonlyArray<string>,
  stdin: string,
  cwd: string,
  env: Record<string, string> = {},
) => {
  const named = TEMPORARY.filter((name) => env[name] !== undefined)
  const previous = named.map((name) => [name, process.env[name]] as const)
  for (const name of named) process.env[name] = env[name]
  try {
    return await runCli(args, { cwd, env: environmentOf(env), stdin })
  } finally {
    for (const [name, value] of previous)
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
  }
}

/** Runs the CLI bundle in a process of its own with the text on stdin, as the hooks do. */
export const cliProcess = async (
  args: ReadonlyArray<string>,
  stdin: string,
  cwd: string,
  env: Record<string, string> = {},
) => {
  const result =
    await $`${process.execPath} --no-env-file ${bundle} ${args} < ${new Response(stdin)}`
      .cwd(cwd)
      .env(environmentOf(env))
      .quiet()
      .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

const textOf = (payload: unknown): string =>
  payload === undefined ? "" : typeof payload === "string" ? payload : JSON.stringify(payload)

/** Runs `holyagent hook <name>` with the payload on stdin; `undefined` is an empty stdin. */
export const hook = (
  name: string,
  payload: unknown,
  cwd = project,
  env: Record<string, string> = {},
) => cli(["hook", name], textOf(payload), cwd, env)

/**
 * {@link hook} in a process of its own: for hooks that race, that meet a lock another process holds
 * or whose temporary folder, stack or git is what the test is about.
 */
export const hookProcess = (
  name: string,
  payload: unknown,
  cwd = project,
  env: Record<string, string> = {},
) => cliProcess(["hook", name], textOf(payload), cwd, env)

/** The payload of a Bash call with this command. */
export const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } })

/** The stdout of a PreToolUse hook that decides, with its reason. */
export const preToolUse = (permissionDecision: string, permissionDecisionReason: string) =>
  `${JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason } })}\n`

/**
 * The context a hook adds for the host, parsed from its stdout; `undefined` for a hook that said
 * nothing.
 */
export const addedContext = (stdout: string) =>
  stdout === ""
    ? undefined
    : (JSON.parse(stdout) as { hookSpecificOutput: Record<string, unknown> }).hookSpecificOutput

/** What a hook that has nothing to say leaves. */
export const nothing = { stdout: "", stderr: "", code: 0 }

/** The `additionalContext` text of a hook's stdout. */
export const additionalOf = (stdout: string) => String(addedContext(stdout)?.additionalContext)

/**
 * The environment of a hook whose git fails on every call that reads its configuration, which is
 * every call the hooks make: the global config is a file git cannot parse. A fake `git` program on
 * PATH would not do, since Windows runs no extensionless script as a program.
 */
export const brokenGit = async (folder: string): Promise<Record<string, string>> => {
  const config = join(folder, "gitconfig")
  await writeFile(config, "[broken\n")
  // The C locale keeps git's message in English, which the tests assert on, whatever the host's.
  return { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1", LC_ALL: "C", LANGUAGE: "C" }
}

/** The meta line of a workflow script. */
export const META = 'export const meta = { name: "w", description: "d" }'
/** A workflow script of these lines. */
export const script = (...lines: ReadonlyArray<string>) => [META, ...lines].join("\n")
/** An `agent()` call whose options carry the given agentType source text. */
export const start = (agentType: string) =>
  `await agent("p", { agentType: ${agentType}, model: "sonnet", effort: "high" })`
/** An `agent()` call that names a specialist of the plugin. */
export const GOOD = start('"holyagent:default-writer"')
/** The reason the workflow hook gives for the scripts it allows. */
export const INLINE_REASON =
  "Inline workflow script whose every agent() call is a holyagent specialist."
/** A writer stage and a review stage over the entries, as the root writes them. */
export const ALLOWED_SCRIPT = script(
  "const results = await pipeline(",
  "  args.entries,",
  '  (entry) => agent(`Do ${entry.id}: ${entry.prompt}`, { agentType: "holyagent:default-writer", model: entry.model, effort: entry.effort, label: entry.id }),',
  "  (report, entry) => agent('Review ' + entry.id + ': ' + report, { label: entry.agent, agentType: 'holyagent:default-reader', }).then((review) => ({ id: entry.id, report, review })),",
  ")",
  "return Object.fromEntries(results.map((result) => [result.id, result]))",
)

/** The payload of a Workflow call with an inline script. */
export const inlineRun = (script: unknown, extra: Record<string, unknown> = {}) => ({
  tool_name: "Workflow",
  tool_input: { script, args: { entries: [] }, ...extra },
})

/** The draft of a writer Assignment. */
export const WRITER = {
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  ownershipPaths: ["src/parser.ts"],
}

/** A project holding an Intent and one dispatched (Running, not yet recorded) Assignment. */
export const dispatched = async (directory: string) => {
  expect((await cli(["intent", "create"], '{"objective":"Ship it"}', directory)).code).toBe(0)
  const { stdout } = await cli(["assignment", "dispatch"], JSON.stringify(WRITER), directory)
  const [fields = "", prompt = ""] = stdout.split("\nprompt:\n")
  return { id: /^id: (\S+)$/m.exec(fields)?.[1] ?? "", prompt: prompt.replace(/\n$/, "") }
}

/** What `assignment show` prints for an Assignment. */
export const agentRow = async (directory: string, id: string) =>
  (await cli(["assignment", "show", id, "--full"], "", directory)).stdout
