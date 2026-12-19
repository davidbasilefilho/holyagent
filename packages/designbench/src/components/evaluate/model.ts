import { IconCircleCheck, IconCircleDashed, IconFlag, IconProgress } from "@tabler/icons-react"

import { CONDITIONS, VISIONS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import { progressOf, scoredGroups, statusKey, statusOf } from "../../shared/evaluation.ts"
import type { Progress, ScoreRow, StatusRow, VisionStatus } from "../../shared/evaluation.ts"

/** One vision of one condition as the evaluator sees it: how far along and its status. */
export interface VisionEntry {
  readonly condition: Condition
  readonly vision: number
  readonly progress: Progress
  readonly status: VisionStatus
}

/**
 * The conditions a person evaluates: HolyAgent's. The baseline of the same vision opens beside it
 * to compare against, but it is never scored here, so it is not in the queue.
 */
export const EVALUATE_ORDER: ReadonlyArray<Condition> = CONDITIONS.filter(
  (condition) => condition === "holyagent",
)

/** Every vision of a round that is evaluated, for one evaluator, with progress and status. */
export const visionEntries = (
  scores: ReadonlyArray<ScoreRow>,
  statuses: ReadonlyArray<StatusRow>,
  evaluator: string,
  round: string,
): ReadonlyArray<VisionEntry> =>
  EVALUATE_ORDER.flatMap((condition) =>
    VISIONS.map((vision) => {
      const progress = progressOf(
        scoredGroups(
          scores.filter(
            (row) =>
              row.evaluator === evaluator &&
              row.round === round &&
              row.condition === condition &&
              row.vision === vision,
          ),
        ),
      )
      const stored = statuses.find(
        (row) => row.id === statusKey(evaluator, round, condition, vision),
      )?.status
      return { condition, vision, progress, status: statusOf(progress, stored) }
    }),
  )

/** How each status reads, with its icon and color, so a status is a label and never a button. */
export const STATUS_LOOK: Readonly<
  Record<
    VisionStatus,
    { readonly label: string; readonly icon: typeof IconFlag; readonly tone: string }
  >
> = {
  todo: { label: "To evaluate", icon: IconCircleDashed, tone: "text-ink-3" },
  "in-progress": { label: "In progress", icon: IconProgress, tone: "text-accent" },
  revisit: { label: "Revisit", icon: IconFlag, tone: "text-holyagent" },
  done: { label: "Evaluated", icon: IconCircleCheck, tone: "text-pass" },
}

/** The filters of the vision list: what is still to do, marked to revisit, evaluated, or all. */
export const STATUS_FILTERS = ["open", "revisit", "done", "all"] as const

/** One filter of the vision list. */
export type StatusFilter = (typeof STATUS_FILTERS)[number]

/** The words of each filter. */
export const FILTER_LABELS: Readonly<Record<StatusFilter, string>> = {
  open: "To evaluate",
  revisit: "Revisit",
  done: "Evaluated",
  all: "All",
}

/** Whether a vision shows under a filter. */
export const matches = (filter: StatusFilter, status: VisionStatus): boolean =>
  filter === "all" ||
  (filter === "open" && (status === "todo" || status === "in-progress")) ||
  filter === status

/**
 * The vision to evaluate next after the one in view: the next one, in list order, that is not
 * evaluated, coming round to the start; `undefined` when every vision is evaluated.
 */
export const nextOpen = (
  entries: ReadonlyArray<VisionEntry>,
  condition: Condition,
  vision: number,
): VisionEntry | undefined => {
  const at = entries.findIndex((entry) => entry.condition === condition && entry.vision === vision)
  const order = [...entries.slice(at + 1), ...entries.slice(0, at + 1)]
  return (
    order.find(
      (entry) =>
        entry.status !== "done" &&
        entry.status !== "revisit" &&
        !(entry.condition === condition && entry.vision === vision),
    ) ??
    order.find(
      (entry) =>
        entry.status === "revisit" && !(entry.condition === condition && entry.vision === vision),
    )
  )
}
