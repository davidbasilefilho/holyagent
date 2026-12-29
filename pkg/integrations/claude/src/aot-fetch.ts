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
import { Effect } from "effect"

import { approval, fitsBun } from "./aot-bun.ts"
import {
  AotUnavailable,
  type Build,
  buildFor,
  decodeRecord,
  GITHUB,
  recordUrl,
  type Site,
} from "./aot-record.ts"
import { isStored, NATIVE, nativeApproval, PROBE, programFile, recordFile, SYSTEM } from "./aot.ts"

const DOWNLOAD_MS = 5 * 60 * 1000
/** How long the trial run of a program may take, which answers in milliseconds. */
const TRIAL_MS = 30 * 1000
/** More than any record, which is under 1 KB. */
const RECORD_BYTES = 64 * 1024
/** How long a build of another copy of the plugin is kept: an open session may still start from it. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000

const attempt = <A>(reason: string, run: () => A | Promise<A>) =>
  Effect.tryPromise({
    try: async () => run(),
    catch: (cause) => new AotUnavailable({ reason: `${reason}: ${String(cause)}` }),
  })

const isWhole = (bytes: Uint8Array, { sha256, size }: Build) =>
  bytes.byteLength === size && sha256Hex(bytes) === sha256

const read = (url: string, limit: number) =>
  attempt(`cannot download ${url}`, async () => {
    // The connection is all that vouches for the record, so NODE_TLS_REJECT_UNAUTHORIZED=0 in the
    // session's environment must not turn its check off.
    const response = await fetch(url, {
      signal: AbortSignal.timeout(DOWNLOAD_MS),
      tls: { rejectUnauthorized: true },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const chunks: Array<Uint8Array> = []
    let size = 0
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength
      if (size > limit) throw new Error("it is larger than it can be")
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  })

/** The record of the build named `id`, from its tag. */
export const fetchRecord = (id: string, site: Site = GITHUB) =>
  read(recordUrl(site, id), RECORD_BYTES).pipe(
    Effect.flatMap((bytes) => decodeRecord(bytes.toString(), id, site)),
  )

/** The program of a record, unpacked, once it matches its size and checksum. */
export const download = (build: Build) =>
  Effect.gen(function* () {
    // Packed it is smaller than unpacked, so a file that goes on past that is not the build.
    const packed = yield* read(build.url, build.size)
    // The limit keeps a wrong file from unpacking into more than the program can be.
    const program = yield* attempt("cannot unpack the download", () =>
      gunzipSync(packed, { maxOutputLength: build.size }),
    )
    if (!isWhole(program, build))
      return yield* new AotUnavailable({ reason: `${build.url} does not match its checksum` })
    return program
  })

/** One of the two programs of a build: the scripts in JavaScript, or the one in Blood. */
interface Kind {
  /** What the record calls it. */
  readonly name: string
  readonly mode: number
  /** What says that the program on disk may run, or undefined when there is no program. */
  readonly approval: (program: string) => string | undefined
  /** The command that runs it. */
  readonly command: (program: string) => ReadonlyArray<string>
}

const JAVASCRIPT: Kind = {
  name: SYSTEM,
  mode: 0o600,
  approval,
  command: (program) => [process.execPath, "--aot-program-file", program],
}

const BLOOD: Kind = {
  name: NATIVE,
  mode: 0o700,
  approval: nativeApproval,
  command: (program) => [program],
}

/** Runs the program once: this system can still refuse it (another Bun or C library). */
const tryOut = (kind: Kind, program: string) =>
  attempt("cannot run the build", async () => {
    const child = spawnProcess({
      cmd: [...kind.command(program), PROBE],
      stderr: "ignore",
    })
    const late = setTimeout(() => child.kill(), TRIAL_MS)
    const [code, answer] = await Promise.all([child.exited, new Response(child.stdout).text()])
    clearTimeout(late)
    if (code !== 0 || answer !== PROBE) throw new Error(`exit code ${code}`)
  })

/**
 * The approval that fits the program on disk, once its content is checked; undefined when it is not
 * the build. The approval is named before the read, so it cannot fit a file put in place later.
 */
const verified = (kind: Kind, program: string, build: Build) =>
  attempt("cannot read the build", () => {
    const approved = kind.approval(program)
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

const removeOld = (folder: string, id: string) =>
  attempt("cannot remove an old build", () => {
    for (const name of readdirSync(folder)) {
      if (!isStored(name) || name.startsWith(id)) continue
      const path = join(folder, name)
      const file = lstatSync(path)
      if (file.isFile() && Date.now() - file.mtimeMs > KEEP_MS) rmSync(path, { force: true })
    }
  }).pipe(Effect.ignore)

/** The record kept beside the program; undefined when it is missing or not one of `id`. */
const storedRecord = (folder: string, id: string, site: Site) =>
  attempt("cannot read the record", () => readFileSync(recordFile(folder, id), "utf8")).pipe(
    Effect.flatMap((text) => decodeRecord(text, id, site)),
    Effect.orElseSucceed(() => undefined),
  )

const makeProgramReady = (folder: string, id: string, site: Site, kind: Kind) =>
  Effect.gen(function* () {
    const program = programFile(folder, id, kind.name)
    const stored = yield* storedRecord(folder, id, site)
    // A stored record with no build for this system ends here, and spares it the network.
    // A program that cannot be read is damaged too, so it is taken back and downloaded again.
    let approved =
      stored &&
      (yield* verified(kind, program, yield* buildFor(stored, kind.name)).pipe(
        Effect.orElseSucceed(() => undefined),
      ))
    if (approved === undefined) {
      yield* disapprove(folder, program)
      const record = yield* fetchRecord(id, site)
      yield* writeFileAtomic(recordFile(folder, id), JSON.stringify(record), {
        mode: 0o600,
        folderMode: 0o700,
      })
      const build = yield* buildFor(record, kind.name)
      yield* writeFileAtomic(program, yield* download(build), { mode: kind.mode })
      approved = yield* verified(kind, program, build)
    }
    if (approved === undefined)
      return yield* new AotUnavailable({ reason: `${basename(program)} changed meanwhile` })
    if (!existsSync(approved)) {
      yield* flush(program)
      yield* tryOut(kind, program)
      yield* writeFileAtomic(approved, "", { mode: 0o600 })
    }
  })

/**
 * Makes the build named `id` ready in `folder`, and checks one that is: the scripts in JavaScript,
 * which only the Bun that compiled them runs, and the program in Blood, which needs no Bun, each
 * whether or not the other can be. The content of a program is compared with the record kept beside
 * it, so a session with a good build needs no network. When either is missing or they do not match,
 * the approvals go first, so a machine that cannot download is back on JavaScript, and then the
 * record is read from its tag again and the program is downloaded and put in place in one step. A
 * program without an approval is flushed to the disk and run once, and only then approved. Sessions
 * that do this at the same time each write a whole file, and the last one's approval is the one
 * that fits. Then removes the builds of other copies of the plugin that are more than a week old. A
 * folder that is a link is refused: it leads to files that are not the plugin's.
 */
export const makeReady = (folder: string, id: string, site: Site = GITHUB) =>
  Effect.gen(function* () {
    if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink() === true)
      return yield* new AotUnavailable({ reason: `${folder} is a link` })
    const javascript = yield* Effect.exit(
      fitsBun(id)
        ? makeProgramReady(folder, id, site, JAVASCRIPT)
        : new AotUnavailable({ reason: `Bun ${Bun.version} cannot run ${id}` }),
    )
    const blood = yield* Effect.exit(makeProgramReady(folder, id, site, BLOOD))
    yield* javascript
    yield* blood
    yield* removeOld(folder, id)
  })
