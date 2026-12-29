import { stat } from "node:fs/promises"
import { dirname } from "node:path"

/** The environment variables a child process is given. */
export type ChildEnv = Record<string, string>

/** The search path of a child process: the folders in `first`, then those of the system. */
export const searchPath = (first: ReadonlyArray<string>): string =>
  [...first, "/usr/bin", "/bin"].filter((folder) => folder !== "").join(":")

/** The search path of a child as an environment entry. */
export const pathEnv = (first: ReadonlyArray<string>): ChildEnv => ({ PATH: searchPath(first) })

/**
 * Whether the host runs a hook group for a tool name, by its documented matcher rules
 * (https://code.claude.com/docs/en/hooks, "Matcher patterns"): `*`, an empty or a missing matcher
 * matches every name; a matcher of only letters, digits, `_`, `-`, spaces, `,` and `|` is a list of
 * exact names; anything else is a JavaScript regular expression tested unanchored.
 */
export const hostMatches = (matcher: string | undefined, name: string): boolean => {
  if (matcher === undefined || matcher === "" || matcher === "*") return true
  if (/^[A-Za-z0-9_ ,|-]+$/.test(matcher))
    return matcher.split(/[,|]/).some((item) => item.trim() === name)
  return new RegExp(matcher).test(name)
}

/** The folder of the Bun that runs the tests. */
export const BUN_FOLDER = dirname(process.execPath)

/** True when the file can be run. */
export const isExecutable = async (path: string): Promise<boolean> =>
  ((await stat(path)).mode & 0o111) !== 0
