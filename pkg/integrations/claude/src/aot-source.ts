import { join } from "node:path"

import { sha256Hex } from "@holyagent/core/platform/index.ts"
import { Glob, TOML } from "bun"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import { generatedNote, PLUGIN_DIRECTORY, readSource, REPOSITORY } from "./files.ts"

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

/** The Blood sources, one pattern each: Bun's scan finds no file through braces that hold a `/`. */
const NATIVE_SOURCES = [
  "workspace.blood",
  "package.lock",
  "apps/holyagent/*.blood",
  "pkg/*/*.blood",
  "pkg/*/blood/*.blood",
]

/** The paths of the sources the program in Blood is made from, in a fixed order. */
export const nativePaths = (): ReadonlyArray<string> =>
  NATIVE_SOURCES.flatMap((pattern) => [...new Glob(pattern).scanSync(REPOSITORY)])
    .filter((path) => !path.endsWith("_tests.blood"))
    .toSorted()

/** Everything the program in Blood is made from: its sources, the compiler and the way it is run. */
const nativeSource = async (): Promise<string> => {
  const texts = nativePaths().map(async (path) => `${path}\n${await readSource(path)}`)
  const { tools, tasks } = TOML.parse(await readSource("mise.toml")) as {
    readonly tools: { readonly blood: string }
    readonly tasks: Readonly<Record<string, unknown>>
  }
  return JSON.stringify([tools.blood, tasks["build:blood"], ...(await Promise.all(texts))])
}

/**
 * The name of the builds of a source: the Bun that compiles it and the hash of the options, the
 * text and what the program in Blood is made from. A published build cannot be replaced, so a
 * change to any of them needs a new name.
 */
export const buildId = async (source: string): Promise<string> => {
  const parts = [...COMPILE_OPTIONS, source, await nativeSource()]
  return `${Bun.version}-${sha256Hex(parts.join("\n")).slice(0, 12)}`
}
