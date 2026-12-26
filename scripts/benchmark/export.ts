import { cp, readFile, rename, writeFile } from "node:fs/promises"
import { basename, dirname, extname, join, relative, sep } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { MAX_PATH_LENGTH } from "../repo-paths.ts"
import { REPOSITORY_ROOT } from "./assets.ts"
import { BenchmarkFile, BenchmarkUsage } from "./errors.ts"
import { copyTrace, KIT_FILE, readKitCommit, TRACE_DIR } from "./judge-kit.ts"
import { decodeCapture } from "./schema.ts"
import { stampJudgeKit } from "./scores.ts"
import {
  CAPTURE_FILE,
  CAPTURES_DIR,
  ensureDirectory,
  pathExists,
  listRuns,
  readTextIfExists,
  MANIFEST_FILE,
  METRICS_FILE,
  removePath,
  ROUND_TELEMETRY_FILE,
  SETTINGS_FILE,
  TELEMETRY_DIR,
  TELEMETRY_FILE,
  WORKSPACE_DIR,
} from "./store.ts"
import { WORKSPACE_TELEMETRY, writeRound } from "./telemetry.ts"
import { typeSpec } from "./types/registry.ts"

/** The files of a run folder that the committed copy keeps; transcripts and caches stay behind. */
const RUN_FILES = [
  MANIFEST_FILE,
  "prompt.md",
  SETTINGS_FILE,
  CAPTURE_FILE,
  METRICS_FILE,
  TELEMETRY_FILE,
]

/**
 * The folders of a run folder that the committed copy keeps whole. A run has its own `source` and
 * `site` only when it was reused from a committed round, which keeps no workspace to take them
 * from.
 */
const RUN_FOLDERS = [CAPTURES_DIR, TELEMETRY_DIR, "source", "site"]

/** The session's HolyAgent state folder, which no tracked path of the repository may sit under. */
const HOLYAGENT_STATE_DIR = ".holyagent"

/** The file that carries a workspace's HolyAgent state in the committed copy. */
export const HOLYAGENT_STATE_FILE = "holyagent-state.json"

/** What a workspace's committed `source` leaves out anywhere: what an install or a build made. */
const NOT_SOURCE = new Set(["node_modules", ".next", ".git"])

/**
 * What it leaves out at the top, besides the build's output (the type's `output.directory`, kept as
 * `site` when a browser opens it): the session's records, the session's HolyAgent state (bundled
 * into `source/holyagent-state.json` instead) and the terminal capture's driver folder, should a
 * capture have been cut short.
 */
const NOT_SOURCE_AT_TOP = new Set([WORKSPACE_TELEMETRY, HOLYAGENT_STATE_DIR, ".benchmark-capture"])

/**
 * Tool configurations the repository's own tools would pick up from inside a committed round: a
 * nested Oxfmt config changes how `oxfmt` treats the folder it sits in, whatever the ignore list
 * says.
 */
const NESTED_CONFIGS = new Set([".oxfmtrc.json", ".oxfmtrc.jsonc"])

/** Raster images; outside the app's own folders they are an agent's scratch screenshots. */
const RASTER = /\.(?:png|jpe?g|webp|gif|bmp)$/i

/** The top folders of a workspace where an image is part of the app rather than scratch. */
const APP_FOLDERS = new Set(["app", "public", "src", "assets", "components"])

/** Files whose text may name another file of the copy, so a renamed file is renamed in them too. */
const REFERENCING = /\.(?:html?|css|[cm]?[jt]sx?|json|map|svg|txt|webmanifest|xml)$/i

/** What a round's committed folder keeps of the round itself, besides its runs. */
const ROUND_FILES = ["round.json", ROUND_TELEMETRY_FILE]

/** The file of the judge folder that holds the judge's scores. */
const SCORES_FILE = "scores.json"

/**
 * Writes the commit the judge kit recorded into the committed scores, so a round's scores name the
 * code that judged them. A round with no scores, or judged by a kit that recorded no commit, stays
 * as it is.
 */
const stampKit = (trace: string, scores: string) =>
  Effect.gen(function* () {
    const commit = yield* readKitCommit(trace)
    if (commit === undefined) return
    const text = yield* readTextIfExists(scores)
    if (text === undefined) return
    const stamped = yield* stampJudgeKit(scores, text, { commit })
    if (stamped !== text) yield* io(scores, () => writeFile(scores, stamped))
  })

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/**
 * Takes the video out of a run's copy and out of its capture report, so the report names no absent
 * file.
 */
const dropVideo = (folder: string) =>
  Effect.gen(function* () {
    const path = join(folder, CAPTURE_FILE)
    const text = yield* readTextIfExists(path)
    if (text === undefined) return
    const { video, ...report } = yield* decodeCapture(path, text)
    if (video === undefined) return
    yield* removePath(join(folder, video))
    yield* io(path, () => writeFile(path, `${JSON.stringify(report, null, 2)}\n`))
  })

const copyIfThere = (from: string, to: string, filter?: (source: string) => boolean) =>
  pathExists(from).pipe(
    Effect.flatMap((there) =>
      there
        ? io(to, () =>
            cp(from, to, { recursive: true, ...(filter === undefined ? {} : { filter }) }),
          )
        : Effect.void,
    ),
  )

/**
 * Writes the committed copy of a round, `<to>/<round>/`: one folder per run (named for its
 * condition when the round has one run of it, else for the run) with the manifest, prompt, session
 * settings, capture report and captures, metrics, telemetry (`telemetry.json` and the run's own
 * `telemetry/` records), the generated `source` and, for a type whose build a browser opens (web),
 * its static export `site`; and the round's own files: the telemetry summary (derived again from
 * the runs first, so it is whole), `round.json` and the `judge/` folder (its browser-use trace with
 * every frame capped, and refused over the trace budget of `judge-kit.ts`). Transcripts and install
 * caches are left out for size and because transcripts can carry machine details. The telemetry is
 * part of the repository the benchmark ran in: nothing of it goes anywhere else. A `light` copy
 * also leaves out each run's video and the recordings of the judge's browser, which weigh the most
 * and stay in the runner's folder. Gives the folders of the runs it wrote.
 */
export const exportRound = (out: string, round: string, to: string, light = false) =>
  Effect.gen(function* () {
    yield* writeRound(out, round)
    const runs = (yield* listRuns(out)).filter(
      (run) => run.round === round && !("_tag" in run.manifest),
    )
    const target = join(to, round)
    yield* ensureDirectory(target)
    const written: Array<string> = []
    for (const run of runs) {
      if ("_tag" in run.manifest) continue
      const { condition } = run.manifest
      const alone = runs.filter(
        (other) => !("_tag" in other.manifest) && other.manifest.condition === condition,
      )
      const folder = join(target, alone.length === 1 ? condition : run.runId)
      yield* removePath(folder)
      yield* ensureDirectory(folder)
      for (const name of RUN_FILES) yield* copyIfThere(join(run.dir, name), join(folder, name))
      for (const name of RUN_FOLDERS) yield* copyIfThere(join(run.dir, name), join(folder, name))
      if (light) yield* dropVideo(folder)
      const workspace = join(run.dir, WORKSPACE_DIR)
      const { output } = typeSpec(run.manifest.cell.type)
      const ignored = yield* ignoredPaths(workspace)
      yield* copyIfThere(workspace, join(folder, "source"), (source) =>
        keepInSource(workspace, source, output.directory, ignored),
      )
      yield* bundleState(join(workspace, HOLYAGENT_STATE_DIR), join(folder, "source"))
      if (output.site) yield* copyIfThere(join(workspace, output.directory), join(folder, "site"))
      yield* shortenLongPaths(folder, repositoryPath(to))
      written.push(folder)
    }
    for (const name of ROUND_FILES) yield* copyIfThere(join(out, round, name), join(target, name))
    const judge = join(out, round, "judge")
    yield* copyIfThere(judge, join(target, "judge"), (source) => source !== join(judge, TRACE_DIR))
    const trace = join(target, "judge", TRACE_DIR)
    if (light) {
      yield* removePath(trace)
      yield* copyIfThere(join(judge, TRACE_DIR, KIT_FILE), join(trace, KIT_FILE))
    } else yield* copyTrace(join(judge, TRACE_DIR), trace)
    yield* stampKit(join(judge, TRACE_DIR), join(target, "judge", SCORES_FILE))
    return written
  })

/**
 * Whether a workspace path belongs in the committed `source`: not what an install or a build made,
 * not the build's output (`output`, the static export `out` of a web run, `dist` of a terminal run)
 * or the session's records, no nested tool config the repository's tools would read, no raster
 * image outside the app's own folders (an agent's scratch screenshots), and nothing the workspace's
 * own Git ignore rules leave out (`ignored`, from {@link ignoredPaths}): an agent that ignores a
 * scratch folder of its own, such as preview builds, has said it is not source.
 */
export const keepInSource = (
  workspace: string,
  source: string,
  output = "out",
  ignored: ReadonlySet<string> = new Set(),
): boolean => {
  const name = basename(source)
  if (NOT_SOURCE.has(name) || NESTED_CONFIGS.has(name) || name.endsWith(".tsbuildinfo"))
    return false
  const inside = relative(workspace, source)
  if (inside === "") return true
  if (ignored.has(inside.split(sep).join("/"))) return false
  const [top = ""] = inside.split(sep)
  if (inside === top && (NOT_SOURCE_AT_TOP.has(top) || top === output)) return false
  return !RASTER.test(name) || APP_FOLDERS.has(top)
}

/**
 * The paths, relative to the workspace and with `/` separators, that its Git ignore rules leave out
 * and that are not tracked: a whole ignored folder is one entry. Empty when the workspace is not a
 * Git work tree, so a copy without history keeps everything else {@link keepInSource} keeps.
 */
export const ignoredPaths = (workspace: string) =>
  Effect.tryPromise({
    try: () =>
      $`git -C ${workspace} ls-files --others --ignored --exclude-standard --directory -z`
        .quiet()
        .nothrow(),
    catch: (cause) => new BenchmarkFile({ path: workspace, cause }),
  }).pipe(
    Effect.map((result): ReadonlySet<string> =>
      result.exitCode === 0
        ? new Set(
            result.stdout
              .toString()
              .split("\0")
              .filter((entry) => entry !== "")
              .map((entry) => entry.replace(/\/$/, "")),
          )
        : new Set(),
    ),
  )

/**
 * Writes a workspace's HolyAgent state folder, when it has one, into
 * `<source>/holyagent-state.json` as `{ files: { <path inside .holyagent>: <text> } }`, unchanged:
 * the repository tracks nothing under `.holyagent/` (scripts/repo-paths.ts), yet the state is part
 * of what the session did.
 */
export const bundleState = (stateDir: string, source: string) =>
  Effect.gen(function* () {
    if (!(yield* pathExists(stateDir))) return
    const paths = yield* io(stateDir, () =>
      Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: stateDir, dot: true })),
    )
    const files: Record<string, string> = {}
    for (const path of paths.toSorted())
      files[path.split(sep).join("/")] = yield* io(join(stateDir, path), () =>
        readFile(join(stateDir, path), "utf8"),
      )
    yield* ensureDirectory(source)
    yield* io(join(source, HOLYAGENT_STATE_FILE), () =>
      writeFile(join(source, HOLYAGENT_STATE_FILE), `${JSON.stringify({ files }, null, 2)}\n`),
    )
  })

/**
 * The path, inside this repository, that a folder under `to` will be committed at: relative to the
 * repository when `to` is inside it, else as if `to` were `benchmark/rounds`.
 */
const repositoryPath = (to: string) => (path: string) => {
  const inside = relative(REPOSITORY_ROOT, path)
  const relativePath =
    inside.startsWith("..") || inside === path
      ? join("benchmark", "rounds", relative(to, path))
      : inside
  return relativePath.split(sep).join("/")
}

/**
 * Renames every file of a run's copy whose committed path would pass the repository's limit
 * (`MAX_PATH_LENGTH`) to a short name made from a hash of its old one, keeping the extension, and
 * replaces the old name in every text file of the copy that names it, so a static site still loads
 * its fonts and chunks. Fails, naming the paths, when a folder alone is too long to fix this way.
 */
export const shortenLongPaths = (folder: string, committedAt: (path: string) => string) =>
  Effect.gen(function* () {
    const files = yield* io(folder, () =>
      Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: folder, dot: true })),
    )
    const renames = new Map<string, string>()
    const unfixable: Array<string> = []
    for (const file of files) {
      const path = join(folder, file)
      if (committedAt(path).length <= MAX_PATH_LENGTH) continue
      const name = basename(path)
      const short = `${Bun.hash(name).toString(36)}${extname(name)}`
      const target = join(dirname(path), short)
      if (committedAt(target).length > MAX_PATH_LENGTH) {
        unfixable.push(committedAt(path))
        continue
      }
      yield* io(path, () => rename(path, target))
      renames.set(name, short)
    }
    if (unfixable.length > 0)
      return yield* new BenchmarkUsage({
        detail: `these paths pass ${MAX_PATH_LENGTH} characters even with a short file name: ${unfixable.join(", ")}`,
      })
    if (renames.size === 0) return
    const texts = yield* io(folder, () =>
      Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: folder, dot: true })),
    )
    for (const file of texts) {
      if (!REFERENCING.test(file)) continue
      const path = join(folder, file)
      const text = yield* io(path, () => readFile(path, "utf8"))
      let next = text
      for (const [from, to] of renames) next = next.replaceAll(from, to)
      if (next !== text) yield* io(path, () => writeFile(path, next))
    }
  })
