import { join } from "node:path"

import { sha256Hex } from "@holyagent/core/platform/index.ts"
import { Effect, Schema } from "effect"

import { bundleModule } from "../../../runtime/src/bundle.ts"
import type { Builds } from "./aot.ts"
import { generatedNote, PLUGIN_DIRECTORY, readSource, REPOSITORY } from "./files.ts"

/** The committed checksums of the published builds, relative to the repository root. */
export const BUILDS_FILE = `${PLUGIN_DIRECTORY}/src/aot-builds.json`

const PROGRAM = `${PLUGIN_DIRECTORY}/src/program.ts`

const BuildsSchema: Schema.Codec<Builds> = Schema.Struct({
  id: Schema.String,
  bun: Schema.String,
  systems: Schema.Record(
    Schema.String,
    Schema.Struct({ url: Schema.String, sha256: Schema.String, size: Schema.Int }),
  ),
})

/** Reads the builds from the text of {@link BUILDS_FILE}, or of the `builds.json` of a release. */
export const decodeBuilds = Schema.decodeUnknownEffect(Schema.fromJsonString(BuildsSchema), {
  onExcessProperty: "error",
})

/** The builds whose checksums are committed; they may be of an older source. */
export const committedBuilds = Effect.promise(() => readSource(BUILDS_FILE)).pipe(
  Effect.flatMap(decodeBuilds),
)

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
