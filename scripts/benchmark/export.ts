import { copyFile, mkdir, readdir } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, relative, resolve, sep } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { BenchmarkFile, ExportFailed } from "./errors.ts"
import { JUDGE_DIR, JUDGE_REPORT, ROUND_FILE } from "./round-files.ts"
import { decodeCapture, encodeCapture } from "./schema.ts"
import {
  CAPTURE_FILE,
  CAPTURES_DIR,
  fileExists,
  listRuns,
  MANIFEST_FILE,
  readManifest,
  removePath,
  SETTINGS_FILE,
  WORKSPACE_DIR,
  writeText,
} from "./store.ts"

/** The most a run's exported folder may hold, in bytes: about 5 MiB keeps a repository light. */
export const DEFAULT_BUDGET_BYTES = 5 * 1024 * 1024

/** The WebP quality screenshots are stored at. */
export const IMAGE_QUALITY = 72

/** The folder of an exported run that holds the generated source, and the one for its built site. */
const SOURCE_DIR = "source"
const SITE_DIR = "site"

/** The prompt copy a run keeps. */
const PROMPT_FILE = "prompt.md"

/** The folder of a round's built site inside a run's workspace. */
const BUILD_DIR = "out"

// What a workspace holds that is not the agent's source: dependencies, caches, the build output
// (stored as the site), the agent's own scratch folders and repositories (every top-level dot entry
// is left out, see below) and build or tool logs. Everything else is the generated source.
// A top-level dotfile is dropped too. `.oxfmtrc.json` and `.oxlintrc.json` are found in subfolders
// by Oxfmt and Oxlint, which would apply the generated project's rules to it in this repository's
// own checks and hooks, and a `.gitignore` could hide exported files from the commit.
const TOP_SKIPPED = new Set(["node_modules", BUILD_DIR, "cache"])
const NESTED_SKIPPED = new Set(["node_modules"])
const SKIPPED_FILE = /\.(tsbuildinfo|log)$/

/** What an export needs from outside: encoding an image and re-encoding the video. */
export interface ExportDeps {
  /** Encodes a PNG as WebP; a failure keeps the PNG. */
  readonly encodeImage: (png: Uint8Array) => Effect.Effect<Uint8Array, ExportFailed>
  /**
   * Writes a smaller copy of the video to `to` and returns true, or returns false to keep the
   * original.
   */
  readonly transcodeVideo: (from: string, to: string) => Effect.Effect<boolean>
}

/**
 * Encodes with Bun's own image pipeline and re-encodes the video with `ffmpeg` when it is on the
 * path; without `ffmpeg` the video is copied as it is.
 */
export const defaultExportDeps: ExportDeps = {
  encodeImage: (png) =>
    Effect.tryPromise({
      try: () => new Bun.Image(png).webp({ quality: IMAGE_QUALITY }).bytes(),
      catch: (cause) =>
        new ExportFailed({ detail: cause instanceof Error ? cause.message : String(cause) }),
    }),
  transcodeVideo: (from, to) =>
    Effect.promise(async () => {
      const ffmpeg = Bun.which("ffmpeg")
      if (ffmpeg === null) return false
      const result =
        await $`${ffmpeg} -v error -y -i ${from} -an -c:v libvpx-vp9 -crf 45 -b:v 0 -row-mt 1 -deadline good -cpu-used 4 ${to}`
          .quiet()
          .nothrow()
      return result.exitCode === 0
    }),
}

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/** Relative paths of the files under `root` that `keep` accepts; a missing folder has none. */
const filesUnder = (root: string, keep: (relativePath: string, isDirectory: boolean) => boolean) =>
  io(root, async () => {
    const found: Array<string> = []
    const walk = async (directory: string): Promise<void> => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name)
        const name = relative(root, path).split(sep).join("/")
        if (entry.isDirectory()) {
          if (keep(name, true)) await walk(path)
        } else if (entry.isFile() && keep(name, false)) found.push(name)
      }
    }
    await walk(root)
    return found.toSorted((left, right) => left.localeCompare(right))
  }).pipe(
    Effect.catch((error) =>
      fileMissing(error.cause) ? Effect.succeed([] as Array<string>) : Effect.fail(error),
    ),
  )

const fileMissing = (cause: unknown) =>
  typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"

const copy = (from: string, to: string) =>
  io(to, async () => {
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to)
  })

const write = (to: string, data: string | Uint8Array) =>
  io(to, async () => {
    await mkdir(dirname(to), { recursive: true })
    await Bun.write(to, data)
  }).pipe(Effect.asVoid)

/**
 * Replaces each absolute folder of this machine in `text` with a placeholder, longest folder first,
 * so a record kept in the repository does not name where it was made.
 */
export const redactPaths = (
  text: string,
  folders: ReadonlyArray<readonly [folder: string, placeholder: string]>,
) =>
  folders
    .toSorted((left, right) => right[0].length - left[0].length)
    .reduce((result, [folder, placeholder]) => result.split(folder).join(placeholder), text)

/** Whether a path inside a workspace is part of the generated source worth keeping. */
export const keepsSource = (relativePath: string, isDirectory: boolean) => {
  const segments = relativePath.split("/")
  const name = segments.at(-1) ?? ""
  const top = segments.length === 1
  if (isDirectory) return !name.startsWith(".") && !(top ? TOP_SKIPPED : NESTED_SKIPPED).has(name)
  if (SKIPPED_FILE.test(name)) return false
  return !top || !name.startsWith(".")
}

/** What an exported run holds, by part, in bytes. */
export interface ExportedRun {
  readonly round: string
  readonly runId: string
  readonly bytes: number
  readonly parts: Readonly<Record<"records" | "captures" | "source" | "site", number>>
  /** Screenshots stored as WebP. */
  readonly converted: number
  /** Screenshots kept as PNG because they would not encode smaller. */
  readonly keptPng: ReadonlyArray<string>
  /** Whether the video was re-encoded. */
  readonly videoReencoded: boolean
}

const sizeOf = (root: string, paths: ReadonlyArray<string>) =>
  paths.reduce((sum, path) => sum + Bun.file(join(root, path)).size, 0)

const mebibytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MiB`

/**
 * Copies the committable part of one finished run from its scratch folder into
 * `<to>/<round>/<runId>`: the manifest, the capture report, the captures (screenshots stored as
 * WebP, the video re-encoded), the prompt, the session settings with this machine's folders
 * removed, the generated source as `source/` and the built site as `site/`. It leaves out
 * `node_modules`, install and build caches, the agent's own scratch folders and the raw session
 * transcripts. The run's folder in `to` is replaced. When the result is larger than `budgetBytes`
 * it fails and names the parts, leaving the files for inspection.
 */
export const exportRun = (
  out: string,
  to: string,
  round: string,
  runId: string,
  options: { readonly budgetBytes: number; readonly deps: ExportDeps },
) =>
  Effect.gen(function* () {
    const source = join(out, round, runId)
    const target = join(to, round, runId)
    if (!(yield* fileExists(join(source, MANIFEST_FILE))))
      return yield* new ExportFailed({
        detail: `${source} has no manifest: only a finished run is exported`,
      })
    yield* readManifest(source)
    yield* removePath(target)
    // Records that quote this machine's folders (the settings, a gate's stack trace) are kept
    // with those folders replaced, so the repository does not say where the run was made.
    const redact = (text: string) =>
      redactPaths(text, [
        [resolve(out), "<benchmark-out>"],
        [homedir(), "~"],
      ])
    const copyRedacted = (name: string) =>
      Effect.gen(function* () {
        const from = join(source, name)
        if (!(yield* fileExists(from))) return
        const text = yield* io(from, () => Bun.file(from).text())
        yield* write(join(target, name), redact(text))
      })
    yield* copyRedacted(MANIFEST_FILE)
    if (yield* fileExists(join(source, PROMPT_FILE)))
      yield* copy(join(source, PROMPT_FILE), join(target, PROMPT_FILE))
    yield* copyRedacted(SETTINGS_FILE)

    const renamed = new Map<string, string>()
    const keptPng: Array<string> = []
    let converted = 0
    let videoReencoded = false
    const capturesSource = join(source, CAPTURES_DIR)
    for (const name of yield* filesUnder(capturesSource, () => true)) {
      const from = join(capturesSource, name)
      const dest = join(target, CAPTURES_DIR, name)
      if (name.endsWith(".png")) {
        const bytes = yield* io(from, () => Bun.file(from).bytes())
        const encoded = yield* options.deps.encodeImage(bytes).pipe(Effect.option)
        if (encoded._tag === "Some" && encoded.value.length < bytes.length) {
          const webp = name.replace(/\.png$/, ".webp")
          yield* write(join(target, CAPTURES_DIR, webp), encoded.value)
          renamed.set(`${CAPTURES_DIR}/${name}`, `${CAPTURES_DIR}/${webp}`)
          converted++
        } else {
          yield* copy(from, dest)
          keptPng.push(name)
        }
      } else if (name.endsWith(".webm")) {
        yield* io(dest, () => mkdir(dirname(dest), { recursive: true }))
        const smaller = yield* options.deps.transcodeVideo(from, dest)
        const kept = smaller && Bun.file(dest).size < Bun.file(from).size
        if (!kept) yield* copy(from, dest)
        videoReencoded = kept
      } else yield* copy(from, dest)
    }

    const captureText = join(source, CAPTURE_FILE)
    if (yield* fileExists(captureText)) {
      const report = yield* decodeCapture(
        captureText,
        yield* io(captureText, () => Bun.file(captureText).text()),
      )
      const text = yield* encodeCapture({
        ...report,
        screenshots: report.screenshots.map((shot) => ({
          ...shot,
          file: renamed.get(shot.file) ?? shot.file,
        })),
      })
      yield* writeText(join(target, CAPTURE_FILE), redact(text))
    }

    const workspace = join(source, WORKSPACE_DIR)
    const sourceFiles = yield* filesUnder(workspace, keepsSource)
    for (const name of sourceFiles)
      yield* copy(join(workspace, name), join(target, SOURCE_DIR, name))
    const siteFiles = yield* filesUnder(join(workspace, BUILD_DIR), () => true)
    for (const name of siteFiles)
      yield* copy(join(workspace, BUILD_DIR, name), join(target, SITE_DIR, name))

    const all = yield* filesUnder(target, () => true)
    const inside = (folder: string) => all.filter((path) => path.startsWith(`${folder}/`))
    const parts = {
      captures: sizeOf(target, inside(CAPTURES_DIR)),
      source: sizeOf(target, inside(SOURCE_DIR)),
      site: sizeOf(target, inside(SITE_DIR)),
      records: sizeOf(
        target,
        all.filter((path) => !path.includes("/")),
      ),
    }
    const bytes = parts.captures + parts.source + parts.site + parts.records
    if (bytes > options.budgetBytes)
      return yield* new ExportFailed({
        detail: `${round}/${runId} exports ${mebibytes(bytes)}, over the ${mebibytes(options.budgetBytes)} budget (captures ${mebibytes(parts.captures)}, site ${mebibytes(parts.site)}, source ${mebibytes(parts.source)}, records ${mebibytes(parts.records)})${videoReencoded ? "" : "; the video was not re-encoded, which needs ffmpeg on the path"}`,
      })
    return {
      round,
      runId,
      bytes,
      parts,
      converted,
      keptPng,
      videoReencoded,
    } satisfies ExportedRun
  })

/**
 * Exports every finished run of a round and the round's own files: `round.json` and
 * `judge/report.md` when they exist. Round files are overwritten and never removed from `to`, so a
 * `round.json` written there by hand stays when the scratch folder has none.
 */
export const exportRound = (
  out: string,
  to: string,
  round: string,
  options: { readonly budgetBytes: number; readonly deps: ExportDeps },
) =>
  Effect.gen(function* () {
    const runs = (yield* listRuns(out)).filter((run) => run.round === round)
    const exported: Array<ExportedRun> = []
    for (const run of runs) exported.push(yield* exportRun(out, to, round, run.runId, options))
    yield* exportRoundFiles(out, to, round)
    return exported
  })

/** Copies a round's `round.json` and `judge/report.md` into `to`, each only when it exists. */
export const exportRoundFiles = (out: string, to: string, round: string) =>
  Effect.gen(function* () {
    for (const name of [ROUND_FILE, `${JUDGE_DIR}/${JUDGE_REPORT}`]) {
      const from = join(out, round, name)
      if (yield* fileExists(from)) yield* copy(from, join(to, round, name))
    }
  })
