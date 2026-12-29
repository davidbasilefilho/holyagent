import { Effect } from "effect"

/**
 * Loads the settings module on demand. It carries the config schema, which is large, so only a
 * command that reads or writes a setting loads it, and only when it runs: a caller that imports
 * `settings.ts` statically puts the schema in every bundle that reaches it.
 */
export const loadSettings = () => Effect.promise(() => import("./settings.ts"))
