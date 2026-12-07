import { COMMANDS } from "./commands.ts"
import { mainWith, type OutputPresentation } from "./entry-core.ts"
import { run } from "./program.ts"
import type { CliSurface } from "./types.ts"

export type { OutputPresentation } from "./entry-core.ts"

/** The `holyagent` entry point: runs the command line of the process and sets its exit code. */
export const main = (
  interactiveSetup = false,
  surface: CliSurface = "host",
  installedPackageRoot?: string,
  present?: OutputPresentation,
) => mainWith(run, COMMANDS, interactiveSetup, surface, installedPackageRoot, present)
