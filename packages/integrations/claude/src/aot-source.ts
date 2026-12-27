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

/** The options of `bun build` that every system compiles with. */
export const COMPILE_OPTIONS = ["--compile", "--aot", "--no-compile-runtime"] as const

/**
 * The name of the builds of a source: the Bun that compiles it and the hash of the options and the
 * text. A published build cannot be replaced, so a change to either needs a new name.
 */
export const buildId = (source: string): string =>
  `${Bun.version}-${sha256Hex([...COMPILE_OPTIONS, source].join("\n")).slice(0, 12)}`
