import type { Profile } from "./engine.ts"
import { HOOK_COMMANDS } from "./hook.ts"

/** What the plugin's hook entry runs: the `hook` commands alone, with none of the rest of the CLI. */
export const HOOK_PROFILE: Profile = { commands: HOOK_COMMANDS }
