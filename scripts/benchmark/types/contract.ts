/**
 * What an artifact type gives the benchmark (docs/maintain/benchmark.md, "Adding a type"). A type
 * is one folder, `types/<id>/`, and one line in `types/registry.ts`:
 *
 * - `spec.ts` exports its {@link TypeSpec}: data only (versions, rubric, gates, skills, sandbox
 *   hosts, capture sizes), so the schemas, the scores and the results site can read it without
 *   loading any capture code.
 * - `capture.ts` exports `capture`, a {@link CaptureFunction}. It is loaded only when a run is
 *   captured (`types/captures.ts`), so a browser or a terminal renderer never loads elsewhere.
 *
 * Beside the folder, the type adds its own files under the shared folders: the starter
 * (`starters/<id>/`), the task prompt and the judge prompt (`prompts/`) and the rubrics
 * (`rubrics/<id>-v1.ts`, scored by criterion, and `rubrics/<id>-v2.ts`, scored by group). None of
 * them is shared with another type, so types can be added in parallel.
 */
import type { Effect } from "effect"

import type { BenchmarkFile, CaptureFailed } from "../errors.ts"
import type { Criterion, CriterionId } from "../rubrics/web-v1.ts"
import type { CaptureReport } from "../schema.ts"

/**
 * One criterion of a type's rubric: one of the 15 shared ids, with the type's own label and
 * anchors.
 */
export interface TypeCriterion extends Criterion {
  readonly id: CriterionId
}

/** A group of criteria, as `GROUPS` of `scores.ts` lists it: the five a person and a judge score. */
export interface RubricGroup {
  readonly id: string
  readonly label: string
  readonly criteria: ReadonlyArray<string>
}

/**
 * A versioned rubric. Every type has the same 15 criterion ids (`CRITERION_IDS` of
 * `rubrics/web-v1.ts`), in the same order, so scores line up across types; the label and the three
 * anchors say what each means for the type. A `*-v1` rubric is scored on each criterion (`scoredBy:
 * "criterion"`); a `*-v2` rubric on each of the five groups (`scoredBy: "group"`), with the
 * criteria as what each group weighs. `render` gives the text the judge prompt embeds; it takes the
 * groups so a rubric file does not import `scores.ts`, which imports the types.
 */
export interface Rubric {
  readonly version: string
  readonly scoredBy: "criterion" | "group"
  readonly criteria: ReadonlyArray<TypeCriterion>
  readonly render: (groups: ReadonlyArray<RubricGroup>) => string
}

/** One automatic gate of a type's capture, in the order the gates are shown. */
export interface TypeGate {
  /** The key in the capture report's `gates`. */
  readonly id: string
  /** What the gate asks, as a viewer words it. */
  readonly label: string
  /** When it passes, as the docs table words it. */
  readonly passes: string
}

/** A size a vision is captured at: pixels of a viewport, or cells of a terminal. */
export interface CaptureSize {
  readonly width: number
  /** Absent for a web width, whose page is captured at its full height. */
  readonly height?: number
  readonly unit: "px" | "cell"
}

/** The data of an artifact type: what a round runs and what capture checks, with no code to load. */
export interface TypeSpec {
  /** The id a run's cell, run id (`<condition>-<id>-r<n>`) and telemetry category carry. */
  readonly id: string
  /** What the type builds, in a few words. */
  readonly label: string
  /** The task prompt, `prompts/<version>.md`. */
  readonly promptVersion: string
  /**
   * The vision brief set both prompts of the type carry (`briefs/<version>.json`, shared by every
   * type), so each vision is given the same brief in both conditions and in every round of the
   * series.
   */
  readonly briefsVersion: string
  /** The starter, `starters/<version without -vN>/`. */
  readonly starterVersion: string
  /** The blind judge's prompt, `prompts/<version>.md`; it embeds the rubric's text. */
  readonly judgePromptVersion: string
  /** The rubric a new round is judged on. */
  readonly rubric: Rubric
  /**
   * The rubrics earlier rounds were judged on, which their score files name and keep decoding: a
   * rubric is never edited, a new one is a new version.
   */
  readonly earlierRubrics: ReadonlyArray<Rubric>
  /**
   * What the prompt, the starter and the judge prompt hashed to when their versions were set, by
   * version. A change without a new version fails the assets test.
   */
  readonly pinnedHashes: Readonly<Record<string, string>>
  /** The HolyAgent skill the preflight loads for this type, e.g. `holyagent:tui-design`. */
  readonly holyagentSkill: string
  /** The baseline's skill the preflight loads. */
  readonly baselineSkill: string
  /**
   * Hosts the session's sandbox may reach besides the package registry, only when the starter's
   * install truly needs them. Postinstall scripts run only for the packages the starter's own
   * `trustedDependencies` names, as Bun does.
   */
  readonly sandboxHosts: ReadonlyArray<string>
  /** The gates the capture report holds, in the order they are shown. */
  readonly gates: ReadonlyArray<TypeGate>
  /** The sizes each vision is captured at, smallest first. */
  readonly sizes: ReadonlyArray<CaptureSize>
  /**
   * The folder the starter's build writes (left out of the exported source) and whether the export
   * keeps it as the run's `site`, which a browser opens.
   */
  readonly output: { readonly directory: string; readonly site: boolean }
}

/** What capture needs to know about one run. */
export interface CaptureInput {
  readonly runId: string
  /** The run's folder: captures and logs are written inside it. */
  readonly runDirectory: string
  /** The folder the agent worked in. */
  readonly workspace: string
  readonly now?: () => Date
}

/**
 * Captures a finished run of one type: its gates and files, as the report written once to
 * `capture.json`. It fails with `CaptureFailed` only when capture could not run at all (no browser,
 * say); a broken app is a failed gate, never an error.
 */
export type CaptureFunction = (
  input: CaptureInput,
) => Effect.Effect<CaptureReport, CaptureFailed | BenchmarkFile>
