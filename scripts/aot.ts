import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect } from "effect"

import {
  buildId,
  BUILDS_FILE,
  decodeBuilds,
  programSource,
} from "../packages/integrations/claude/src/aot-builds.ts"
import { type Build, type Builds, PROBE, SYSTEM } from "../packages/integrations/claude/src/aot.ts"
import { jsonText, REPOSITORY } from "../packages/integrations/claude/src/files.ts"

// The ahead-of-time builds of the plugin's scripts (docs/maintain/aot-builds.md). The workflow runs
// `source` once and `compile` on each system; a person runs `pin`.

/** The builds could not be made or their checksums not be fetched. */
export class AotError extends Data.TaggedError("AotError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

const RELEASES = "https://github.com/davidbasilefilho/holyagent/releases/download"
const SOURCE = "holyagent.js"

const step = <A>(detail: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AotError({ detail: `${detail}: ${String(cause)}` }),
  })

/** The release that holds the builds named `id`. */
export const releaseUrl = (id: string): string => `${RELEASES}/aot-${id}`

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
 * Compiles the source in `folder` for this system: the packed program as `<system>.aot.gz` and what
 * the plugin needs to accept it as `<system>.json`. The program is run once first. The compiler
 * writes the paths it is given into the program, so they are relative: the same source then gives
 * the same bytes in any folder.
 */
export const compile = (folder: string) =>
  Effect.gen(function* () {
    const source = yield* step("cannot read the source", () =>
      Bun.file(join(folder, SOURCE)).text(),
    )
    const id = buildId(source)
    const program = `${SYSTEM}.aot`
    yield* step("cannot compile", () =>
      $`${process.execPath} build --compile --aot --no-compile-runtime ./${SOURCE} --outfile ./${program}`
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
    const build: Build = {
      url: `${releaseUrl(id)}/${program}.gz`,
      sha256: Bun.CryptoHasher.hash("sha256", bytes, "hex"),
      size: bytes.byteLength,
    }
    const builds: Builds = { id, bun: Bun.revision, systems: { [SYSTEM]: build } }
    yield* step("cannot write the build", async () => {
      await Bun.write(join(folder, `${program}.gz`), Bun.gzipSync(bytes, { level: 9 }))
      await Bun.write(join(folder, `${SYSTEM}.json`), jsonText(builds))
    })
    return builds
  })

/**
 * Commits the plugin to the published builds of its current JavaScript, once CI has made them. The
 * build of this system is made again here and has to be the same, because whoever can write to the
 * repository's releases could have replaced the files and their checksums before this.
 */
const pin = Effect.gen(function* () {
  const id = buildId(yield* programSource)
  const url = `${releaseUrl(id)}/builds.json`
  const builds = yield* step(`cannot read ${url}`, async () => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.text()
  }).pipe(Effect.flatMap(decodeBuilds))
  if (builds.id !== id) return yield* new AotError({ detail: `${url} is for ${builds.id}` })
  const folder = yield* step("cannot make a folder", () =>
    mkdtemp(join(tmpdir(), "holyagent-aot-")),
  )
  yield* writeSource(folder)
  const own = yield* compile(folder)
  if (own.systems[SYSTEM]?.sha256 !== builds.systems[SYSTEM]?.sha256)
    return yield* new AotError({
      detail: `the published build for ${SYSTEM} is not the one this machine makes (${folder})`,
    })
  yield* step("cannot remove the folder", () => rm(folder, { recursive: true, force: true }))
  yield* step(`cannot write ${BUILDS_FILE}`, () =>
    Bun.write(join(REPOSITORY, BUILDS_FILE), jsonText(builds)),
  )
  return `${id}: ${Object.keys(builds.systems).join(", ")}`
})

const main = ([command, folder]: ReadonlyArray<string>) => {
  if (command === "pin" && folder === undefined) return pin
  if (folder !== undefined && command === "source")
    return step("cannot make the folder", () => mkdir(folder, { recursive: true })).pipe(
      Effect.andThen(writeSource(folder)),
    )
  if (folder !== undefined && command === "compile")
    return compile(folder).pipe(Effect.map(({ id }) => id))
  return Effect.fail(new AotError({ detail: "Expected source <folder>, compile <folder> or pin" }))
}

if (import.meta.main)
  await Effect.runPromise(main(Bun.argv.slice(2)).pipe(Effect.flatMap(Console.log)))
