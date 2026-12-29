import { spawnProcess } from "@holyagent/core/platform/process.ts"
import { Data, Effect, Option, Schema } from "effect"

/** How the program written in Blood is asked for an operation, for the agent of one host. */
export interface OperationCall {
  /** The path of the program. */
  readonly program: string
  readonly host: string
  readonly cwd: string
  readonly env: Readonly<Record<string, string | undefined>>
  /** The operation as `CAPABILITIES` names it, such as `intent create`. */
  readonly command: string
  readonly input: unknown
}

const Answer = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ done: Schema.Unknown }),
    Schema.Struct({
      failed: Schema.Struct({ tag: Schema.String, message: Schema.String }),
    }),
    Schema.Struct({ unknown: Schema.Literal(true) }),
  ]),
)

/** An operation that began in the program and did not get through, with the tag it has in this code. */
class OperationFailed extends Error {
  constructor(tag: string, message: string) {
    super(message)
    this.name = tag
  }
}

/** The program ended without an answer, so nobody knows how far it got. */
export class NoAnswer extends Data.TaggedError("NoAnswer")<{ readonly code: number }> {
  /** The description shown to the user. */
  override get message() {
    return `The HolyAgent program ended with ${this.code} and no answer; a state update may have completed. Reconcile state before retrying.`
  }
}

/**
 * Asks the program for an operation. `undefined` when it does not know the operation or the input,
 * or could not start: nothing was changed then, so the caller does the operation itself. Every
 * other end is the answer, because the program may have written. An interruption ends the program,
 * and what git it runs goes on to its own end, so no commit is cut short.
 */
export const askProgram = ({ program, host, cwd, env, command, input }: OperationCall) =>
  Effect.gen(function* () {
    const started = yield* Effect.option(
      Effect.try(() =>
        spawnProcess({
          cmd: [program, "operation", host, command],
          cwd,
          env,
          stdin: new TextEncoder().encode(JSON.stringify(input)),
          stderr: "ignore",
        }),
      ),
    )
    if (Option.isNone(started)) return undefined
    const child = started.value
    const [text, code] = yield* Effect.all(
      [Effect.promise(() => new Response(child.stdout).text()), Effect.promise(() => child.exited)],
      { concurrency: 2 },
    ).pipe(
      Effect.onInterrupt(() =>
        Effect.promise(() => {
          child.kill()
          return child.exited
        }),
      ),
    )
    const answer = yield* Schema.decodeUnknownEffect(Answer)(text).pipe(
      Effect.mapError(() => new NoAnswer({ code })),
    )
    if ("failed" in answer)
      return yield* Effect.fail(new OperationFailed(answer.failed.tag, answer.failed.message))
    return "done" in answer ? { done: answer.done } : undefined
  })
