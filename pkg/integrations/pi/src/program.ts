import { existsSync } from "node:fs"
import { join } from "node:path"

import { claudeConfigDirectory } from "@holyagent/core/setup/environment.ts"

import { AOT_VARIABLE, NATIVE, nativeApproval, programFile } from "../../claude/src/aot.ts"

// The build puts the name of its own program here (see `extension` in generate.ts).
declare const AOT_ID: string

/**
 * The program written in Blood that this very build goes with, when it is ready on this machine.
 * The Claude Code plugin downloads and checks it into its data folder
 * (docs/maintain/aot-builds.md); this only looks there. Without it, and with `HOLYAGENT_AOT=off`,
 * the tools do their work themselves.
 */
export const readyProgram = (
  env: Readonly<Record<string, string | undefined>>,
): string | undefined => {
  if (typeof AOT_ID === "undefined" || env[AOT_VARIABLE]?.trim().toLowerCase() === "off")
    return undefined
  const data = join(claudeConfigDirectory(env), "plugins/data/holyagent-holyagent/aot")
  const program = programFile(data, AOT_ID, NATIVE)
  return existsSync(program) && existsSync(nativeApproval(program)) ? program : undefined
}
