import { join } from "node:path"

import { claudeConfigDirectory } from "@holyagent/core/setup/environment.ts"

import { readyProgram as readyIn } from "../../../runtime/src/native/aot.ts"

/**
 * The program written in Blood that this very build goes with, when the Claude Code plugin has made
 * it ready on this machine. Without it the tools do their work themselves.
 */
export const readyProgram = (
  env: Readonly<Record<string, string | undefined>>,
): string | undefined =>
  readyIn(join(claudeConfigDirectory(env), "plugins/data/holyagent-holyagent"), env)
