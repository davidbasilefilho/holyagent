/**
 * A round's `judge/report.md` (docs/maintain/benchmark.md, "The judge report"): the figures the
 * benchmark computes, then the judge's own notes. The judge of every type writes `judge/notes.md`
 * once and no score figure, so it needs no program that writes its prose around its numbers.
 */
import { join } from "node:path"

import { Effect } from "effect"

import { ReportInputMissing } from "./errors.ts"
import { decodeEvaluation, runMean, visionMean } from "./scores.ts"
import type { Evaluation } from "./scores.ts"
import { readTextIfExists, writeText } from "./store.ts"

/** The file of the judge folder that holds the judge's own observations. */
export const NOTES_FILE = "notes.md"

/** The file of the judge folder a person reads, composed by {@link writeReport}. */
export const REPORT_FILE = "report.md"

/** The figures of a round the judge drove through the kit, which do not come from the scores. */
export interface ReportFacts {
  /** The line that names the browser tool and its versions. */
  readonly toolLine: string
  /** The frames the trace recorded. */
  readonly frames: number
  /** The size of the trace's files, in bytes. */
  readonly bytes: number
}

/**
 * The text of a report: each vision's mean and each run's mean from the scores (rounded to an
 * integer), then the notes, unchanged. A round with `facts` of a trace also has the tool line first
 * and the trace's figures before the notes. A run is named by the label the judge saw, also once
 * `blinding` has replaced the labels with run ids.
 *
 * @example
 *   composeReport(evaluation, notes, { toolLine: "tool: browser-use 1.0.12", frames: 3, bytes: 900 })
 */
export const composeReport = (evaluation: Evaluation, notes: string, facts?: ReportFacts) => {
  const labels = new Map(
    Object.entries(evaluation.blinding ?? {}).map(([label, runId]) => [runId, label]),
  )
  const runs = evaluation.runs
    .map((run) => ({ run, label: labels.get(run.runId) ?? run.runId }))
    .toSorted((a, b) => a.label.localeCompare(b.label))
  return [
    ...(facts === undefined ? [] : [facts.toolLine, ""]),
    "## Scores",
    "",
    "Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.",
    "",
    ...runs.flatMap(({ run, label }) => [
      ...run.visions
        .toSorted((a, b) => a.vision - b.vision)
        .map((vision) => `${label}${vision.vision} (mean ${Math.round(visionMean(vision))})`),
      "",
    ]),
    ...runs.map(({ run, label }) => `Build ${label}: mean ${Math.round(runMean(run))} of 1000`),
    "",
    ...(facts === undefined
      ? []
      : [`Trace: ${facts.frames} frames, ${facts.bytes} bytes in \`judge/trace/\`.`, ""]),
    "## Judge's notes",
    "",
    notes,
  ].join("\n")
}

const readInput = (path: string) =>
  readTextIfExists(path).pipe(
    Effect.filterOrFail(
      (text): text is string => text !== undefined && text.trim() !== "",
      () => new ReportInputMissing({ path }),
    ),
  )

/**
 * Writes `<judge>/report.md` from `<judge>/scores.json` and `<judge>/notes.md`, and gives its path.
 * Fails with `ReportInputMissing` when either is missing or empty, and with `RecordInvalid` when
 * the scores do not decode; a report that is already there is then left as it is.
 */
export const writeReport = (judge: string, facts?: ReportFacts) =>
  Effect.gen(function* () {
    const notes = yield* readInput(join(judge, NOTES_FILE))
    const scores = join(judge, "scores.json")
    const evaluation = yield* decodeEvaluation(scores, yield* readInput(scores))
    const path = join(judge, REPORT_FILE)
    yield* writeText(path, composeReport(evaluation, notes, facts))
    return path
  })
