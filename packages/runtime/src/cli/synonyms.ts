import { roleTaskReading } from "@holyagent/core/domain/route.ts"

/** The outcomes `assignment close` takes. */
export const OUTCOMES = ["success", "failure", "errored", "interrupted", "stopped"] as const
/** One outcome of `assignment close`. */
export type Outcome = (typeof OUTCOMES)[number]

/** Words a caller uses for an outcome, and the outcome each one means. */
const OUTCOME_WORDS: Readonly<Record<string, Outcome>> = {
  accepted: "success",
  accept: "success",
  done: "success",
  complete: "success",
  completed: "success",
  succeeded: "success",
  successful: "success",
  passed: "success",
  failed: "failure",
  fail: "failure",
  error: "errored",
  crashed: "errored",
  interrupt: "interrupted",
  cancelled: "stopped",
  canceled: "stopped",
  aborted: "stopped",
  killed: "stopped",
}

/** What a flag value was read as, with the sentence that tells the caller so when it was a synonym. */
export interface Reading<A> {
  readonly value: A
  /** Set when the given text was a synonym, not the name itself (case aside). */
  readonly hint?: string
}

/**
 * Reads an `assignment close` outcome: the name in any case, or a word that means one of them
 * (`accepted`, `done`, `cancelled`), which comes with a hint saying how it was read. Nothing for a
 * word that means none, so the caller refuses it with the valid names.
 *
 * @example
 *   readOutcome("accepted") // success, with a hint to pass --accept <rationale> to accept it
 */
export const readOutcome = (given: string): Reading<Outcome> | undefined => {
  const word = given.trim().toLowerCase()
  const named = OUTCOMES.find((outcome) => outcome === word)
  if (named !== undefined) return { value: named }
  const meant = Object.hasOwn(OUTCOME_WORDS, word) ? OUTCOME_WORDS[word] : undefined
  if (meant === undefined) return undefined
  const acceptance =
    word === "accepted" || word === "accept"
      ? "; acceptance is its own step, so add --accept <rationale> to accept it from the report's evidence"
      : ""
  return { value: meant, hint: `--outcome ${given} was read as ${meant}${acceptance}` }
}

/**
 * Reads a `--role-task` the way the Assignment schema does and says so when it was the task alone
 * (`implementation` for `Worker.implementation`). Nothing when the text is no Role.task or task
 * name, which the schema refuses with the valid names.
 *
 * @example
 *   readRoleTask("implementation") // Worker.implementation, with a hint
 */
export const readRoleTask = (given: string): Reading<string> | undefined => {
  const reading = roleTaskReading(given)
  return reading !== undefined && "name" in reading
    ? { value: reading.name, hint: `--role-task ${given} was read as ${reading.name}` }
    : undefined
}
