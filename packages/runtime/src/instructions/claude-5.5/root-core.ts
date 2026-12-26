/**
 * The file of `shared/` that holds the order of precedence, as a path relative to `root/` and to
 * `specialist/`. The root core and the specialist text both embed it, so the rule has one source.
 */
export const PRECEDENCE_FILE = "../shared/precedence.md"

/**
 * The file of `shared/` that holds the writing rule, as a path relative to `root/` and to
 * `specialist/`. The root core and the specialist text both embed it, so the rule has one source.
 */
export const WRITING_FILE = "../shared/writing.md"

/**
 * The file of `shared/` that holds what state records say, as a path relative to `root/` and to
 * `specialist/`. The root prompt embeds it right after the core and the specialist text embeds it
 * too, so the rule has one source; it stays out of the core, which has to fit the session-start
 * budget.
 */
export const RECORDS_FILE = "../shared/records.md"

/**
 * The files that make up the core of the root rules, in the order they open the root prompt, as
 * paths relative to `root/`. A session whose main thread is not the root gets these and nothing
 * else of the prompt, so they stay together.
 */
export const ROOT_CORE_FILES: ReadonlyArray<string> = [
  "identity.md",
  PRECEDENCE_FILE,
  WRITING_FILE,
  "delegating.md",
  "dispatch.md",
  "task-list.md",
]
