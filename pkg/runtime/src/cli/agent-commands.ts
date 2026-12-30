import { VCS_COMMANDS } from "../vcs/commands.ts"
import { adaptAgentInput, agentInputHelp } from "./agent-input.ts"
import { AGY_SESSION_START, AGY_TOOL_GATE } from "./agy-session-hook.ts"
import { AIM_COMMANDS } from "./aim.ts"
import { ASSIGNMENT_COMMANDS } from "./assignment.ts"
import { CODEX_CLOUD_SETUP } from "./codex-cloud.ts"
import type { Profile } from "./engine.ts"
import { HILLCLIMB_COMMANDS } from "./hillclimb.ts"
import { ASSIGNMENT_SNOOZE_COMMANDS, INTENT_COMMANDS } from "./intent.ts"
import { LEASE_COMMANDS } from "./lease.ts"
import { MACHINE_COMMANDS } from "./machine.ts"
import { MIGRATE_COMMANDS } from "./migrate.ts"
import { NOTE_COMMANDS } from "./note.ts"
import { OVERVIEW_COMMANDS } from "./overview.ts"
import { RENDER_COMMANDS } from "./render.ts"
import { SESSION_COMMANDS } from "./session.ts"
import { SETTINGS_COMMANDS } from "./settings.ts"
import { SETUP_STATUS } from "./setup-status.ts"
import { STATE_COMMANDS } from "./state.ts"
import { TELEMETRY_STATUS, TELEMETRY_SUBCOMMANDS } from "./telemetry.ts"
import type { Command } from "./types.ts"
import { USAGE_COMMANDS } from "./usage.ts"

/**
 * The commands of the agent surface, in the order of {@link COMMANDS}: every command except the
 * setup, doctor, hook and browser-server groups, which the agent CLI never runs, and then the Codex
 * cloud setup, `setup status` and the hooks of the Antigravity plugin. Listed from the groups
 * themselves, so the agent CLI never loads the setup screen or the hooks to find them; a test keeps
 * the list equal to the filtered {@link COMMANDS}.
 */
export const AGENT_COMMANDS: ReadonlyArray<Command> = [
  ...INTENT_COMMANDS,
  ...HILLCLIMB_COMMANDS,
  ...ASSIGNMENT_COMMANDS,
  ...LEASE_COMMANDS,
  ...AIM_COMMANDS,
  ...NOTE_COMMANDS,
  ...SESSION_COMMANDS,
  ...ASSIGNMENT_SNOOZE_COMMANDS,
  ...OVERVIEW_COMMANDS,
  ...MACHINE_COMMANDS,
  ...RENDER_COMMANDS,
  ...MIGRATE_COMMANDS,
  ...SETTINGS_COMMANDS,
  ...STATE_COMMANDS,
  ...VCS_COMMANDS,
  ...TELEMETRY_SUBCOMMANDS,
  ...USAGE_COMMANDS,
  TELEMETRY_STATUS,
  CODEX_CLOUD_SETUP,
  SETUP_STATUS,
  AGY_SESSION_START,
  AGY_TOOL_GATE,
]

/** What the agent CLI runs: its commands and the adapters of its flag input. */
export const AGENT_PROFILE: Profile = {
  commands: AGENT_COMMANDS,
  agent: { adapt: adaptAgentInput, help: agentInputHelp },
}
