import { cp } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { Effect } from "effect"

import { BenchmarkFile } from "./errors.ts"
import {
  CAPTURE_FILE,
  CAPTURES_DIR,
  ensureDirectory,
  pathExists,
  listRuns,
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

/** The files of a run folder that the committed copy keeps; transcripts and caches stay behind. */
const RUN_FILES = [
  MANIFEST_FILE,
  "prompt.md",
  SETTINGS_FILE,
  CAPTURE_FILE,
  METRICS_FILE,
  TELEMETRY_FILE,
]

/** The folders of a run folder that the committed copy keeps whole. */
const RUN_FOLDERS = [CAPTURES_DIR, TELEMETRY_DIR]

/** What a workspace's committed `source` leaves out anywhere: what an install or a build made. */
const NOT_SOURCE = new Set(["node_modules", ".next", ".git"])

/** What it leaves out at the top: the static export (kept as `site`) and the session's records. */
const NOT_SOURCE_AT_TOP = new Set(["out", WORKSPACE_TELEMETRY])

/** What a round's committed folder keeps of the round itself, besides its runs. */
const ROUND_FILES = ["round.json", ROUND_TELEMETRY_FILE]

const io = (path: string, run: () => Promise<unknown>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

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
 * `telemetry/` records), the generated `source` and its static export `site`; and the round's own
 * files: the telemetry summary (derived again from the runs first, so it is whole), `round.json`
 * and the `judge/` folder. Transcripts and install caches are left out for size and because
 * transcripts can carry machine details. The telemetry is part of the repository the benchmark ran
 * in: nothing of it goes anywhere else. Gives the folders of the runs it wrote.
 */
export const exportRound = (out: string, round: string, to: string) =>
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
      const workspace = join(run.dir, WORKSPACE_DIR)
      yield* copyIfThere(workspace, join(folder, "source"), (source) => {
        const name = basename(source)
        return (
          !NOT_SOURCE.has(name) && !(dirname(source) === workspace && NOT_SOURCE_AT_TOP.has(name))
        )
      })
      yield* copyIfThere(join(workspace, "out"), join(folder, "site"))
      written.push(folder)
    }
    for (const name of ROUND_FILES) yield* copyIfThere(join(out, round, name), join(target, name))
    yield* copyIfThere(join(out, round, "judge"), join(target, "judge"))
    return written
  })
