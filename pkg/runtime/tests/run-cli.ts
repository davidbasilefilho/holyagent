import { Database } from "bun:sqlite"
import { afterAll } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { bundleModule } from "../src/bundle.ts"
import { COMMANDS } from "../src/cli/commands.ts"
import { run } from "../src/cli/program.ts"
import { harnessOf } from "../src/telemetry/folder.ts"
import { commandName, recordRun } from "../src/telemetry/record.ts"

/** The entries of the CLI that a test starts as a process. */
const ENTRIES = {
  /** The entry of the hooks and of the host protocol. */
  host: join(import.meta.dir, "../src/cli/main.ts"),
  /** The entry of `holyagent-cli`. */
  agent: join(import.meta.dir, "../src/cli/agent-main.ts"),
} as const

/**
 * Bundles an entry of the CLI the way the plugin ships it and gives the path of the bundle, for a
 * test that needs the CLI in a process of its own (a signal, a kill, a race, a pipe, the exit code
 * the process sets). A bundle starts in about a third of the time the sources take, so a file that
 * starts the CLI more than once gains from it. Call it at the top level of the test file: the
 * bundle is made once for the file and removed after its last test.
 */
export const cliBundle = async (entry: keyof typeof ENTRIES = "host"): Promise<string> => {
  const folder = await mkdtemp(join(tmpdir(), "holyagent-cli-bundle-"))
  afterAll(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }))
  const file = join(folder, "holyagent.js")
  const text = await Effect.runPromise(
    bundleModule(ENTRIES[entry], { target: "bun", note: `Bundled for a test from ${entry}.` }),
  )
  await Bun.write(file, text)
  return file
}

/**
 * Builds the program written in Blood and gives its path, for a test that compares it with the CLI.
 * Call it in a `beforeAll` with minutes of time: the first build on a machine compiles Blood's
 * libraries too.
 */
export const bloodProgram = async (): Promise<string> => {
  const repository = join(import.meta.dir, "../../..")
  await mkdir(join(repository, "dist"), { recursive: true })
  // Blood ends one of two builds of a project at once, and test files run at once. The system frees
  // this lock when its process ends.
  using lock = new Database(join(repository, "dist/build.lock"))
  lock.run("PRAGMA busy_timeout = 300000")
  lock.run("BEGIN EXCLUSIVE")
  await $`bunx --no-install mise run build:blood`.cwd(repository).quiet()
  return join(repository, "dist/holyagent")
}

/** What a run of the CLI gets from the process around it. */
export interface CliProcess {
  /** The working directory. */
  readonly cwd: string
  /** The whole environment: nothing of the test's own is added. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** The text on the standard input; empty when absent. */
  readonly stdin?: string
}

/** What a run of the CLI leaves: its output and its exit code. */
export interface CliOutcome {
  /** The text the run wrote to standard output. */
  readonly stdout: string
  /** The text the run wrote to standard error. */
  readonly stderr: string
  /** The exit code. */
  readonly code: number
}

/**
 * Runs a command of the host CLI in this process, and records the run as its entry does (see
 * `mainWith`): the same program, telemetry included, without the start of a process. The run gives
 * no script of its own, so it cannot start background work (a detached sync, the adoption of a
 * remote): a test of that starts {@link cliBundle}.
 */
export const runCli = (
  args: ReadonlyArray<string>,
  { cwd, env, stdin = "" }: CliProcess,
): Promise<CliOutcome> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const started = performance.now()
      const result = yield* run(args, { cwd, env, stdin: Effect.succeed(stdin) }, "host")
      yield* recordRun({
        command: commandName(args, COMMANDS),
        durationMs: performance.now() - started,
        exitCode: result.code,
        ...(result.errorTag === undefined ? {} : { errorTag: result.errorTag }),
        harness: harnessOf(env),
        env,
        cwd,
        script: join(cwd, "no-script.js"),
      })
      return { stdout: result.stdout, stderr: result.stderr, code: result.code }
    }),
  )
