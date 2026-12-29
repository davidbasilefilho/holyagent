/** Filters omitted and undefined process environment entries. */
export const definedEnv = (
  env: Readonly<Record<string, string | undefined>>,
  omit: ReadonlySet<string> = new Set(),
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && !omit.has(entry[0]),
    ),
  )

/**
 * Matches known runtime-owned identities without matching similar human names; the one check of the
 * commit commands, shared so the state commits and the user's commits refuse the same agents.
 */
export { looksLikeAgent } from "../vcs/identity.ts"
