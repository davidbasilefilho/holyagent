import { mkdir } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect } from "effect"

import { download, fetchRecord } from "../packages/integrations/claude/src/aot-fetch.ts"
import {
  type AotRecord,
  GITHUB,
  programUrl,
  type Site,
} from "../packages/integrations/claude/src/aot-record.ts"
import {
  buildId,
  COMPILE_OPTIONS,
  programSource,
} from "../packages/integrations/claude/src/aot-source.ts"
import { PROBE, SYSTEM } from "../packages/integrations/claude/src/aot.ts"
import { jsonText } from "../packages/integrations/claude/src/files.ts"

// The ahead-of-time builds of the plugin's scripts (docs/maintain/aot-builds.md). The workflow runs
// `source` and `published` once and `compile` on each system.

/** The builds could not be made. */
export class AotError extends Data.TaggedError("AotError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

const SOURCE = "holyagent.js"

const step = <A>(detail: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AotError({ detail: `${detail}: ${String(cause)}` }),
  })

/** Writes the JavaScript to compile into `folder` and gives the name of its builds. */
export const writeSource = (folder: string) =>
  Effect.gen(function* () {
    const source = yield* programSource
    yield* step("cannot write the source", () =>
      Bun.write(join(folder, SOURCE), source, { createPath: true }),
    )
    return buildId(source)
  })

/**
 * Compiles the source in `folder` for this system: the packed program as `<system>.aot.gz` and its
 * part of the record as `<system>.json`. The program is run once first. The compiler writes the
 * paths it is given into the program, so they are relative: the same source then gives the same
 * bytes in any folder, which lets a later run finish a release that one left incomplete.
 */
export const compile = (folder: string) =>
  Effect.gen(function* () {
    const source = yield* step("cannot read the source", () =>
      Bun.file(join(folder, SOURCE)).text(),
    )
    const id = buildId(source)
    const program = `${SYSTEM}.aot`
    yield* step("cannot compile", () =>
      $`${process.execPath} build ${COMPILE_OPTIONS} ./${SOURCE} --outfile ./${program}`
        .cwd(folder)
        .quiet(),
    )
    const answer = yield* step("cannot run the build", () =>
      $`${process.execPath} --aot-program-file ./${program} ${PROBE}`.cwd(folder).quiet().text(),
    )
    if (answer !== PROBE) return yield* new AotError({ detail: `the build answered ${answer}` })
    const bytes = yield* step("cannot read the build", () =>
      Bun.file(join(folder, program)).bytes(),
    )
    const record: AotRecord = {
      id,
      bun: Bun.revision,
      systems: {
        [SYSTEM]: {
          url: programUrl(GITHUB, id, SYSTEM),
          sha256: Bun.CryptoHasher.hash("sha256", bytes, "hex"),
          size: bytes.byteLength,
        },
      },
    }
    yield* step("cannot write the build", async () => {
      await Bun.write(join(folder, `${program}.gz`), Bun.gzipSync(bytes, { level: 9 }))
      await Bun.write(join(folder, `${SYSTEM}.json`), jsonText(record))
    })
    return record
  })

/**
 * Whether the builds named `id` are recorded and every program of the record is in its release,
 * read and checked as the plugin does. Anything that keeps the plugin from them is a no, so a run
 * that stopped halfway is finished by the next one.
 */
export const published = (id: string, site: Site = GITHUB) =>
  fetchRecord(id, site).pipe(
    Effect.flatMap(({ systems }) =>
      Effect.forEach(Object.values(systems), download, { discard: true }),
    ),
    Effect.as(true),
    Effect.catch(({ reason }) =>
      Console.error(`${id} is not published: ${reason}`).pipe(Effect.as(false)),
    ),
  )

const main = ([command, argument]: ReadonlyArray<string>) => {
  if (argument !== undefined && command === "source")
    return step("cannot make the folder", () => mkdir(argument, { recursive: true })).pipe(
      Effect.andThen(writeSource(argument)),
    )
  if (argument !== undefined && command === "compile")
    return compile(argument).pipe(Effect.map(({ id }) => id))
  if (argument !== undefined && command === "published")
    return published(argument).pipe(Effect.map(String))
  return Effect.fail(
    new AotError({ detail: "Expected source <folder>, compile <folder> or published <id>" }),
  )
}

if (import.meta.main)
  await Effect.runPromise(main(Bun.argv.slice(2)).pipe(Effect.flatMap(Console.log)))
