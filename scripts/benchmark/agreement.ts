import { readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { Console, Effect } from "effect"

import { ROUNDS_DIRECTORY } from "./compare.ts"
import { BenchmarkFile, BenchmarkUsage } from "./errors.ts"
import { CONDITIONS } from "./schema.ts"
import { GROUPS, HUMAN_GROUP_IDS, decodeEvaluation, isByGroup, visionGroupScore } from "./scores.ts"
import type { Evaluation, HumanGroupId, Versus, VisionScore } from "./scores.ts"
import { readTextIfExists } from "./store.ts"

const ROUND_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * How far apart, in points out of 1000, a person's group score and the judge's must be to part
 * strongly: 300 is a star and a half.
 */
export const STRONG_GAP = 300

/** One group of one vision, as a person and the judge scored it. */
export interface AgreementCell {
  /** The person who scored it. */
  readonly evaluator: string
  readonly runId: string
  readonly vision: number
  readonly group: HumanGroupId
  readonly person: number
  readonly judge: number
  /**
   * The judge's score of this run minus the other condition's run, in this group and vision;
   * undefined when the other run is not in the judge's file.
   */
  readonly judgeLead: number | undefined
  /** The person's mark against the other condition's vision; undefined when the file has none. */
  readonly versus: Versus | undefined
  /** Why the cell parts strongly; empty when the person and the judge agree. */
  readonly reasons: ReadonlyArray<string>
}

const label = (group: HumanGroupId) => GROUPS.find(({ id }) => id === group)?.label ?? group

const signed = (value: number) => (value > 0 ? `+${value}` : String(value))

/**
 * The condition a run id starts with (`holyagent-web-r1`; the longest name wins, since
 * `holyagent-sonnet-web-r1` also starts with `holyagent-`), and the id of the run a person's mark
 * compares it with: the baseline's, or the HolyAgent run's for a baseline run.
 */
const otherConditionRun = (runId: string): string | undefined => {
  const condition = CONDITIONS.filter((candidate) => runId.startsWith(`${candidate}-`)).toSorted(
    (a, b) => b.length - a.length,
  )[0]
  if (condition === undefined) return undefined
  const other = condition === "baseline" ? "holyagent" : "baseline"
  return `${other}${runId.slice(condition.length)}`
}

const versusOf = (vision: VisionScore, group: HumanGroupId): Versus | undefined =>
  isByGroup(vision) ? undefined : vision.groups?.[group]?.versus

/** Whether a mark and the judge's lead point opposite ways; an equal mark or a tie never does. */
const opposite = (versus: Versus | undefined, lead: number | undefined) =>
  lead !== undefined && ((versus === "better" && lead < 0) || (versus === "worse" && lead > 0))

/**
 * Compares one person's file with the judge's, group by group, for every vision the person scored.
 * A cell parts strongly when the two scores are {@link STRONG_GAP} or more apart, or when the
 * person's mark against the other condition and the sign of the judge's lead over that condition's
 * run are opposite (the person says better, the judge scores the run lower, or the reverse). A run
 * the person scored that the judge's file lacks is an error, since nothing is compared for it.
 */
export const agreementCells = (human: Evaluation, judge: Evaluation) =>
  Effect.gen(function* () {
    const cells: Array<AgreementCell> = []
    for (const run of human.runs) {
      const judged = judge.runs.find((candidate) => candidate.runId === run.runId)
      if (judged === undefined)
        return yield* new BenchmarkUsage({
          detail: `the judge's scores have no run ${run.runId}, which ${human.evaluator.id} scored`,
        })
      const otherId = otherConditionRun(run.runId)
      const other = judge.runs.find((candidate) => candidate.runId === otherId)
      for (const vision of run.visions) {
        const judgedVision = judged.visions.find((candidate) => candidate.vision === vision.vision)
        const otherVision = other?.visions.find((candidate) => candidate.vision === vision.vision)
        for (const group of HUMAN_GROUP_IDS) {
          const person = visionGroupScore(vision, group)
          const scored = judgedVision && visionGroupScore(judgedVision, group)
          if (person === undefined || scored === undefined) continue
          const rival = otherVision && visionGroupScore(otherVision, group)
          const judgeLead = rival === undefined ? undefined : scored - rival
          const versus = versusOf(vision, group)
          const reasons = [
            ...(Math.abs(person - scored) >= STRONG_GAP
              ? [`${Math.abs(person - scored)} points apart`]
              : []),
            ...(opposite(versus, judgeLead)
              ? [`person says ${versus}, judge's lead over the other run is ${signed(judgeLead!)}`]
              : []),
          ]
          cells.push({
            evaluator: human.evaluator.id,
            runId: run.runId,
            vision: vision.vision,
            group,
            person,
            judge: scored,
            judgeLead,
            versus,
            reasons,
          })
        }
      }
    }
    return cells
  })

/** The agreement of one person's file: how many cells were compared and the ones that part. */
export interface Agreement {
  readonly evaluator: string
  readonly compared: number
  readonly strong: ReadonlyArray<AgreementCell>
}

/** The report of a round: one line of count for each person, then every strongly parted cell. */
export const renderAgreement = (round: string, agreements: ReadonlyArray<Agreement>) => {
  const lines = agreements.flatMap(({ evaluator, compared, strong }) => [
    `${round}, ${evaluator}: ${compared - strong.length} of ${compared} cells agree, ${strong.length} part strongly`,
    ...strong.map(
      (cell) =>
        `  ${cell.runId} vision ${cell.vision} ${label(cell.group)}: person ${cell.person}, judge ${cell.judge} (${cell.reasons.join("; ")})`,
    ),
  ])
  const parted = agreements.reduce((count, { strong }) => count + strong.length, 0)
  return [
    ...lines,
    parted === 0
      ? "The person and the judge agree: no cell is 300 or more points apart or compared the other way."
      : 'The person and the judge part strongly: re-evaluate the judge (docs/maintain/benchmark.md, "When a person and the judge part strongly").',
  ].join("\n")
}

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/**
 * Reads a round's `human/*.json` and `judge/scores.json` and compares each person's file with the
 * judge's ({@link agreementCells}); the round folder is `<rounds>/<round>`.
 */
export const roundAgreement = (roundDirectory: string) =>
  Effect.gen(function* () {
    const judgePath = join(roundDirectory, "judge", "scores.json")
    const judgeText = yield* readTextIfExists(judgePath)
    if (judgeText === undefined)
      return yield* new BenchmarkUsage({
        detail: `${judgePath} is missing: the round is not judged`,
      })
    const judge = yield* decodeEvaluation(judgePath, judgeText)
    const humanDirectory = join(roundDirectory, "human")
    const files = yield* io(humanDirectory, () => readdir(humanDirectory)).pipe(
      Effect.orElseSucceed(() => []),
    )
    const names = files.filter((name) => name.endsWith(".json")).toSorted()
    if (names.length === 0)
      return yield* new BenchmarkUsage({ detail: `${humanDirectory} holds no human file` })
    const agreements: Array<Agreement> = []
    for (const name of names) {
      const path = join(humanDirectory, name)
      const text = yield* readTextIfExists(path)
      const human = yield* decodeEvaluation(path, text ?? "")
      if (human.evaluator.kind !== "human")
        return yield* new BenchmarkUsage({ detail: `${path} is not a human evaluation` })
      const cells = yield* agreementCells(human, judge)
      agreements.push({
        evaluator: human.evaluator.id,
        compared: cells.length,
        strong: cells.filter((cell) => cell.reasons.length > 0),
      })
    }
    return agreements
  })

/**
 * `agreement --round <id> [--rounds <folder>]`: prints how many group cells the person and the
 * judge agree on and lists each that parts strongly, and exits 1 when any does, so a round's judge
 * is re-evaluated before its scores are trusted (docs/maintain/benchmark.md).
 */
export const agreementCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            round: { type: "string" },
            rounds: { type: "string", default: ROUNDS_DIRECTORY },
          },
          strict: true,
        }),
      catch: (cause) => new BenchmarkUsage({ detail: String(cause) }),
    })
    if (values.round === undefined || !ROUND_NAME.test(values.round))
      return yield* new BenchmarkUsage({
        detail: "--round is required: a short name of letters, digits, '.', '_' and '-'",
      })
    const agreements = yield* roundAgreement(join(resolve(values.rounds), values.round))
    yield* Console.log(renderAgreement(values.round, agreements))
    return agreements.some(({ strong }) => strong.length > 0) ? 1 : 0
  })
