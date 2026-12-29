import { Data, Effect, Schema } from "effect"

import { NATIVE, SYSTEM } from "./aot.ts"

/** The ahead-of-time build could not be made ready; the plugin keeps using its JavaScript. */
export class AotUnavailable extends Data.TaggedError("AotUnavailable")<{
  readonly reason: string
}> {}

const Build = Schema.Struct({
  /** The gzip file of the release. */
  url: Schema.String,
  /** The SHA-256 of the program once unpacked, in hexadecimal. */
  sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  /** The size of the program once unpacked, in bytes. */
  size: Schema.Int.check(Schema.isGreaterThan(0)),
})
/** The published program of one system: where it is, and its checksum and size once unpacked. */
export type Build = typeof Build.Type

const AotRecord = Schema.Struct({
  /** Names the sources, the tools and the options the programs were made from (see `buildId`). */
  id: Schema.String,
  /** The `Bun.revision` that made those in JavaScript, the only one that runs them. */
  bun: Schema.String,
  /** The programs in JavaScript by `SYSTEM`, and those in Blood by `NATIVE`. */
  systems: Schema.Record(Schema.String, Build),
})
/** What CI recorded of the programs of one id, once, as the `builds.json` of the id's tag. */
export type AotRecord = typeof AotRecord.Type

/** Where the tags' files and the releases' files are read. */
export interface Site {
  /** What `/<tag>/builds.json` follows. */
  readonly records: string
  /** What `/<tag>/<file>` follows. */
  readonly releases: string
}

/** The only site a built plugin reads. */
export const GITHUB: Site = {
  records: "https://raw.githubusercontent.com/davidbasilefilho/holyagent",
  releases: "https://github.com/davidbasilefilho/holyagent/releases/download",
}

/** The tag that holds the record of `id`, and the release that holds its programs. */
const tagOf = (id: string): string => `holyagent-aot-${id}`

/** Where the record of `id` is. The full name asks for the tag, never for a branch named like it. */
export const recordUrl = ({ records }: Site, id: string): string =>
  `${records}/refs/tags/${tagOf(id)}/builds.json`

/** Where the packed program of `id` for `system` is. */
export const programUrl = ({ releases }: Site, id: string, system: string): string =>
  `${releases}/${tagOf(id)}/${system}.aot.gz`

/** Reads a record, and refuses one of another id or that names a file outside the id's release. */
export const decodeRecord = (text: string, id: string, site: Site) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(AotRecord), { onExcessProperty: "error" })(
    text,
  ).pipe(
    Effect.mapError(
      (error) => new AotUnavailable({ reason: `the record is not one: ${String(error)}` }),
    ),
    Effect.filterOrFail(
      (record) => record.id === id,
      (record) => new AotUnavailable({ reason: `the record is for ${record.id}, not ${id}` }),
    ),
    Effect.filterOrFail(
      ({ systems }) =>
        Object.entries(systems).every(([system, { url }]) => url === programUrl(site, id, system)),
      () => new AotUnavailable({ reason: `the record names a file outside the release of ${id}` }),
    ),
  )

/** The program named `program` that this Bun and this system can run. */
export const buildFor = (
  { bun, systems }: AotRecord,
  program = SYSTEM,
): Effect.Effect<Build, AotUnavailable> => {
  const build = program === NATIVE || Bun.revision === bun ? systems[program] : undefined
  return build === undefined
    ? Effect.fail(new AotUnavailable({ reason: "there is no build for this Bun and system" }))
    : Effect.succeed(build)
}
