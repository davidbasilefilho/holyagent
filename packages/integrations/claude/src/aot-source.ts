import { join } from "node:path"

import { sha256Hex } from "@holyagent/core/platform/index.ts"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import { generatedNote, PLUGIN_DIRECTORY, REPOSITORY } from "./files.ts"

const PROGRAM = `${PLUGIN_DIRECTORY}/src/program.ts`

/**
 * The JavaScript that is compiled ahead of time: the plugin's launched scripts in one file, the
 * same on every machine. Bundled first because the compiler runs no macros.
 */
export const programSource = bundleModule(join(REPOSITORY, PROGRAM), {
  target: "bun",
  note: generatedNote(PROGRAM),
})

/** The name of the builds of a source: the Bun that compiles it and the hash of its text. */
export const buildId = (source: string): string =>
  `${Bun.version}-${sha256Hex(source).slice(0, 12)}`
