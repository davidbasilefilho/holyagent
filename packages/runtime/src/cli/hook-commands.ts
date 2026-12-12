import type { Profile } from "./engine.ts"
import { HOOK_COMMANDS } from "./hook.ts"
import { TELEMETRY_COMMANDS } from "./telemetry.ts"

/**
 * What the plugin's hook entry runs: the `hook` commands, and the `telemetry` commands because the
 * session-start hook starts `telemetry sync` through the bundle that runs it (Pi and Codex start it
 * from the first command of an hour, through the CLI bundle). The telemetry repository, which runs
 * git, loads only when a `telemetry` command needs it.
 */
export const HOOK_PROFILE: Profile = { commands: [...TELEMETRY_COMMANDS, ...HOOK_COMMANDS] }
