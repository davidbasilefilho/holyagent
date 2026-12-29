import { VISIONS } from "./benchmark.ts"
import { progressOf, scoredGroups } from "./evaluation.ts"
import type { ScoreRow } from "./evaluation.ts"
import { HUMAN_GROUPS, VERSUS } from "./groups.ts"
import type { GroupId, Versus } from "./groups.ts"

/** One group of a human evaluation: the mean score and how the visions compare with the baseline. */
export interface HumanGroupLine {
  readonly id: GroupId
  readonly label: string
  /** The mean over the visions the evaluator scored in the group; `null` before the first. */
  readonly mean: number | null
  /** How many visions have this group scored. */
  readonly scored: number
  /** How many visions were marked worse than, equal to and better than the baseline's. */
  readonly marks: Readonly<Record<Versus, number>>
}

/** What one human evaluator has scored in a round, summed up for the round page. */
export interface HumanEvaluation {
  /** The GitHub account id the rows are keyed by. */
  readonly evaluator: string
  /** The login the evaluator's latest score was written under. */
  readonly name: string
  /** How many visions have every group a person scores done. */
  readonly finished: number
  /**
   * The run mean on the judge's 0 to 1000 scale: the mean over the criteria of the groups scored,
   * each criterion standing for its group's score, which is how `runMean` reads a person's file.
   * `null` before the first score.
   */
  readonly mean: number | null
  readonly groups: ReadonlyArray<HumanGroupLine>
  /** The marks of every group together. */
  readonly marks: Readonly<Record<Versus, number>>
}

/** Who leads in one human evaluation, read from how its visions were marked against the baseline. */
export interface HumanLead {
  /**
   * `holyagent` when more comparisons went to HolyAgent than to the baseline, `baseline` for the
   * reverse, `tie` for an even count.
   */
  readonly verdict: "holyagent" | "baseline" | "tie"
  readonly better: number
  readonly equal: number
  readonly worse: number
  /** How many comparisons the evaluator marked in all. */
  readonly total: number
}

/**
 * The lead of a human evaluation, the counterpart of the judge's verdict: the evaluator's own marks
 * (better, equal, worse than the baseline) decide it, a mark each group of each vision, so a person
 * who finds HolyAgent better more often than worse puts it ahead.
 *
 * @example
 *   humanLead(evaluation) // { verdict: "baseline", better: 6, equal: 2, worse: 12, total: 20 }
 */
export const humanLead = (evaluation: HumanEvaluation): HumanLead => {
  const { better, equal, worse } = evaluation.marks
  return {
    verdict: better > worse ? "holyagent" : worse > better ? "baseline" : "tie",
    better,
    equal,
    worse,
    total: better + equal + worse,
  }
}

const tally = (rows: ReadonlyArray<ScoreRow>): Readonly<Record<Versus, number>> =>
  Object.fromEntries(
    VERSUS.map((mark) => [mark, rows.filter((row) => row.versus === mark).length]),
  ) as Record<Versus, number>

/**
 * What each human evaluator has scored in `round`, from the stored score rows. A person scores
 * HolyAgent's visions on the groups they can judge without the brief (the Brief stays with the
 * judge), each with stars and a comparison against the baseline's vision; a group counts once it
 * has both, as it does on the evaluate page. Evaluators with nothing counted are left out, and the
 * rest are listed with the most finished visions first.
 */
export const humanEvaluations = (
  scores: ReadonlyArray<ScoreRow>,
  round: string,
): ReadonlyArray<HumanEvaluation> => {
  const mine = scores.filter((row) => row.round === round && row.condition === "holyagent")
  const evaluators = [...new Set(mine.map((row) => row.evaluator))]
  return evaluators
    .flatMap((evaluator) => {
      const rows = mine.filter((row) => row.evaluator === evaluator)
      const counted = rows.filter(
        (row) =>
          row.versus !== undefined && HUMAN_GROUPS.some((group) => group.id === row.criterion),
      )
      if (counted.length === 0) return []
      const groups = HUMAN_GROUPS.map((group): HumanGroupLine => {
        const inGroup = counted.filter((row) => row.criterion === group.id)
        return {
          id: group.id,
          label: group.label,
          mean:
            inGroup.length === 0
              ? null
              : Math.round(inGroup.reduce((sum, row) => sum + row.score, 0) / inGroup.length),
          scored: inGroup.length,
          marks: tally(inGroup),
        }
      })
      const weight = (id: string): number =>
        HUMAN_GROUPS.find((group) => group.id === id)?.criteria.length ?? 0
      const weighted = counted.reduce((sum, row) => sum + row.score * weight(row.criterion), 0)
      const weights = counted.reduce((sum, row) => sum + weight(row.criterion), 0)
      const latest = rows.toSorted((a, b) => b.updatedAt - a.updatedAt)[0]
      return [
        {
          evaluator,
          name: (latest?.writer || evaluator).toLowerCase(),
          finished: VISIONS.filter(
            (vision) =>
              progressOf(scoredGroups(counted.filter((row) => row.vision === vision))).complete,
          ).length,
          mean: Math.round(weighted / weights),
          groups,
          marks: tally(counted),
        },
      ]
    })
    .toSorted((a, b) => b.finished - a.finished || a.name.localeCompare(b.name))
}
