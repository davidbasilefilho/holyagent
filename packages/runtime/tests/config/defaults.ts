import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { Effect } from "effect"

/** The config with every setting at its default, resolved once for the tests that compare to it. */
export const DEFAULT_CONFIG = await Effect.runPromise(defaultConfig)
