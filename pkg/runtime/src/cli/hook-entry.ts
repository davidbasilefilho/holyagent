import { Effect, Schema } from "effect"

import { recordRun } from "../telemetry/record.ts"
import { describeFailure, plainText } from "./errors.ts"
import { Payload } from "./hook-payload.ts"
import { nonBlank, stdin } from "./stdin.ts"

/**
 * Runs the small entry of one hook: reads the host's payload from stdin, writes the stdout `reply`
 * gives for it and sets the exit code. It answers exactly as `holyagent hook <name>` does (the same
 * payload, the same stdout, the same failure line on stderr and exit code 1), but the entry loads
 * only what its `reply` needs, not the whole CLI, which is most of what a start of the bundle
 * costs. The run is recorded as `hook <name>` once the reply is written, through the record module
 * alone: the telemetry repository and its git sync are not loaded here.
 */
export const runHookEntry = (
  name: string,
  reply: (payload: typeof Payload.Type) => Effect.Effect<string>,
) =>
  Effect.runPromise(
    stdin.pipe(
      nonBlank,
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Payload))),
      Effect.flatMap(reply),
      Effect.map((stdout) => ({
        stdout: plainText(stdout),
        stderr: "",
        code: 0,
        errorTag: undefined as string | undefined,
      })),
      Effect.catch((error) => {
        const { tag, message } = describeFailure(error)
        return Effect.succeed({
          stdout: "",
          stderr: `holyagent hook ${name}: ${message}\n`,
          code: 1,
          errorTag: tag as string | undefined,
        })
      }),
      Effect.tap((result) =>
        Effect.sync(() => {
          process.stdout.write(result.stdout)
          process.stderr.write(result.stderr)
          process.exitCode = result.code
        }),
      ),
      Effect.flatMap(({ code, errorTag }) =>
        recordRun({
          command: `hook ${name}`,
          durationMs: performance.now(),
          exitCode: code,
          ...(errorTag === undefined ? {} : { errorTag }),
          harness: "claude",
          env: process.env,
        }),
      ),
    ),
  )
