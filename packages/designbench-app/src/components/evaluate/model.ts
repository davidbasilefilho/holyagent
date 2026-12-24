import { IconCircleCheck, IconCircleDashed, IconFlag, IconProgress } from "@tabler/icons-react"

import { scoreLabel } from "../../lib/rubric.ts"
import { CONDITIONS, VISIONS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { JudgeNoteRow, JudgeScoreRow } from "../../shared/data.ts"
import { progressOf, scoredGroups, statusKey, statusOf } from "../../shared/evaluation.ts"
import type {
  Progress,
  ScoreRow,
  SessionInfo,
  StatusRow,
  VisionStatus,
} from "../../shared/evaluation.ts"
import { groupOf } from "../../shared/groups.ts"
import type { Group } from "../../shared/groups.ts"
import type { TypeId } from "../../shared/types.ts"
import type { JudgedLine, JudgedPoint } from "./critique.tsx"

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
 * What to add to the address so the group in view stays in view while it is scored. Without a
 * `group` the page follows the first unscored group, so the score that completes one would move the
 * evaluator on to the next; naming the group stops that. `undefined` when the address already
 * does.
 */
export const holdGroup = (
  asked: string | undefined,
  shown: string,
): { readonly group: string } | undefined => (asked === shown ? undefined : { group: shown })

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

/** Where the control that opens a round's evaluation takes an evaluator, and what it says. */
export interface Resume {
  readonly vision: number
  /** Nothing scored yet, some of it scored, or every vision evaluated. */
  readonly state: "start" | "continue" | "review"
}

/**
 * Where an evaluator left off in a round: the vision in progress, else the first still to evaluate,
 * else the first marked to revisit. A round they have not started opens at its first vision, and
 * one they have evaluated throughout opens at the first to look it over.
 */
export const resumeAt = (entries: ReadonlyArray<VisionEntry>): Resume => {
  const first = entries[0]?.vision ?? 1
  if (entries.every((entry) => entry.status === "todo")) return { vision: first, state: "start" }
  const target =
    entries.find((entry) => entry.status === "in-progress") ??
    entries.find((entry) => entry.status === "todo") ??
    entries.find((entry) => entry.status === "revisit")
  return target === undefined
    ? { vision: first, state: "review" }
    : { vision: target.vision, state: "continue" }
}

/** The vision of a round that the judge's words are about. */
export interface JudgedVision {
  readonly round: string
  readonly condition: string
  readonly vision: number
}

/**
 * What the judge scored in a group of one vision: its one line on the group when it scored by group
 * (the `*-v2` rubrics), else its line on each criterion of the group, as a round judged before
 * groups holds them. Either way the evaluator's group is set against the judge's words on it.
 */
export const judgedLines = (
  scores: ReadonlyArray<JudgeScoreRow>,
  at: JudgedVision,
  group: Group,
  type: TypeId,
): ReadonlyArray<JudgedLine> =>
  [group.id, ...group.criteria].flatMap((scored) =>
    scores
      .filter(
        (row) =>
          row.round === at.round &&
          row.condition === at.condition &&
          row.vision === at.vision &&
          row.criterion === scored,
      )
      .map((line) => ({ line, label: scoreLabel(line.criterion, type) })),
  )

/**
 * The judge's ranked points that belong to a group of one vision: those it made on the group itself
 * or on one of its criteria, most costly first.
 */
export const judgedPoints = (
  notes: ReadonlyArray<JudgeNoteRow>,
  at: JudgedVision,
  group: Group,
  type: TypeId,
): ReadonlyArray<JudgedPoint> =>
  notes
    .filter(
      (row) =>
        row.round === at.round &&
        row.condition === at.condition &&
        row.vision === at.vision &&
        groupOf(row.criterion) === group.id,
    )
    .toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
    .map((point) => ({ point, label: scoreLabel(point.criterion, type) }))

/**
 * Why a design takes no note from someone who may not evaluate, and what they can do: a visitor is
 * told to sign in, and an account without the permission that it only reads.
 */
export const readOnlyWords = (
  session: Pick<SessionInfo, "user">,
): { readonly title: string; readonly description: string } =>
  session.user === null
    ? {
        title: "Sign in to write notes",
        description:
          "You can open the notes on this design. To write your own, sign in with GitHub at the top of the page.",
      }
    : {
        title: "This account only reads",
        description:
          "You can open the notes on this design. Only collaborators of the repository write them.",
      }
