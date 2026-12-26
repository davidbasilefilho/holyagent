import { access, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"

import { Effect, Schema } from "effect"

import { BenchmarkFile, RecordExists, type RecordInvalid } from "./errors.ts"
import { encodeMetrics, type SessionMetrics } from "./metrics.ts"
import {
  type CaptureReport,
  decodeCapture,
  decodeManifest,
  decodeRunTelemetry,
  encodeCapture,
  encodeManifest,
  encodeRoundTelemetry,
  encodeRunTelemetry,
  type Manifest,
  type RoundTelemetry,
  type RunTelemetry,
} from "./schema.ts"

/** The file names inside a run's folder. */
export const MANIFEST_FILE = "manifest.json"
/** The capture report of a run, written once after capture ran. */
export const CAPTURE_FILE = "capture.json"
/** The measurements of a run's session, read from its stream. */
export const METRICS_FILE = "metrics.json"
/** The telemetry of a run: the HolyAgent build, the stream and the records' summary and split. */
export const TELEMETRY_FILE = "telemetry.json"
/**
 * The folder, inside a run's folder, that holds the HolyAgent hook and CLI records of the run (the
 * layout of the account's telemetry folder, `events/<machine id>/<day>.jsonl`). Only the run's own
 * records are in it: the session wrote them to a telemetry folder of its workspace's own, which the
 * runner moves here after the session.
 */
export const TELEMETRY_DIR = "telemetry"
/** The derived telemetry of a whole round, in the round's folder. */
export const ROUND_TELEMETRY_FILE = "telemetry-summary.json"
/** The folder a run's agent works in. */
export const WORKSPACE_DIR = "workspace"
/** The folder capture stores screenshots and the video in. */
export const CAPTURES_DIR = "captures"
/** The raw session stream the harness wrote. */
export const SESSION_FILE = "session.jsonl"

/** The run's own session settings, passed with `--settings` and kept outside the workspace. */
export const SETTINGS_FILE = "session-settings.json"

/**
 * The folder name of an install cache: in a run (the session's own) and in a round (the shared
 * one).
 */
export const CACHE_DIR = "cache"

/** The folder of one run: `<out>/<round>/<runId>`. */
export const runDirectory = (out: string, round: string, runId: string) => join(out, round, runId)

/**
 * The install cache of a round, `<out>/<round>/cache`: the runner's own installs of the runs share
 * it and it is kept between tries. A session never writes it.
 */
export const roundCacheDirectory = (out: string, round: string) => join(out, round, CACHE_DIR)

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

const isMissing = (cause: unknown) =>
  typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"

/** Makes a folder and its parents. */
export const ensureDirectory = (path: string) =>
  io(path, () => mkdir(path, { recursive: true })).pipe(Effect.asVoid)

/** Removes a file or folder and what is in it; a path that is not there is not an error. */
export const removePath = (path: string) =>
  io(path, () => rm(path, { recursive: true, force: true, maxRetries: 3 }))

/** Whether a file exists. */
export const fileExists = (path: string) => io(path, () => Bun.file(path).exists())

/** Whether a file or a folder exists (`fileExists` is for files: Bun does not see a folder). */
export const pathExists = (path: string) =>
  io(path, () =>
    access(path).then(
      () => true,
      (cause: unknown) => {
        if (isMissing(cause)) return false
        throw cause
      },
    ),
  )

/**
 * Writes `text` to a new file and fails with {@link RecordExists} when the file is already there:
 * the create flag is exclusive, so two writers cannot both succeed and a record is never replaced.
 */
export const writeOnce = (path: string, text: string) =>
  Effect.tryPromise({
    try: () => writeFile(path, text, { flag: "wx" }),
    catch: (cause) =>
      typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST"
        ? new RecordExists({ path })
        : new BenchmarkFile({ path, cause }),
  })

/** Writes the manifest of a finished run once; a second write fails and changes nothing. */
export const writeManifest = (dir: string, manifest: Manifest) =>
  Effect.gen(function* () {
    const text = yield* encodeManifest(manifest)
    yield* ensureDirectory(dir)
    yield* writeOnce(join(dir, MANIFEST_FILE), text)
  })

/** Writes the metrics of a run once; a second write fails and changes nothing. */
export const writeMetrics = (dir: string, runId: string, metrics: SessionMetrics) =>
  Effect.gen(function* () {
    const text = yield* encodeMetrics(runId, metrics)
    yield* ensureDirectory(dir)
    yield* writeOnce(join(dir, METRICS_FILE), text)
  })

/** Writes the telemetry of a run once; a second write fails and changes nothing. */
export const writeRunTelemetry = (dir: string, telemetry: RunTelemetry) =>
  Effect.gen(function* () {
    const text = yield* encodeRunTelemetry(telemetry)
    yield* ensureDirectory(dir)
    yield* writeOnce(join(dir, TELEMETRY_FILE), text)
  })

/**
 * Writes the telemetry summary of a round. It is derived from the runs' records, so a later call
 * replaces it with what the runs now say.
 */
export const writeRoundTelemetry = (dir: string, telemetry: RoundTelemetry) =>
  Effect.gen(function* () {
    const text = yield* encodeRoundTelemetry(telemetry)
    yield* writeText(join(dir, ROUND_TELEMETRY_FILE), text)
  })

/** Writes the capture report of a run once; a second write fails and changes nothing. */
export const writeCapture = (dir: string, report: CaptureReport) =>
  Effect.gen(function* () {
    const text = yield* encodeCapture(report)
    yield* writeOnce(join(dir, CAPTURE_FILE), text)
  })

/** Reads the manifest of a run folder, decoding it strictly. */
export const readManifest = (dir: string) => {
  const path = join(dir, MANIFEST_FILE)
  return io(path, () => readFile(path, "utf8")).pipe(
    Effect.flatMap((text) => decodeManifest(path, text)),
  )
}

/** Reads the telemetry of a run folder; undefined when the run has none (it ran before). */
export const readRunTelemetry = (dir: string) => {
  const path = join(dir, TELEMETRY_FILE)
  return Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => (isMissing(cause) ? undefined : new BenchmarkFile({ path, cause })),
  }).pipe(
    Effect.flatMap((text) => decodeRunTelemetry(path, text)),
    Effect.catch((error) => (error === undefined ? Effect.succeed(undefined) : Effect.fail(error))),
  )
}

/** Reads the capture report of a run folder; undefined when capture did not run for it. */
export const readCapture = (dir: string) => {
  const path = join(dir, CAPTURE_FILE)
  return Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => (isMissing(cause) ? undefined : new BenchmarkFile({ path, cause })),
  }).pipe(
    Effect.flatMap((text) => decodeCapture(path, text)),
    Effect.catch((error) => (error === undefined ? Effect.succeed(undefined) : Effect.fail(error))),
  )
}

/** A run folder found under the output folder. */
export interface StoredRun {
  readonly round: string
  readonly runId: string
  readonly dir: string
  /** The decoded manifest, or why it could not be decoded. */
  readonly manifest: Manifest | RecordInvalid | BenchmarkFile
  readonly capture: CaptureReport | undefined
}

const subdirectories = (path: string) =>
  Effect.tryPromise({
    try: async () =>
      (await readdir(path, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .toSorted(),
    catch: (cause) => (isMissing(cause) ? undefined : new BenchmarkFile({ path, cause })),
  }).pipe(
    Effect.catch((error) =>
      error === undefined ? Effect.succeed([] as Array<string>) : Effect.fail(error),
    ),
  )

/**
 * Every run folder under `<out>/<round>/`, with its manifest decoded and its capture report if one
 * exists. A folder whose manifest does not decode is listed with the reason instead of dropped, so
 * a damaged record is seen; a folder with no manifest is a run that never finished and is left
 * out.
 */
export const listRuns = (out: string) =>
  Effect.gen(function* () {
    const found: Array<StoredRun> = []
    for (const round of yield* subdirectories(out)) {
      if (round === "assets") continue
      for (const runId of yield* subdirectories(join(out, round))) {
        const dir = join(out, round, runId)
        if (!(yield* fileExists(join(dir, MANIFEST_FILE)))) continue
        const manifest = yield* readManifest(dir).pipe(
          Effect.catch((error) => Effect.succeed(error)),
        )
        const capture = yield* readCapture(dir).pipe(Effect.orElseSucceed(() => undefined))
        found.push({ round, runId, dir, manifest, capture })
      }
    }
    return found
  })

/**
 * Why a round's results are not valid, when its `round.json` says so (a round that lost its
 * visions, say); undefined for a round with no such file or no reason in it.
 */
export const roundInvalidReason = (out: string, round: string) => {
  const path = join(out, round, "round.json")
  return Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => (isMissing(cause) ? undefined : new BenchmarkFile({ path, cause })),
  }).pipe(
    Effect.map((text) =>
      Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ invalid: Schema.String })))(
        text,
      ),
    ),
    Effect.map((decoded) => (decoded._tag === "Some" ? decoded.value.invalid : undefined)),
    Effect.catch((error) => (error === undefined ? Effect.succeed(undefined) : Effect.fail(error))),
  )
}

/**
 * Copies the folder of a finished run into another round, for a run that is reused: everything but
 * the manifest (which the new round writes itself), the session's install cache and the installed
 * packages, which are large and which nothing reads again.
 */
export const copyRunFolder = (from: string, to: string) =>
  io(to, () =>
    cp(from, to, {
      recursive: true,
      errorOnExist: true,
      filter: (source) =>
        basename(source) !== "node_modules" &&
        source !== join(from, CACHE_DIR) &&
        source !== join(from, MANIFEST_FILE),
    }),
  )

/** Reads a text file; undefined when it is not there. */
export const readTextIfExists = (path: string) =>
  Effect.tryPromise({
    try: () => readFile(path, "utf8"),
    catch: (cause) => (isMissing(cause) ? undefined : new BenchmarkFile({ path, cause })),
  }).pipe(
    Effect.catch((error) => (error === undefined ? Effect.succeed(undefined) : Effect.fail(error))),
  )

/** Writes a text file, replacing one that is there (used for the prompt copy of an unfinished run). */
export const writeText = (path: string, text: string) =>
  io(path, () => Bun.write(path, text)).pipe(Effect.asVoid)
