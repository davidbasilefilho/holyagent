import { Data } from "effect"

/**
 * A setup or doctor step could not start or finish, such as a settings file that is not a JSON
 * object. The message names the file and the cause; the step turns it into a `!` report line, so
 * the steps after it still run.
 */
export class SetupFailure extends Data.TaggedError("SetupFailure")<{
  readonly message: string
}> {}

/**
 * The message of an unknown error, for a report line: an `Error`'s message, else the value as text.
 * One definition for every step that turns a caught failure into a `!` line.
 */
export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * What went wrong in an error of a step that keeps its cause in a `detail` field, without the step
 * wrapper that the error's own message adds around it; the {@link errorMessage} of anything else.
 */
export const errorDetail = (error: unknown): string =>
  typeof error === "object" && error !== null && "detail" in error
    ? String(error.detail)
    : errorMessage(error)
