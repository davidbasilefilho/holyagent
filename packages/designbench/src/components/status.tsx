/** @jsxImportSource react */
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleX,
  IconEqual,
} from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../lib/cn.ts"
import { CONDITION_LABELS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { Verdict } from "../shared/data.ts"
import { MAX_SCORE } from "../shared/rubric.ts"

/** The color class of a condition's series, so a number can be traced to its condition. */
export const CONDITION_TEXT: Readonly<Record<Condition, string>> = {
  baseline: "text-baseline",
  holyagent: "text-holyagent",
}

/** The fill class of a condition's series. */
export const CONDITION_FILL: Readonly<Record<Condition, string>> = {
  baseline: "bg-baseline",
  holyagent: "bg-holyagent",
}

/**
 * The condition's name, led by its series color; the name carries the meaning and the color only
 * helps find it.
 */
export function ConditionName({
  condition,
  className,
}: {
  readonly condition: Condition
  readonly className?: string
}) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-medium", className)}>
      <span aria-hidden className={cn("size-2.5 rounded-full", CONDITION_FILL[condition])} />
      {CONDITION_LABELS[condition]}
    </span>
  )
}

const VERDICT_WORDS: Readonly<Record<Verdict, string>> = {
  baseline: "Baseline ahead",
  holyagent: "HolyAgent ahead",
  tie: "Tie",
  invalid: "Invalid round",
  unjudged: "Not judged",
}

/** The verdict of a round as an icon and words, never as a color alone. */
export function VerdictBadge({ verdict }: { readonly verdict: Verdict }) {
  const icon: Readonly<Record<Verdict, ReactNode>> = {
    baseline: <IconCircleCheck aria-hidden size={16} className="text-baseline" />,
    holyagent: <IconCircleCheck aria-hidden size={16} className="text-holyagent" />,
    tie: <IconEqual aria-hidden size={16} />,
    invalid: <IconAlertTriangle aria-hidden size={16} className="text-fail" />,
    unjudged: <IconCircleDashed aria-hidden size={16} className="text-skip" />,
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
      {icon[verdict]}
      {VERDICT_WORDS[verdict]}
    </span>
  )
}

/** One gate's result as an icon and words. */
export function GateMark({ status }: { readonly status: "pass" | "fail" | "skipped" }) {
  const words = { pass: "Passed", fail: "Failed", skipped: "Skipped" } as const
  const icon = {
    pass: <IconCircleCheck aria-hidden size={18} className="text-pass" />,
    fail: <IconCircleX aria-hidden size={18} className="text-fail" />,
    skipped: <IconCircleDashed aria-hidden size={18} className="text-skip" />,
  } as const
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium">
      {icon[status]}
      {words[status]}
    </span>
  )
}

/**
 * A score on the 0 to 1000 scale as a number and a thin bar from the left edge, in the condition's
 * color.
 */
export function ScoreMeter({
  score,
  condition,
  label,
}: {
  readonly score: number | null
  readonly condition: Condition
  readonly label: string
}) {
  const share = score === null ? 0 : Math.max(0, Math.min(1, score / MAX_SCORE))
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-lg leading-none font-semibold tabular-nums">
        {score === null ? "none" : Math.round(score)}
      </span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={MAX_SCORE}
        aria-valuenow={score ?? 0}
        className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-surface-2">
        <div
          className={cn("h-full origin-left rounded-full", CONDITION_FILL[condition])}
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
    </div>
  )
}
