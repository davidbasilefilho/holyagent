import { join } from "node:path"

import { Effect, Schema } from "effect"

import { BenchmarkFile, RecordInvalid } from "./errors.ts"
import { fileExists } from "./store.ts"

/** The optional round-level record: why a round is invalid and the changes it produced. */
export const ROUND_FILE = "round.json"

/** The folder of a round's judge, and the report in it. */
export const JUDGE_DIR = "judge"
/** The judge's report, inside {@link JUDGE_DIR}. */
export const JUDGE_REPORT = "report.md"

const Text = Schema.String.check(Schema.isNonEmpty())

const ChangeRecord = Schema.Struct({
  title: Text,
  pr: Schema.optionalKey(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1))),
  url: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^https:\/\/\S+$/))),
})

/**
 * The record a round may carry beside its runs, `<round>/round.json`. `invalid` is the reason a
 * round does not count, so the comparison leaves it out of the version-to-version changes;
 * `changes` lists the pull requests or commits the round produced. Both are optional, so a round
 * written before this record existed still publishes.
 */
export const RoundFile = Schema.Struct({
  invalid: Schema.optionalKey(Text),
  changes: Schema.optionalKey(Schema.Array(ChangeRecord)),
})
/** The record a round may carry beside its runs. */
export type RoundFile = typeof RoundFile.Type

/**
 * Reads `<round folder>/round.json`; undefined when the round has none, a failure when it is
 * damaged.
 */
export const readRoundFile = (roundDir: string) => {
  const path = join(roundDir, ROUND_FILE)
  return Effect.gen(function* () {
    if (!(yield* fileExists(path))) return undefined
    const text = yield* Effect.tryPromise({
      try: () => Bun.file(path).text(),
      catch: (cause) => new BenchmarkFile({ path, cause }),
    })
    return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(RoundFile), {
      onExcessProperty: "error",
    })(text).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))
  })
}

/** Reads `<round folder>/judge/report.md`; undefined when no judge report exists. */
export const readJudgeReport = (roundDir: string) => {
  const path = join(roundDir, JUDGE_DIR, JUDGE_REPORT)
  return Effect.gen(function* () {
    if (!(yield* fileExists(path))) return undefined
    return yield* Effect.tryPromise({
      try: () => Bun.file(path).text(),
      catch: (cause) => new BenchmarkFile({ path, cause }),
    })
  })
}

/** What a judge report says, keyed by condition once the blinding is undone. */
export interface JudgeResult {
  /** The condition the judge preferred, `tie`, or null when the report names no verdict. */
  readonly verdict: "holyagent" | "baseline" | "tie" | null
  /** The report's own one-line summary, or null. */
  readonly summary: string | null
  readonly holyagent: number | null
  readonly baseline: number | null
  /** The most a build can score, from the report's "<total> of <max>"; null when it is not stated. */
  readonly max: number | null
}

const CONDITION_WORD = "(holyagent|baseline)"
const BLINDING = new RegExp(
  `^Blinding:\\s*A\\s*=\\s*${CONDITION_WORD}\\b[^\\n]*?,\\s*B\\s*=\\s*${CONDITION_WORD}\\b`,
  "im",
)
const VISION_TOTAL = /^([AB])(\d+)\b[^\n]*?\(total (\d+)\)/gm
const MAX_SCORE = /\b\d+ of (\d+)\b/
const VERDICT = /\bVerdict[:\s]+(A|B|tie)\b/i
const SUMMARY = /^judge-report:\s*(.+)$/im
const RESULT = /^result:\s*(.+)$/im

/**
 * Reads a judge report. The judge is blinded: the report names the two builds A and B on a
 * `Blinding: A=<condition>, B=<condition>` line, scores each vision as `A1 (total 127)`, and states
 * the maximum in a line such as "scored 603 of 750" and its decision as "Verdict A". A build's
 * score is the sum of its visions' totals. Whatever the report does not state stays null, so a
 * report in another shape is still stored and linked, only without numbers.
 */
export const parseJudgeReport = (text: string): JudgeResult => {
  const blinding = BLINDING.exec(text)
  const letters: Record<string, "holyagent" | "baseline"> = {}
  if (blinding?.[1] !== undefined && blinding[2] !== undefined) {
    letters["A"] = blinding[1].toLowerCase() === "holyagent" ? "holyagent" : "baseline"
    letters["B"] = blinding[2].toLowerCase() === "holyagent" ? "holyagent" : "baseline"
  }
  // One total for each vision: a vision the report names twice counts once, at its first total.
  const visions = new Map<string, number>()
  for (const match of text.matchAll(VISION_TOTAL)) {
    const key = `${match[1]}${match[2]}`
    if (!visions.has(key)) visions.set(key, Number(match[3]))
  }
  const totals: Record<string, number> = {}
  for (const [key, total] of visions) {
    const letter = key.slice(0, 1)
    totals[letter] = (totals[letter] ?? 0) + total
  }
  const byCondition = (condition: "holyagent" | "baseline") => {
    const letter = Object.keys(letters).find((key) => letters[key] === condition)
    return letter === undefined ? null : (totals[letter] ?? null)
  }
  const said = VERDICT.exec(text)?.[1]
  const verdict =
    said === undefined
      ? null
      : said.toLowerCase() === "tie"
        ? "tie"
        : (letters[said.toUpperCase()] ?? null)
  const summary = (SUMMARY.exec(text)?.[1] ?? RESULT.exec(text)?.[1])?.trim() ?? null
  const max = MAX_SCORE.exec(text)?.[1]
  return {
    verdict,
    summary: summary === null || summary === "" ? null : summary.slice(0, 300),
    holyagent: byCondition("holyagent"),
    baseline: byCondition("baseline"),
    max: max === undefined ? null : Number(max),
  }
}
