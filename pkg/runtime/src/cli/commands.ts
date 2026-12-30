import { VCS_COMMANDS } from "../vcs/commands.ts"
import { AIM_COMMANDS } from "./aim.ts"
import { ASSIGNMENT_COMMANDS } from "./assignment.ts"
import { BROWSER_SERVER_COMMANDS } from "./browser-server.ts"
import { HILLCLIMB_COMMANDS } from "./hillclimb.ts"
import { HOOK_COMMANDS } from "./hook.ts"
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
import { HARNESS_SETUP_COMMANDS, SETUP_COMMANDS } from "./setup.ts"
import { STATE_COMMANDS } from "./state.ts"
import { TELEMETRY_STATUS, TELEMETRY_SUBCOMMANDS } from "./telemetry.ts"
import type { Command } from "./types.ts"
import { USAGE_COMMANDS } from "./usage.ts"

/** Every command, in the order the help lists them. */
export const COMMANDS: ReadonlyArray<Command> = [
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
  // Before the bare `setup`, whose path is a prefix of it: the first match runs.
  SETUP_STATUS,
  ...HARNESS_SETUP_COMMANDS,
  ...SETUP_COMMANDS,
  ...SETTINGS_COMMANDS,
  ...STATE_COMMANDS,
  ...BROWSER_SERVER_COMMANDS,
  ...VCS_COMMANDS,
  ...TELEMETRY_SUBCOMMANDS,
  ...USAGE_COMMANDS,
  TELEMETRY_STATUS,
  ...HOOK_COMMANDS,
]
