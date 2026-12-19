import type { RunRow } from "../shared/data.ts"
import { GROUP_IDS, groupById } from "../shared/groups.ts"
import type { Criterion } from "../shared/rubric.ts"
import { CRITERION_IDS } from "../shared/rubric.ts"
import { rubricCriteria, scaleAnchorsOf } from "../shared/types.ts"
import type { TypeId } from "../shared/types.ts"

export { scaleAnchorsOf }

/** A criterion by its id, in the rubric of a round's type. */
export const criterionOf = (id: string, type: TypeId): Criterion | undefined =>
  rubricCriteria(type).find((criterion) => criterion.id === id)

/**
 * The heading of a criterion in the rubric of a round's type (a terminal round reads the terminal
 * rubric's), or its id when that rubric does not know it.
 */
export const criterionLabel = (id: string, type: TypeId): string =>
  criterionOf(id, type)?.label ?? id

/**
 * The heading of what a judge scored: a group's label for a round judged by group, else the
 * criterion's heading in the rubric of the round's type.
 */
export const scoreLabel = (id: string, type: TypeId): string =>
  groupById(id)?.label ?? criterionLabel(id, type)

/** One line of a table of judge means: a criterion or a group, and a run's mean on it. */
export interface MeanLine {
  readonly id: string
  readonly label: string
  /** The run's mean on the line; `null` when the run has none. */
  readonly of: (run: RunRow | undefined) => number | null
}

/** The lines of a table of judge means and what each one is: a criterion or a group. */
export interface MeanLines {
  readonly by: "criterion" | "group"
  readonly lines: ReadonlyArray<MeanLine>
}

/**
 * The lines a table of judge means shows for these runs: the 15 criteria, or the five groups as
 * soon as one judged run has no score on a criterion because its judge scored by group. Every
 * judged run has group means (an older run's are the mean of each group's criteria), so runs of
 * rounds judged on different rubric versions still line up on the same lines.
 */
export const meanLines = (type: TypeId, runs: ReadonlyArray<RunRow | undefined>): MeanLines =>
  runs.some((run) => run !== undefined && run.judgeMean !== null && run.criterionMeans === null)
    ? {
        by: "group",
        lines: GROUP_IDS.map((id) => ({
          id,
          label: scoreLabel(id, type),
          of: (run) => run?.groupMeans?.[id] ?? null,
        })),
      }
    : {
        by: "criterion",
        lines: CRITERION_IDS.map((id) => ({
          id,
          label: criterionLabel(id, type),
          of: (run) => run?.criterionMeans?.[id] ?? null,
        })),
      }
