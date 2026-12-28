import { hasCode } from "@holyagent/core/state/files.ts"
import { Effect } from "effect"

import { harnessOf } from "../telemetry/folder.ts"
import { commandName, recordRun } from "../telemetry/record.ts"
import type { Result } from "./engine.ts"
import { StdinMissing } from "./errors.ts"
import { stdin } from "./stdin.ts"
import type { CliSurface, Host } from "./types.ts"

// A reader that exits early (`holyagent plan | head -1`) closes the pipe; nobody is left to read
// the rest, so the run ends quietly instead of printing the stack of the failed write.
const brokenPipe = (cause: unknown) => hasCode(cause, "EPIPE")
for (const stream of [process.stdout, process.stderr])
  stream.on("error", (error) => {
    if (brokenPipe(error)) process.exit(0)
    throw error
  })

const write = (stream: NodeJS.WriteStream, text: string) =>
  Effect.try({ try: () => void stream.write(text), catch: (cause) => cause }).pipe(
    Effect.catch((cause) =>
      brokenPipe(cause) ? Effect.sync(() => process.exit(0)) : Effect.die(cause),
    ),
  )

/** The optional public boundary that presents the text written to each output stream. */
export type OutputPresentation = (
  text: string,
  kind: "stdout" | "stderr" | "progress",
  targetIsTty: boolean,
  layout?: Pick<Result, "setupResult" | "publicHelp" | "presented">,
) => Effect.Effect<string>

const plainOutput: OutputPresentation = (text) => Effect.succeed(text)

/** Runs the command line of an entry: the one function that runs commands for its surface. */
export type Runner = (
  argv: ReadonlyArray<string>,
  host: Host,
  surface: CliSurface,
) => Effect.Effect<Result>

/**
 * Runs one CLI entry with the commands of its `runner`, and sets the exit code of the process. Only
 * the public entry can display the interactive setup screen. Each entry passes its own runner and
 * the `commands` that runner runs, so it loads only the commands of its surface and still records
 * the run by name (see `recordRun`); the public installer is not recorded.
 */
export const mainWith = (
  runner: Runner,
  commands: ReadonlyArray<{ readonly path: ReadonlyArray<string> }>,
  interactiveSetup = false,
  surface: CliSurface = "host",
  installedPackageRoot?: string,
  present: OutputPresentation = plainOutput,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const argv = process.argv.slice(2)
      const terminal = {
        stdin: Boolean(process.stdin.isTTY),
        stdout: Boolean(process.stdout.isTTY),
      }
      const emit = (text: string) =>
        present(text, "progress", terminal.stdout).pipe(
          Effect.flatMap((output) => write(process.stdout, output)),
        )
      const result = yield* runner(
        argv,
        {
          cwd: process.cwd(),
          env: process.env,
          stdin:
            surface === "agent"
              ? Effect.fail(new StdinMissing({ reason: "stdin is unavailable" }))
              : stdin,
          ...(surface === "agent" ? {} : { emit }),
          ...(surface === "public" && installedPackageRoot !== undefined
            ? { installedPackageRoot }
            : {}),
          ...(surface === "host"
            ? {}
            : { packageManifest: new URL("../package.json", import.meta.url) }),
          ...(interactiveSetup
            ? {
                t3Workflow: true,
                terminal,
              }
            : {}),
        },
        surface,
      )
      const stdout = yield* present(result.stdout, "stdout", terminal.stdout, result)
      const stderr = yield* present(result.stderr, "stderr", Boolean(process.stderr.isTTY))
      yield* write(process.stdout, stdout)
      yield* write(process.stderr, stderr)
      process.exitCode = result.code
      // The public installer is not a hook or agent run, and has no plugin data folder. A run under
      // agy has no harness of its own in telemetry, so it is not recorded as another's.
      if (surface !== "public" && process.env["HOLYAGENT_HOST"] !== "agy")
        yield* recordRun({
          command: commandName(argv, commands),
          durationMs: performance.now(),
          exitCode: result.code,
          ...(result.errorTag === undefined ? {} : { errorTag: result.errorTag }),
          harness: harnessOf(process.env),
          env: process.env,
        })
    }),
  )
