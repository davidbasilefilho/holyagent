/** @jsxImportSource react */
import {
  IconAlertTriangle,
  IconArchive,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleHalf2,
  IconCircleX,
  IconEqual,
  IconTrophy,
} from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../lib/cn.ts"
import { CONDITION_LABELS, CONDITIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow, Verdict } from "../shared/data.ts"
import { MAX_SCORE } from "../shared/rubric.ts"

/** The text color class of a condition's series. */
export const CONDITION_TEXT: Readonly<Record<Condition, string>> = {
  baseline: "text-baseline",
  holyagent: "text-holyagent",
}

/** The fill class of a condition's series. */
export const CONDITION_FILL: Readonly<Record<Condition, string>> = {
  baseline: "bg-baseline",
  holyagent: "bg-holyagent",
}

/** The conditions in the order the site shows them: HolyAgent first, the baseline beside it. */
export const SHOWN_CONDITIONS: ReadonlyArray<Condition> = ["holyagent", "baseline"]

/** A condition's series mark: a small square in its color. */
export function ConditionMark({
  condition,
  className,
}: {
  readonly condition: Condition
  readonly className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-[3px]",
        CONDITION_FILL[condition],
        className,
      )}
    />
  )
}

/**
 * The condition's name led by its series mark; the name carries the meaning, the color helps find
 * it.
 */
export function ConditionName({
  condition,
  className,
}: {
  readonly condition: Condition
  readonly className?: string
}) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold", className)}>
      <ConditionMark condition={condition} />
      {CONDITION_LABELS[condition]}
    </span>
  )
}

const VERDICT_WORDS: Readonly<Record<Verdict, string>> = {
  baseline: "Baseline ahead",
  holyagent: "HolyAgent ahead",
  tie: "Tie",
  invalid: "Invalid",
  unjudged: "Not judged",
}

/** What a round's verdict is, as a person reads it: who is ahead, a tie, or why there is none. */
export const verdictWords = (verdict: Verdict): string => VERDICT_WORDS[verdict]

/** The gap between the two run means, or `null` when either is missing. */
export const gapOf = (round: RoundRow): number | null =>
  round.scores.baseline === null || round.scores.holyagent === null
    ? null
    : Math.abs(round.scores.holyagent - round.scores.baseline)

/**
 * Why the verdict is what it is, in one line: a tie names the gap and the judge's margin, a lead
 * names the gap, an invalid round says so. `25-point` is joined by a non-breaking hyphen, so it
 * never wraps in the middle.
 */
export const verdictReason = (round: RoundRow): string => {
  const gap = gapOf(round)
  if (round.verdict === "invalid") return "Its sessions were lost, so its scores say nothing."
  if (round.verdict === "unjudged" || gap === null) return "No judge scored it."
  const source = round.verdictSource === "judge" ? "the judge's" : "the default"
  if (round.verdict === "tie")
    return `A ${gap}\u2011point gap, within ${source} ${round.margin}\u2011point margin.`
  return `Ahead by ${gap} points, past ${source} ${round.margin}\u2011point margin.`
}

/** The verdict of a round as an icon and words, never as a color alone. */
export function VerdictBadge({
  verdict,
  className,
}: {
  readonly verdict: Verdict
  readonly className?: string
}) {
  const icon: Readonly<Record<Verdict, ReactNode>> = {
    baseline: <IconTrophy aria-hidden size={16} className="text-baseline" />,
    holyagent: <IconTrophy aria-hidden size={16} className="text-holyagent" />,
    tie: <IconEqual aria-hidden size={16} className="text-ink-2" />,
    invalid: <IconAlertTriangle aria-hidden size={16} className="text-fail" />,
    unjudged: <IconCircleDashed aria-hidden size={16} className="text-skip" />,
  }
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-semibold tracking-normal whitespace-nowrap",
        verdict === "invalid" ? "bg-fail/10 text-ink" : "bg-ink/6 text-ink",
        className,
      )}>
      {icon[verdict]}
      {VERDICT_WORDS[verdict]}
    </span>
  )
}

/**
 * The label of a deprecated round: an icon and the word, in the quiet style of the verdict badge so
 * it never reads as the round's outcome.
 */
export function DeprecatedBadge({ className }: { readonly className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border border-line-strong px-2.5 text-[0.8125rem] font-semibold whitespace-nowrap text-ink-2",
        className,
      )}>
      <IconArchive aria-hidden size={16} />
      Deprecated
    </span>
  )
}

/** What a gate, or a run's set of gates, came to. */
export type GateStatus = "pass" | "partial" | "fail" | "skipped"

/**
 * One gate's result as an icon and a word. `partial` is for a run's set of gates when some but not
 * all passed: a half circle in the quiet ink, so a run that passed five of six does not read as a
 * failure.
 */
export function GateMark({
  status,
  compact = false,
}: {
  readonly status: GateStatus
  readonly compact?: boolean
}) {
  const words = {
    pass: "Passed",
    partial: "Partly passed",
    fail: "Failed",
    skipped: "Skipped",
  } as const
  const icon = {
    pass: <IconCircleCheck aria-hidden size={18} className="text-pass" />,
    partial: <IconCircleHalf2 aria-hidden size={18} className="text-ink-2" />,
    fail: <IconCircleX aria-hidden size={18} className="text-fail" />,
    skipped: <IconCircleDashed aria-hidden size={18} className="text-skip" />,
  } as const
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.875rem]">
      {icon[status]}
      <span className={compact ? "sr-only" : undefined}>{words[status]}</span>
    </span>
  )
}

/** A bar for a 0 to 1000 score in a condition's color, filling from the left once it appears. */
export function ScoreBar({
  score,
  condition,
  className,
}: {
  readonly score: number | null
  readonly condition: Condition
  readonly className?: string
}) {
  const share = score === null ? 0 : Math.max(0, Math.min(1, score / MAX_SCORE))
  return (
    <span
      aria-hidden
      className={cn("block h-1.5 overflow-hidden rounded-full bg-ink/8", className)}>
      <span
        className={cn("fill-in block h-full origin-left rounded-full", CONDITION_FILL[condition])}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  )
}

/**
 * Both conditions of a round, side by side on one 0 to 1000 scale: each condition's name, its run
 * mean as a number and a bar. The name is written out, so the rows never rely on color. It is the
 * compact form a table row uses.
 */
export function DuelCell({ round }: { readonly round: RoundRow }) {
  return (
    <div className="grid min-w-52 grid-cols-[auto_auto_1fr] items-center gap-x-3 gap-y-1.5">
      {SHOWN_CONDITIONS.map((condition) => (
        <div key={condition} className="contents">
          <span className="inline-flex items-center gap-2 text-[0.8125rem] text-ink-2">
            <ConditionMark condition={condition} />
            {CONDITION_LABELS[condition]}
          </span>
          <span className="w-9 text-right t-num text-[0.9375rem] font-semibold">
            {round.scores[condition] ?? "none"}
          </span>
          <ScoreBar score={round.scores[condition]} condition={condition} />
        </div>
      ))}
    </div>
  )
}

/** What a run's set of gates came to: all passed, some, none, or not run. */
export const gatesStatus = (
  gates: { readonly passed: number; readonly total: number } | null,
): GateStatus =>
  gates === null
    ? "skipped"
    : gates.passed >= gates.total
      ? "pass"
      : gates.passed === 0
        ? "fail"
        : "partial"

/**
 * The gap between the two conditions against the tie margin, drawn as a measure rather than a
 * control: a bar as long as the gap, in the leader's color, over a track whose hatched start is the
 * margin, ended by a dashed line. A bar that stops inside the hatching is a tie. There is no knob,
 * so nothing invites a drag.
 */
export function GapGauge({ round }: { readonly round: RoundRow }) {
  const gap = gapOf(round)
  const span = Math.max(round.margin * 3, (gap ?? 0) * 1.25, 1)
  const at = gap === null ? 0 : Math.min(1, gap / span)
  const margin = (round.margin / span) * 100
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="relative h-3 overflow-hidden rounded-[3px] bg-ink/6">
        <span
          className="absolute inset-y-0 left-0 border-r border-dashed border-ink-3 bg-[repeating-linear-gradient(135deg,var(--line-strong)_0_2px,transparent_2px_6px)]"
          style={{ width: `${margin}%` }}
        />
        <span
          className={cn(
            "fill-in absolute top-1/2 left-0 h-1.5 origin-left -translate-y-1/2 rounded-r-[2px]",
            round.verdict === "tie" || gap === null
              ? "bg-ink-2"
              : CONDITION_FILL[round.verdict === "baseline" ? "baseline" : "holyagent"],
          )}
          style={{ width: `${at * 100}%` }}
        />
      </div>
      <div className="flex justify-between t-label t-num">
        <span>Gap {gap ?? "none"}</span>
        <span>Margin {round.margin}</span>
      </div>
    </div>
  )
}

/** The conditions of a round in the order they are shown, with their scores. */
export const conditionScores = (
  round: RoundRow,
): ReadonlyArray<{ readonly condition: Condition; readonly score: number | null }> =>
  CONDITIONS.toSorted((a, b) => SHOWN_CONDITIONS.indexOf(a) - SHOWN_CONDITIONS.indexOf(b)).map(
    (condition) => ({ condition, score: round.scores[condition] }),
  )
