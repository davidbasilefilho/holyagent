import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs"
import { basename, join } from "node:path"
import { gunzipSync } from "node:zlib"

import { sha256Hex } from "@holyagent/core/platform/index.ts"
import { spawnProcess } from "@holyagent/core/platform/process.ts"
import { writeFileAtomic } from "@holyagent/core/setup/atomic-file.ts"
import { Data, Effect } from "effect"

import { approval, type Build, buildFor, type Builds, isStored, PROBE, programFile } from "./aot.ts"

/** The ahead-of-time build could not be made ready; the plugin keeps using its JavaScript. */
export class AotUnavailable extends Data.TaggedError("AotUnavailable")<{
  readonly reason: string
}> {}

const DOWNLOAD_MS = 5 * 60 * 1000
/** How long a build of another copy of the plugin is kept: an open session may still start from it. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000

const attempt = <A>(reason: string, run: () => A | Promise<A>) =>
  Effect.tryPromise({
    try: async () => run(),
    catch: (cause) => new AotUnavailable({ reason: `${reason}: ${String(cause)}` }),
  })

const isWhole = (bytes: Uint8Array, { sha256, size }: Build) =>
  bytes.byteLength === size && sha256Hex(bytes) === sha256

const download = (build: Build) =>
  Effect.gen(function* () {
    const packed = yield* attempt(`cannot download ${build.url}`, async () => {
      const response = await fetch(build.url, { signal: AbortSignal.timeout(DOWNLOAD_MS) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      // Packed it is smaller than unpacked, so a file that goes on past that is not the build.
      const chunks: Array<Uint8Array> = []
      let read = 0
      for await (const chunk of response.body ?? []) {
        read += chunk.byteLength
        if (read > build.size) throw new Error("it is larger than the build")
        chunks.push(chunk)
      }
      return Buffer.concat(chunks)
    })
    // The limit keeps a wrong file from unpacking into more than the program can be.
    const program = yield* attempt("cannot unpack the download", () =>
      gunzipSync(packed, { maxOutputLength: build.size }),
    )
    if (!isWhole(program, build))
      return yield* new AotUnavailable({ reason: `${build.url} does not match its checksum` })
    return program
  })

/** Runs the program once: a Bun of the same version can still refuse it (musl, baseline). */
const tryOut = (program: string) =>
  attempt("cannot run the build", async () => {
    const child = spawnProcess({
      cmd: [process.execPath, "--aot-program-file", program, PROBE],
      stderr: "ignore",
      windowsHide: true,
    })
    const [code, answer] = await Promise.all([child.exited, new Response(child.stdout).text()])
    if (code !== 0 || answer !== PROBE) throw new Error(`exit code ${code}`)
  })

/**
 * The approval that fits the program on disk, once its content is checked; undefined when it is not
 * the build. The approval is named before the read, so it cannot fit a file put in place later.
 */
const verified = (program: string, build: Build) =>
  attempt("cannot read the build", () => {
    const approved = approval(program, build)
    return approved !== undefined && isWhole(readFileSync(program), build) ? approved : undefined
  })

/** Takes back every approval of the program, those of other Buns included. */
const disapprove = (folder: string, program: string) =>
  attempt("cannot remove an approval", () => {
    if (!existsSync(folder)) return
    for (const name of readdirSync(folder))
      if (isStored(name) && name.startsWith(basename(program)) && name.endsWith(".ok"))
        rmSync(join(folder, name), { force: true })
  })

/** Has the system write the file to the disk, so a crash cannot leave it damaged but approved. */
const flush = (file: string) =>
  attempt("cannot flush the build", () => {
    const open = openSync(file, "r+")
    try {
      fsyncSync(open)
    } finally {
      closeSync(open)
    }
  })

const removeOld = (folder: string, builds: Builds) =>
  attempt("cannot remove an old build", () => {
    for (const name of readdirSync(folder)) {
      if (!isStored(name) || name.startsWith(builds.id)) continue
      const path = join(folder, name)
      const file = lstatSync(path)
      if (file.isFile() && Date.now() - file.mtimeMs > KEEP_MS) rmSync(path, { force: true })
    }
  }).pipe(Effect.ignore)

/**
 * Makes the build for this Bun and system ready in `folder`, and checks one that is. The content of
 * the program is compared with the checksum the plugin carries. When it does not match, its
 * approvals go first, so a machine that cannot download is back on JavaScript, and then the program
 * is downloaded and put in place in one step. A program without an approval is flushed to the disk
 * and run once, and only then approved. Sessions that do this at the same time each write a whole
 * file, and the last one's approval is the one that fits. Then removes the builds of other copies
 * of the plugin that are more than a week old. A folder that is a link is refused: it leads to
 * files that are not the plugin's.
 */
export const makeReady = (folder: string, builds: Builds) =>
  Effect.gen(function* () {
    const build = buildFor(builds)
    if (build === undefined)
      return yield* new AotUnavailable({ reason: "there is no build for this Bun and system" })
    if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink() === true)
      return yield* new AotUnavailable({ reason: `${folder} is a link` })
    const program = programFile(folder, builds)
    let approved = yield* verified(program, build)
    if (approved === undefined) {
      yield* disapprove(folder, program)
      yield* writeFileAtomic(program, yield* download(build), { mode: 0o600, folderMode: 0o700 })
      approved = yield* verified(program, build)
    }
    if (approved === undefined)
      return yield* new AotUnavailable({ reason: `${basename(program)} changed meanwhile` })
    if (!existsSync(approved)) {
      yield* flush(program)
      yield* tryOut(program)
      yield* writeFileAtomic(approved, "", { mode: 0o600 })
    }
    yield* removeOld(folder, builds)
  })
