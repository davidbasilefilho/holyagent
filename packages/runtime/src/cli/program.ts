import type { Effect } from "effect"

import { renderSetupResult, SetupResult } from "../setup/tui/result-file.ts"
import { AGENT_PROFILE } from "./agent-commands.ts"
import { COMMANDS } from "./commands.ts"
import { type Profile, type Result, runWith } from "./engine.ts"
import { publicCommandHelp } from "./public-help.ts"
import { PUBLIC_MAINTENANCE_COMMANDS } from "./public-maintenance.ts"
import { SETTINGS_COMMANDS } from "./settings.ts"
import { PUBLIC_SETUP_COMMANDS, SETUP_COMMANDS } from "./setup.ts"
import type { Command } from "./types.ts"
import type { CliSurface, Host } from "./types.ts"

export { encodeRecord } from "../toon.ts"
export { renderRecord, type Result } from "./engine.ts"

const [, hostDoctor] = SETUP_COMMANDS
const publicCommands: ReadonlyArray<Command> = [
  ...PUBLIC_SETUP_COMMANDS,
  {
    ...hostDoctor,
    notes: hostDoctor.notes.filter((note) => !/internal Claude|claude\.ai cloud/.test(note)),
  },
  ...PUBLIC_MAINTENANCE_COMMANDS,
  ...SETTINGS_COMMANDS,
]

const profiles: Readonly<Record<CliSurface, Profile>> = {
  host: { commands: COMMANDS },
  agent: AGENT_PROFILE,
  public: {
    commands: publicCommands,
    publicView: {
      isSetupResult: (output): output is SetupResult => output instanceof SetupResult,
      render: renderSetupResult,
      commandHelp: publicCommandHelp,
    },
  },
}

/**
 * Runs one command line with the selected presentation and the full command set of the surface. It
 * returns one result, including exit 2 for invalid input, 3 for a refused operation and 4 for state
 * or I/O errors. The entries that load less (`hook-main.ts`, `agent-main.ts`) run the same engine
 * with the commands of one surface.
 */
export const run = (
  argv: ReadonlyArray<string>,
  host: Host,
  surface: CliSurface = "host",
): Effect.Effect<Result> => runWith(argv, host, surface, profiles[surface])
