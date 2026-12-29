import { copyFile, mkdir } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect } from "effect"

import { download, fetchRecord } from "../pkg/integrations/claude/src/aot-fetch.ts"
import {
  type AotRecord,
  GITHUB,
  programUrl,
  type Site,
} from "../pkg/integrations/claude/src/aot-record.ts"
import {
  buildId,
  COMPILE_OPTIONS,
  programSource,
} from "../pkg/integrations/claude/src/aot-source.ts"
import { NATIVE, PROBE, SYSTEM } from "../pkg/integrations/claude/src/aot.ts"
import { jsonText, REPOSITORY } from "../pkg/integrations/claude/src/files.ts"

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
    return yield* step("cannot name the build", () => buildId(source))
  })

/** Tries the program that `command` runs, packs it into `folder` and gives its part of the record. */
const pack = (folder: string, id: string, name: string, command: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const answer = yield* step("cannot run the build", () =>
      $`${command} ${PROBE}`.cwd(folder).quiet().text(),
    )
    if (answer !== PROBE) return yield* new AotError({ detail: `the build answered ${answer}` })
    const file = `${name}.aot`
    const bytes = yield* step("cannot read the build", () => Bun.file(join(folder, file)).bytes())
    yield* step("cannot write the build", () =>
      Bun.write(join(folder, `${file}.gz`), Bun.gzipSync(bytes, { level: 9 })),
    )
    return {
      [name]: {
        url: programUrl(GITHUB, id, name),
        sha256: Bun.CryptoHasher.hash("sha256", bytes, "hex"),
        size: bytes.byteLength,
      },
    }
  })

/**
 * Compiles the source in `folder` and the program in Blood for this system: each packed program as
 * `<name>.aot.gz`, and their part of the record as `<system>.json`. Each is run once first. The
 * compiler writes the paths it is given into the program, so they are relative: the same source
 * then gives the same bytes in any folder, which lets a later run finish a release that one left
 * incomplete.
 */
export const compile = (folder: string) =>
  Effect.gen(function* () {
    const source = yield* step("cannot read the source", () =>
      Bun.file(join(folder, SOURCE)).text(),
    )
    const id = yield* step("cannot name the build", () => buildId(source))
    const [program, native] = [`./${SYSTEM}.aot`, `./${NATIVE}.aot`]
    yield* step("cannot compile", () =>
      $`${process.execPath} build ${COMPILE_OPTIONS} ./${SOURCE} --outfile ${program}`
        .cwd(folder)
        .quiet(),
    )
    yield* step("cannot build the program in Blood", async () => {
      await $`bunx --no-install mise run build:blood`.cwd(REPOSITORY).quiet()
      await copyFile(join(REPOSITORY, "dist/holyagent"), join(folder, native))
    })
    const record: AotRecord = {
      id,
      bun: Bun.revision,
      systems: {
        ...(yield* pack(folder, id, SYSTEM, [process.execPath, "--aot-program-file", program])),
        ...(yield* pack(folder, id, NATIVE, [native])),
      },
    }
    yield* step("cannot write the record", () =>
      Bun.write(join(folder, `${SYSTEM}.json`), jsonText(record)),
    )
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
