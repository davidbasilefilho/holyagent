import { readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { Console, Effect } from "effect"

import { REPOSITORY_ROOT } from "./assets.ts"
import { BenchmarkFile, BenchmarkUsage } from "./errors.ts"
import { decodeMetrics } from "./metrics.ts"
import type { Metrics } from "./metrics.ts"
import { planCost, type PLANS } from "./plan-value.ts"
import { MAX_SCORE } from "./rubrics/web-v1.ts"
import type { Access, CaptureReport, Condition, Manifest, RunTelemetry, Tokens } from "./schema.ts"
import {
  accessibilityCounts,
  accessibilityScans,
  CONDITIONS,
  gateResults,
  VISION_COUNT,
} from "./schema.ts"
import { decodeEvaluation, runMean, visionMean } from "./scores.ts"
import type { Evaluation, RunScores } from "./scores.ts"
import {
  fileExists,
  METRICS_FILE,
  MANIFEST_FILE,
  readCapture,
  readManifest,
  readRunTelemetry,
  readTextIfExists,
  roundInvalidReason,
  writeText,
} from "./store.ts"
import { typeSpec } from "./types/registry.ts"

/** Where the committed rounds are, and where the comparison of them is written. */
export const ROUNDS_DIRECTORY = join(REPOSITORY_ROOT, "benchmark", "rounds")
/** The generated comparison of every committed round. */
export const COMPARISON_FILE = join(REPOSITORY_ROOT, "benchmark", "comparison.md")

/** What the generated file shows for a value its round's files do not record. */
export const NOT_RECORDED = "not recorded"

/** A run of a committed round with every record the round kept for it. */
export interface RunRecord {
  readonly manifest: Manifest
  readonly capture: CaptureReport | undefined
  readonly metrics: Metrics | undefined
  readonly telemetry: RunTelemetry | undefined
  /** The judge's scores of this run; undefined when the round was not judged or omits the run. */
  readonly scores: RunScores | undefined
}

/** What the judge's files say of a round. */
export interface JudgeRecord {
  readonly evaluation: Evaluation
  /**
   * The points under which the judge calls two builds indistinguishable, read from the sentence in
   * `judge/report.md` that names it (for example "the 25-point margin"); undefined when the report
   * names none. `scores.json` carries no margin.
   */
  readonly margin: number | undefined
  /** The label (`A`, `B` or `tie`) of the verdict the report states; undefined when it states none. */
  readonly verdict: string | undefined
}

/** A committed round as the comparison reads it. */
export interface RoundRecord {
  readonly round: string
  /** Why the round's results are not valid, from its `round.json`. */
  readonly invalid: string | undefined
  readonly runs: ReadonlyArray<RunRecord>
  readonly judge: JudgeRecord | undefined
}

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BenchmarkFile({ path, cause }) })

/**
 * Orders round folders by name with their numbers read as numbers, so `2026-12-web-10` follows
 * `2026-12-web-9` and the newest round is the last one.
 *
 * @example
 *   ;["2026-12-web-10", "2026-12-web-9"].toSorted(byRoundName) // ["2026-12-web-9", "2026-12-web-10"]
 */
export const byRoundName = (a: string, b: string): number =>
  a.localeCompare(b, "en", { numeric: true })

const subfolders = (path: string) =>
  io(path, async () =>
    (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .toSorted(byRoundName),
  )

/** Reads the margin the judge's report names ("the 25-point margin"), if it names one. */
const reportMargin = (report: string) => {
  const found = /\b(\d+)-point margin\b/.exec(report)
  return found?.[1] === undefined ? undefined : Number(found[1])
}

/** Reads the verdict label the judge's report states ("Verdict A", "Verdict tie"). */
const reportVerdict = (report: string) => {
  const found = /\bVerdict:? (A|B|tie)\b/.exec(report)
  return found?.[1]
}

const readJudge = (roundDirectory: string) =>
  Effect.gen(function* () {
    const path = join(roundDirectory, "judge", "scores.json")
    const text = yield* readTextIfExists(path)
    if (text === undefined) return undefined
    const evaluation = yield* decodeEvaluation(path, text)
    const report = yield* readTextIfExists(join(roundDirectory, "judge", "report.md"))
    return {
      evaluation,
      margin: report === undefined ? undefined : reportMargin(report),
      verdict: report === undefined ? undefined : reportVerdict(report),
    } satisfies JudgeRecord
  })

const readRun = (dir: string, judge: JudgeRecord | undefined) =>
  Effect.gen(function* () {
    const manifest = yield* readManifest(dir)
    const metricsPath = join(dir, METRICS_FILE)
    const metricsText = yield* readTextIfExists(metricsPath)
    return {
      manifest,
      capture: yield* readCapture(dir),
      metrics:
        metricsText === undefined ? undefined : yield* decodeMetrics(metricsPath, metricsText),
      telemetry: yield* readRunTelemetry(dir),
      scores: judge?.evaluation.runs.find((run) => run.runId === manifest.runId),
    } satisfies RunRecord
  })

/**
 * Reads one round folder, `<roundsDirectory>/<round>`: the layout of the committed rounds and of
 * the runner's output folder alike, so a round that was judged and not yet exported reads the
 * same.
 */
export const readRound = (roundsDirectory: string, round: string) =>
  Effect.gen(function* () {
    const dir = join(roundsDirectory, round)
    const judge = yield* readJudge(dir)
    const runs: Array<RunRecord> = []
    for (const name of yield* subfolders(dir)) {
      if (yield* fileExists(join(dir, name, MANIFEST_FILE)))
        runs.push(yield* readRun(join(dir, name), judge))
    }
    runs.sort(
      (a, b) =>
        CONDITIONS.indexOf(a.manifest.condition) - CONDITIONS.indexOf(b.manifest.condition) ||
        a.manifest.runId.localeCompare(b.manifest.runId),
    )
    return {
      round,
      invalid: yield* roundInvalidReason(roundsDirectory, round),
      runs,
      judge,
    } satisfies RoundRecord
  })

/**
 * Reads every round folder under `roundsDirectory` (the committed copy `export` writes): each run
 * folder with a manifest, its capture, metrics and telemetry where it has them, the judge's scores
 * and report, and the round's invalid reason. Records are decoded strictly, so a damaged file fails
 * the command instead of showing a wrong number. Rounds come in name order, runs by condition
 * (HolyAgent first) and then run id.
 */
export const readRounds = (roundsDirectory: string) =>
  Effect.gen(function* () {
    const rounds: Array<RoundRecord> = []
    for (const round of yield* subfolders(roundsDirectory))
      rounds.push(yield* readRound(roundsDirectory, round))
    return rounds
  })

/** How two conditions' judge means compare, given the judge's margin. */
export type Outcome =
  | { readonly kind: "invalid" }
  | { readonly kind: "not-judged" }
  | { readonly kind: "equal" }
  | { readonly kind: "tie"; readonly gap: number; readonly margin: number }
  | {
      readonly kind: "ahead"
      readonly leader: Condition
      readonly gap: number
      /** The judge's margin; undefined when the round's report names none. */
      readonly margin: number | undefined
    }

/**
 * The outcome of a comparison. A gap no larger than the judge's margin is a tie: the judge calls
 * builds that close indistinguishable. Without a recorded margin no gap is called a tie, however
 * small, and the outcome says which side is ahead and that the margin is not recorded.
 */
export const judgeOutcome = (
  holyagent: number,
  baseline: number,
  margin: number | undefined,
): Outcome => {
  const gap = Math.abs(holyagent - baseline)
  if (margin !== undefined && gap <= margin) return { kind: "tie", gap, margin }
  if (gap === 0) return { kind: "equal" }
  return { kind: "ahead", leader: holyagent > baseline ? "holyagent" : "baseline", gap, margin }
}

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

const forCondition = (round: RoundRecord, condition: Condition) =>
  round.runs.filter((run) => run.manifest.condition === condition)

/** A condition's judge mean in a round: the mean of its judged runs; undefined when none is. */
export const conditionScore = (round: RoundRecord, condition: Condition) => {
  const scores = forCondition(round, condition).flatMap((run) =>
    run.scores === undefined ? [] : [runMean(run.scores)],
  )
  return scores.length === 0 ? undefined : mean(scores)
}

/** What a round says of how its two conditions compare. */
export const roundOutcome = (round: RoundRecord): Outcome => {
  if (round.invalid !== undefined) return { kind: "invalid" }
  const holyagent = conditionScore(round, "holyagent")
  const baseline = conditionScore(round, "baseline")
  if (holyagent === undefined || baseline === undefined) return { kind: "not-judged" }
  return judgeOutcome(holyagent, baseline, round.judge?.margin)
}

/**
 * The gap, in points of 1000, under which one run of each condition cannot tell two conditions
 * apart: the maintainer's rule is a second run of each condition when the judged gap between the
 * conditions is under this many points.
 */
export const REPEAT_GAP = 50

/** What the repeat rule says about a judged round. */
export interface RepeatAdvice {
  readonly round: string
  /** The most repeats any run of the round has. */
  readonly repeats: number
  /** Whether a second run of each condition is called for. */
  readonly needed: boolean
  /** The two conditions whose judged means are closest, and the gap between them. */
  readonly closest: { readonly a: Condition; readonly b: Condition; readonly gap: number }
  /** The command that runs repeat 2, when it is needed. */
  readonly command: string | undefined
}

/**
 * Applies the repeat rule to a round: with one repeat so far and two conditions whose judged means
 * are under {@link REPEAT_GAP} points apart (any pair, when the Sonnet-builder condition ran too),
 * a second run of each condition is called for. The command is the one that started the round with
 * `--repeats 2`: the runs that are done are skipped, so only repeat 2 runs, and the options the
 * first call had beyond these (`--out`, `--timeout-minutes`) are added by the person who runs it.
 * Undefined for a round that is invalid or has fewer than two judged conditions.
 */
export const repeatAdvice = (round: RoundRecord): RepeatAdvice | undefined => {
  if (round.invalid !== undefined) return undefined
  const scored = CONDITIONS.flatMap((condition) => {
    const score = conditionScore(round, condition)
    return score === undefined ? [] : [{ condition, score }]
  })
  const [closest] = scored
    .flatMap((a, index) =>
      scored
        .slice(index + 1)
        .map((b) => ({ a: a.condition, b: b.condition, gap: Math.abs(a.score - b.score) })),
    )
    .toSorted((x, y) => x.gap - y.gap)
  if (closest === undefined) return undefined
  const repeats = Math.max(0, ...round.runs.map((run) => run.manifest.cell.repeat))
  const needed = repeats < 2 && closest.gap < REPEAT_GAP
  const built = round.runs.find((run) => run.manifest.cell.holyagent !== "none")?.manifest
  const holyagent = built?.cell.holyagent
  const command =
    !needed || built === undefined || holyagent === undefined || holyagent === "none"
      ? undefined
      : `mise run benchmark -- run --round ${round.round} --holyagent ${holyagent.commit} --model ${built.cell.model} --effort ${built.cell.effort} --type ${built.cell.type} --repeats 2${
          round.runs.some((run) => run.manifest.condition === "holyagent-sonnet")
            ? " --sonnet-builders"
            : ""
        }`
  return { round: round.round, repeats, needed, closest, command }
}

/** The advice of {@link repeatAdvice} as the commands print it. */
export const describeRepeat = (advice: RepeatAdvice) => {
  const { a, b, gap } = advice.closest
  const closest = `the closest judged gap is ${oneDecimal(gap)} points (${NAMES[a]} and ${NAMES[b]})`
  if (advice.repeats >= 2)
    return `${advice.round}: ${advice.repeats} repeats are recorded, so no second run is called for; ${closest}.`
  if (!advice.needed)
    return `${advice.round}: ${closest}, at least ${REPEAT_GAP}, so one run of each condition stands.`
  return [
    `${advice.round}: ${closest}, under ${REPEAT_GAP}: run a second repeat of each condition, so each condition has more than one run:`,
    advice.command === undefined
      ? "  (the round has no HolyAgent run to read the command from)"
      : `  ${advice.command}`,
  ].join("\n")
}

const NAMES: Readonly<Record<Condition, string>> = {
  holyagent: "HolyAgent",
  baseline: "baseline",
  "holyagent-sonnet": "HolyAgent (Sonnet builders)",
}

const oneDecimal = (value: number) => value.toFixed(1)

const withCommas = (value: number) => value.toLocaleString("en-US")

const money = (value: number | null | undefined) =>
  value === null || value === undefined ? NOT_RECORDED : `$${value.toFixed(2)}`

/** A session takes cents of a subscription, so its cost keeps a tenth of a cent. */
const planMoney = (feeUsd: keyof typeof PLANS) => (run: RunRecord) => {
  const value = planCost(run.metrics?.models ?? {}, feeUsd)
  return value === null
    ? NOT_RECORDED
    : `$${value.toFixed(3)} (${((value / feeUsd) * 100).toFixed(2)}% of the month)`
}

const duration = (ms: number) => {
  const seconds = Math.round(ms / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours} h ${minutes} min`
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`
}

/** The text of an outcome as the tables show it. */
export const describeOutcome = (outcome: Outcome) => {
  switch (outcome.kind) {
    case "invalid":
      return "invalid, not compared"
    case "not-judged":
      return "not judged"
    case "equal":
      return "equal scores"
    case "tie":
      return `tie: gap ${oneDecimal(outcome.gap)} is within the judge's margin of ${outcome.margin}`
    case "ahead":
      return outcome.margin === undefined
        ? `${NAMES[outcome.leader]} ahead by ${oneDecimal(outcome.gap)} (the judge's margin is ${NOT_RECORDED})`
        : `${NAMES[outcome.leader]} ahead by ${oneDecimal(outcome.gap)}, beyond the judge's margin of ${outcome.margin}`
  }
}

/**
 * The visions of a judged run that scored 0 on every criterion (or every group): unbuilt or not
 * rendering.
 */
const unbuiltVisions = (run: RunRecord) =>
  (run.scores?.visions ?? [])
    .filter((vision) => visionMean(vision) === 0)
    .map((vision) => vision.vision)
    .toSorted((a, b) => a - b)

const builtText = (run: RunRecord) =>
  run.scores === undefined
    ? NOT_RECORDED
    : `${VISION_COUNT - unbuiltVisions(run).length} of ${VISION_COUNT}`

const exitText = (manifest: Manifest) =>
  `${manifest.exit.status}${manifest.exit.code === null ? "" : ` (code ${manifest.exit.code})`}`

const wallMs = (manifest: Manifest) => Date.parse(manifest.endedAt) - Date.parse(manifest.startedAt)

/** Escapes what would break a table cell. */
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ")

/**
 * A markdown table with its columns padded to one width, the way the repository's formatter writes
 * it.
 */
const table = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>) => {
  const all = [header, ...rows].map((row) => row.map(cell))
  const widths = header.map((_, index) => Math.max(3, ...all.map((row) => row[index]?.length ?? 0)))
  const line = (row: ReadonlyArray<string>) =>
    `| ${row.map((text, index) => text.padEnd(widths[index] ?? 0)).join(" | ")} |`
  const [head = [], ...body] = all
  return [
    line(head),
    `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`,
    ...body.map(line),
  ].join("\n")
}

const joined = (values: ReadonlyArray<string>) => [...new Set(values)].join(", ")

/** One side of a condition for the cross-round table: the values of its runs, joined. */
const perCondition = (
  round: RoundRecord,
  condition: Condition,
  value: (run: RunRecord) => string,
) => {
  const runs = forCondition(round, condition)
  return runs.length === 0 ? NOT_RECORDED : joined(runs.map(value))
}

const costOf = (run: RunRecord) => run.manifest.costUsd

const totalCost = (round: RoundRecord, condition: Condition) => {
  const runs = forCondition(round, condition)
  if (runs.length === 0) return NOT_RECORDED
  const costs = runs.map(costOf)
  return costs.some((cost) => cost === null)
    ? NOT_RECORDED
    : money(costs.reduce((sum: number, cost) => sum + (cost ?? 0), 0))
}

const scoreText = (score: number | undefined) =>
  score === undefined ? NOT_RECORDED : String(Math.round(score))

/**
 * What the Sonnet-builder condition scored in a round, with its gap to each of the other two: its
 * own column, shown only when a round ran it, so the rounds before it read as they did.
 */
const sonnetText = (round: RoundRecord) => {
  const sonnet = conditionScore(round, "holyagent-sonnet")
  if (forCondition(round, "holyagent-sonnet").length === 0) return "not run"
  if (sonnet === undefined) return NOT_RECORDED
  const gapTo = (condition: Condition) => {
    const other = conditionScore(round, condition)
    return other === undefined ? NOT_RECORDED : signed(sonnet - other)
  }
  return `${scoreText(sonnet)} (${gapTo("holyagent")} to HolyAgent, ${gapTo("baseline")} to baseline), cost ${totalCost(round, "holyagent-sonnet")}`
}

const signed = (value: number) => `${value >= 0 ? "+" : "-"}${oneDecimal(Math.abs(value))}`

const crossRoundTable = (rounds: ReadonlyArray<RoundRecord>) => {
  const sonnet = rounds.some((round) => forCondition(round, "holyagent-sonnet").length > 0)
  return table(
    [
      "Round",
      "Valid",
      "Evaluator",
      "HolyAgent mean",
      "Baseline mean",
      ...(sonnet ? ["Sonnet-builder mean"] : []),
      "Outcome",
      "Visions built, HolyAgent / baseline",
      "Cost, HolyAgent / baseline",
      "Exit, HolyAgent / baseline",
    ],
    rounds.map((round) => [
      round.round,
      round.invalid === undefined ? "yes" : "no",
      round.judge === undefined ? NOT_RECORDED : round.judge.evaluation.evaluator.kind,
      scoreText(conditionScore(round, "holyagent")),
      scoreText(conditionScore(round, "baseline")),
      ...(sonnet ? [sonnetText(round)] : []),
      describeOutcome(roundOutcome(round)),
      `${perCondition(round, "holyagent", builtText)} / ${perCondition(round, "baseline", builtText)}`,
      `${totalCost(round, "holyagent")} / ${totalCost(round, "baseline")}`,
      `${perCondition(round, "holyagent", (run) => run.manifest.exit.status)} / ${perCondition(round, "baseline", (run) => run.manifest.exit.status)}`,
    ]),
  )
}

/**
 * What a run is called in a column: its condition, and its run id when the condition has several
 * runs.
 */
const columnName = (round: RoundRecord, run: RunRecord) =>
  forCondition(round, run.manifest.condition).length === 1
    ? NAMES[run.manifest.condition]
    : `${NAMES[run.manifest.condition]} ${run.manifest.runId}`

const gateText = (run: RunRecord, gate: string) => {
  const result = run.capture === undefined ? undefined : gateResults(run.capture)[gate]
  if (result === undefined) return NOT_RECORDED
  return result.status === "pass" ? "pass" : `${result.status}: ${result.summary}`
}

/** The axe scans of a run; a run captured before they were stored has none. */
const scansOf = (run: RunRecord) =>
  run.capture === undefined ? undefined : accessibilityScans(run.capture)

/** What a run's axe scans found, in rule violations. */
const accessibilityText = (run: RunRecord) => {
  const scans = scansOf(run)
  if (scans === undefined) return NOT_RECORDED
  const { findings, serious, targetSize } = accessibilityCounts(scans)
  return `${findings} in ${scans.length} scans (${serious} serious or critical, ${targetSize} touch-target)`
}

const tokenCell = (key: keyof Tokens) => (run: RunRecord) =>
  withCommas((run.metrics?.tokens ?? run.manifest.tokens)[key])

const tokenScope = (run: RunRecord) =>
  run.metrics === undefined ? "main thread only" : "every model of the session, subagents included"

const attemptsText = (run: RunRecord) => {
  const { attempts } = run.manifest
  const backoff = attempts.reduce((sum, attempt) => sum + (attempt.backoffMs ?? 0), 0)
  const outcomes = attempts.map((attempt) => attempt.outcome).join(", ")
  return `${attempts.length} (${outcomes})${backoff > 0 ? `, ${duration(backoff)} of backoff` : ""}`
}

const subagentsText = (run: RunRecord) => {
  const subagents = run.metrics?.subagents
  if (subagents === undefined) return NOT_RECORDED
  const types = Object.entries(subagents.byType)
    .toSorted((a, b) => a[0].localeCompare(b[0]))
    .map(([name, count]) => `${name} ${count}`)
    .join(", ")
  const resumes =
    subagents.resumed === undefined
      ? ""
      : `, ${subagents.resumed} resumed, ${subagents.resumeFailed ?? 0} refused resumes`
  return `${subagents.spawned} spawned${resumes}, ${subagents.completed} completed, ${subagents.failed} failed, ${subagents.stopped} stopped, ${subagents.unfinished} unfinished${types === "" ? "" : ` (${types})`}`
}

const modelCostText = (run: RunRecord) => {
  const models = Object.entries(run.metrics?.models ?? {})
  if (run.metrics === undefined) return NOT_RECORDED
  return models
    .toSorted((a, b) => a[0].localeCompare(b[0]))
    .map(([name, spend]) => `${name} ${money(spend.costUsd)}`)
    .join(", ")
}

/** What each role (the main agent, each subagent type) cost, priced from the calls' tokens. */
const rolesText = (run: RunRecord) => {
  const roles = run.metrics?.roles
  if (roles === undefined) return NOT_RECORDED
  return Object.entries(roles)
    .toSorted((a, b) => a[0].localeCompare(b[0]))
    .map(([role, spend]) => `${role} ${money(spend.costUsd)}`)
    .join(", ")
}

/** The browser the run's capture used: its version, how it was found and whether it launched. */
const renderText = (run: RunRecord) => {
  const { render } = run.manifest
  if (render === undefined) return NOT_RECORDED
  return render.headless === "launched"
    ? `${render.version ?? "unknown version"} (${render.source}), headless launch succeeded`
    : `${render.source}, headless launch failed: ${render.detail ?? "no detail"}`
}

/**
 * The silences of the whole stream. Background agents keep the stream busy while the main agent
 * waits, so this understates the waiting that {@link waitsText} measures.
 */
const silencesText = (run: RunRecord) => {
  if (run.metrics === undefined) return NOT_RECORDED
  const { idle } = run.metrics
  return idle === undefined
    ? "stream not timed"
    : `${idle.gaps} gap(s), ${duration(idle.totalMs)} in total, ${duration(idle.longestMs)} longest`
}

/** A time the metrics record only in later rounds. */
const timeText = (value: number | null | undefined) =>
  value === null || value === undefined ? NOT_RECORDED : duration(value)

const callsText = (run: RunRecord) => {
  const calls = run.metrics?.calls
  return calls === undefined
    ? NOT_RECORDED
    : `${withCommas(calls.root + calls.subagent)} (${withCommas(calls.root)} main agent, ${withCommas(calls.subagent)} subagents)`
}

/** How long the main agent waited, part by part: from its last event of a part to the next start. */
const waitsText = (run: RunRecord) => {
  const parts = run.metrics?.parts
  if (parts === undefined) return NOT_RECORDED
  const waits = parts.flatMap((part) => (part.waitMs === null ? [] : [part.waitMs]))
  return `${waits.length} wait(s), ${duration(waits.reduce((sum, wait) => sum + wait, 0))} in total, ${duration(Math.max(0, ...waits))} longest`
}

const cacheWritesText = (run: RunRecord) => {
  const models = Object.values(run.metrics?.models ?? {})
  if (run.metrics === undefined || models.some((model) => model.cacheCreation1h === undefined))
    return NOT_RECORDED
  const write = (key: "cacheCreation5m" | "cacheCreation1h") =>
    withCommas(models.reduce((sum, model) => sum + (model[key] ?? 0), 0))
  return `${write("cacheCreation5m")} for 5 minutes, ${write("cacheCreation1h")} for 1 hour`
}

const thinkingText = (run: RunRecord) => {
  const models = Object.values(run.metrics?.models ?? {})
  if (run.metrics === undefined || models.some((model) => model.thinking === undefined))
    return NOT_RECORDED
  return withCommas(models.reduce((sum, model) => sum + (model.thinking ?? 0), 0))
}

/** The session priced from its messages, with what its stream lacked, beside the reported cost. */
const pricedText = (run: RunRecord) => {
  const pricing = run.metrics?.pricing
  if (pricing?.streamUsd == null || pricing.outputNotInStreamUsd === null) return NOT_RECORDED
  return `${money(pricing.streamUsd + pricing.outputNotInStreamUsd)} (${money(pricing.streamUsd)} in the stream, ${money(pricing.outputNotInStreamUsd)} of subagent output it lacks)`
}

const recordsText = (run: RunRecord) => {
  const { telemetry } = run
  if (telemetry === undefined) return NOT_RECORDED
  if (telemetry.holyagent.status === "none") return "none (no HolyAgent loaded)"
  const { total } = telemetry.holyagent
  return `${telemetry.holyagent.records} records, ${total.failures} failed, ${duration(total.totalMs)} in total, p95 ${Math.round(total.p95Ms)} ms`
}

const failuresText = (run: RunRecord) => {
  const { telemetry } = run
  if (telemetry === undefined) return NOT_RECORDED
  if (telemetry.holyagent.status === "none") return "none (no HolyAgent loaded)"
  const failures = Object.entries(telemetry.holyagent.failuresByError)
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => `${name} ${count}`)
    .join(", ")
  return failures === "" ? "none" : failures
}

const visionMeans = (run: RunRecord) =>
  run.scores === undefined
    ? NOT_RECORDED
    : run.scores.visions
        .toSorted((a, b) => a.vision - b.vision)
        .map((vision) => `${vision.vision}: ${Math.round(visionMean(vision))}`)
        .join(", ")

const buildText = (run: RunRecord) => {
  const { holyagent } = run.manifest.cell
  return holyagent === "none"
    ? "none (frontend-design skill only)"
    : `${holyagent.version} at ${holyagent.commit.slice(0, 7)}`
}

/**
 * One row per gate of the round's types, in each type's order, labelled as its spec words them. A
 * round holds one type, so the rows are that type's gates; a run of another type shows "not
 * recorded" in a row it has no gate for.
 */
const gateRows = (
  runs: ReadonlyArray<RunRecord>,
  row: (label: string, value: (run: RunRecord) => string) => Array<string>,
) => {
  const gates = new Map<string, string>()
  for (const run of runs)
    for (const gate of typeSpec(run.manifest.cell.type).gates)
      if (!gates.has(gate.id)) gates.set(gate.id, gate.label)
  return [...gates].map(([id, label]) => row(`Gate: ${label}`, (run) => gateText(run, id)))
}

const runTable = (round: RoundRecord) => {
  const runs = round.runs
  const row = (label: string, value: (run: RunRecord) => string) => [label, ...runs.map(value)]
  // Only a round with these measurements shows their rows, so the rounds before them read as they did.
  const measured = runs.some((run) => run.metrics?.parts !== undefined)
  const rowsIf = (shown: boolean, ...rows: Array<Array<string>>) => (shown ? rows : [])
  return table(
    ["", ...runs.map((run) => columnName(round, run))],
    [
      row("Run", (run) => run.manifest.runId),
      row("HolyAgent build", buildText),
      row("Judge mean, of 1000", (run) =>
        run.scores === undefined ? NOT_RECORDED : String(Math.round(runMean(run.scores))),
      ),
      row("Vision means", visionMeans),
      row("Visions built", builtText),
      ...gateRows(runs, row),
      // Only a round with scans shows the row, so the rounds captured before them read as they did.
      ...(runs.some((run) => scansOf(run) !== undefined)
        ? [row("Accessibility findings", accessibilityText)]
        : []),
      row("Exit", (run) => exitText(run.manifest)),
      row("Wall time", (run) => duration(wallMs(run.manifest))),
      ...rowsIf(
        measured,
        row("Main agent active time", (run) => timeText(run.metrics?.rootActiveMs)),
        row("Main agent waiting for agents", (run) => timeText(run.metrics?.waitMs)),
        row("Waits, by part", waitsText),
      ),
      row("Attempts", attemptsText),
      row("Cost", (run) => money(run.manifest.costUsd)),
      ...rowsIf(
        measured,
        row("Cost on Claude Max 5x ($100)", planMoney(100)),
        row("Cost on Claude Ultra ($200)", planMoney(200)),
      ),
      ...rowsIf(measured, row("Cost priced from messages", pricedText)),
      row("Cost by model", modelCostText),
      row("Turns", (run) => String(run.manifest.turns)),
      ...rowsIf(measured, row("Model calls", callsText)),
      row("Input tokens", tokenCell("input")),
      row("Output tokens", tokenCell("output")),
      row("Cache write tokens", tokenCell("cacheCreation")),
      ...rowsIf(
        measured,
        row("Cache writes by lifetime", cacheWritesText),
        row("Thinking tokens", thinkingText),
      ),
      row("Cache read tokens", tokenCell("cacheRead")),
      row("Token scope", tokenScope),
      row("Subagents", subagentsText),
      ...rowsIf(
        runs.some((run) => run.metrics?.roles !== undefined),
        row("Cost by role", rolesText),
      ),
      ...rowsIf(
        runs.some((run) => run.manifest.render !== undefined),
        row("Render browser", renderText),
      ),
      row("Wakes of the main agent", (run) =>
        run.metrics === undefined ? NOT_RECORDED : String(run.metrics.wakes),
      ),
      row("Permission denials", (run) =>
        run.metrics === undefined ? NOT_RECORDED : String(run.metrics.permissionDenials.total),
      ),
      row("Stream silences of a minute or more", silencesText),
      row("HolyAgent records", recordsText),
      row("HolyAgent failures by error", failuresText),
    ],
  )
}

/**
 * Each way the runs of a round could not reach the same things: a tool or an MCP server that some
 * runs had and others lacked, or another permission mode or sandbox. Such a difference can decide a
 * score by itself, so it is said beside the result. A round with a run that did not record its
 * access says so instead, because nothing then shows that the runs were equal.
 */
const accessNotes = (round: RoundRecord) => {
  const runs = round.runs.map((run) => ({
    name: columnName(round, run),
    access: run.manifest.loaded?.access,
  }))
  if (runs.every((run) => run.access === undefined)) return []
  const unknown = runs.filter((run) => run.access === undefined).map((run) => run.name)
  const known = runs.flatMap(({ name, access }) => (access === undefined ? [] : [{ name, access }]))
  const lacking = (kind: string, of: (access: Access) => ReadonlyArray<string>) =>
    [...new Set(known.flatMap(({ access }) => of(access)))].sort().flatMap((item) => {
      const without = known.filter(({ access }) => !of(access).includes(item))
      return without.length === 0
        ? []
        : [
            `Unequal access: ${without.map(({ name }) => name).join(", ")} had no ${kind} ${item}, which the other runs had.`,
          ]
    })
  const differing = (what: string, of: (access: Access) => string) =>
    new Set(known.map(({ access }) => of(access))).size < 2
      ? []
      : [
          `Unequal access: the ${what} differed (${known.map(({ name, access }) => `${name} ${of(access)}`).join(", ")}).`,
        ]
  return [
    ...(unknown.length === 0
      ? []
      : [`Access not recorded for ${unknown.join(", ")}, so equal access is unproven.`]),
    ...lacking("tool", (access) => access.tools),
    ...lacking("MCP server", (access) => access.mcpServers),
    ...differing("permission mode", (access) => access.permissionMode ?? NOT_RECORDED),
    ...differing("sandbox", (access) =>
      access.sandbox === undefined ? NOT_RECORDED : access.sandbox ? "on" : "off",
    ),
  ]
}

/**
 * The facts of a round that a table cell cannot carry: why it is invalid, a timeout, a missing
 * vision.
 */
const roundNotes = (round: RoundRecord) => {
  const notes: Array<string> = []
  if (round.invalid !== undefined) notes.push(`Invalid: ${round.invalid}`)
  notes.push(...accessNotes(round))
  for (const run of round.runs) {
    const name = columnName(round, run)
    const { manifest } = run
    if (manifest.exit.status === "timed-out")
      notes.push(
        `${name} timed out: the session was stopped by its time limit after ${duration(wallMs(manifest))} of wall time${
          manifest.timeoutMs === undefined
            ? " (the manifest does not record the limit)"
            : ` (limit ${duration(manifest.timeoutMs)})`
        }.`,
      )
    else if (manifest.exit.status !== "completed")
      notes.push(
        `${name} ended ${manifest.exit.status}${manifest.exit.detail === undefined ? "" : `: ${manifest.exit.detail}`}.`,
      )
    const unbuilt = unbuiltVisions(run)
    if (unbuilt.length > 0)
      notes.push(
        `${name} has ${VISION_COUNT - unbuilt.length} of ${VISION_COUNT} visions built: ${
          unbuilt.length === VISION_COUNT
            ? "none scored above 0"
            : `vision ${unbuilt.join(", ")} scored 0 on every criterion`
        }, and the judge's mean counts it as 0 over five visions.`,
      )
    if (manifest.reusedFrom !== undefined)
      notes.push(
        `${name} is reused from run ${manifest.reusedFrom.runId} of round ${manifest.reusedFrom.round}.`,
      )
  }
  return notes
}

const statedVerdict = (round: RoundRecord) => {
  const verdict = round.judge?.verdict
  if (verdict === undefined) return undefined
  if (verdict === "tie") return "tie"
  const runId = round.judge?.evaluation.blinding?.[verdict]
  const run = round.runs.find((candidate) => candidate.manifest.runId === runId)
  return run === undefined ? undefined : NAMES[run.manifest.condition]
}

const judgeLines = (round: RoundRecord) => {
  const { judge } = round
  if (judge === undefined) return ["Judge: not judged (the round has no judge/scores.json)."]
  const { kind, id } = judge.evaluation.evaluator
  const holyagent = conditionScore(round, "holyagent")
  const baseline = conditionScore(round, "baseline")
  const lines = [
    `Evaluator: ${kind} \`${id}\`, rubric ${judge.evaluation.rubric}, scores out of ${MAX_SCORE}.`,
    `Judge's margin: ${judge.margin === undefined ? NOT_RECORDED : `${judge.margin} points (named in judge/report.md; scores.json holds none)`}.`,
  ]
  if (judge.evaluation.derivedFrom !== undefined)
    lines.push(`Scores converted from an earlier record: ${judge.evaluation.derivedFrom}.`)
  if (judge.evaluation.judgeKit !== undefined)
    lines.push(`Judge kit: commit ${judge.evaluation.judgeKit.commit.slice(0, 7)}.`)
  if (holyagent !== undefined && baseline !== undefined)
    lines.push(
      `Judge means: HolyAgent ${oneDecimal(holyagent)}, baseline ${oneDecimal(baseline)}, a gap of ${oneDecimal(Math.abs(holyagent - baseline))}.`,
    )
  const sonnet = conditionScore(round, "holyagent-sonnet")
  if (sonnet !== undefined)
    lines.push(
      `Judge mean of the Sonnet-builder condition: ${oneDecimal(sonnet)}${
        holyagent === undefined ? "" : `, ${signed(sonnet - holyagent)} to HolyAgent`
      }${baseline === undefined ? "" : `, ${signed(sonnet - baseline)} to baseline`}.`,
    )
  const stated = statedVerdict(round)
  if (stated !== undefined) lines.push(`Verdict stated in the judge's report: ${stated}.`)
  lines.push(`Outcome: ${describeOutcome(roundOutcome(round))}.`)
  return lines
}

const roundSection = (round: RoundRecord) => {
  const notes = roundNotes(round)
  return [
    `## ${round.round}${round.invalid === undefined ? "" : " (INVALID)"}`,
    "",
    ...judgeLines(round).map((line) => `- ${line}`),
    ...notes.map((note) => `- ${note}`),
    "",
    round.runs.length === 0 ? "The round has no run folders." : runTable(round),
  ].join("\n")
}

/**
 * The text of `benchmark/comparison.md` for the rounds read: a cross-round table, then one section
 * per round with the judge's outcome and every run's gates, exit, time, cost, tokens, subagents and
 * telemetry. A value a round does not record reads {@link NOT_RECORDED}. It is a pure function of
 * the records, so the same rounds always give the same file.
 */
export const renderComparison = (rounds: ReadonlyArray<RoundRecord>) =>
  [
    "# Benchmark comparison",
    "",
    'Generated by `mise run benchmark -- compare` from the committed folders under `benchmark/rounds/` (`manifest.json`, `capture.json`, `metrics.json`, `telemetry.json` and `judge/scores.json` of each run, `round.json` and `judge/report.md` of each round). Do not edit it: run the command again after a round is exported. Every number is read from those files, and a value a round does not record reads "not recorded", never an estimate.',
    "",
    "Judge means are out of 1000 and count a vision that did not render as 0, so five visions always make the denominator. A gap no larger than the judge's margin is a tie. Token counts of runs without a `metrics.json` cover the main thread only and are not comparable with the later rounds' counts, which cover every model of the session.",
    "",
    "## Across rounds",
    "",
    rounds.length === 0 ? "No round is committed." : crossRoundTable(rounds),
    "",
    ...rounds.flatMap((round) => [roundSection(round), ""]),
  ]
    .join("\n")
    .trimEnd()
    .concat("\n")

/**
 * The `compare` command: `compare [--rounds <folder>] [--to <file>]`. It writes the comparison of
 * every round under the rounds folder (`benchmark/rounds` of this repository by default) to
 * `benchmark/comparison.md` (or `--to`), so a new round needs only the command run again, and says
 * whether the newest round needs a second run (see {@link repeatAdvice}).
 */
export const compareCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            rounds: { type: "string", default: ROUNDS_DIRECTORY },
            to: { type: "string", default: COMPARISON_FILE },
          },
          strict: true,
        }),
      catch: (cause) => new BenchmarkUsage({ detail: String(cause) }),
    })
    const rounds = yield* readRounds(resolve(values.rounds))
    yield* writeText(resolve(values.to), renderComparison(rounds))
    yield* Console.log(`compared ${rounds.length} rounds into ${resolve(values.to)}`)
    // The repeat rule is for the newest round, the one just exported; the file does not carry it.
    const newest = rounds.at(-1)
    const advice = newest === undefined ? undefined : repeatAdvice(newest)
    if (advice !== undefined) yield* Console.log(describeRepeat(advice))
    return 0
  })
