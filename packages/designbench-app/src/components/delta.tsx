/** @jsxImportSource react */
import { IconArrowDownRight, IconArrowUpRight, IconMinus } from "@tabler/icons-react"

import { cn } from "../lib/cn.ts"
import { formatDelta } from "../lib/format.ts"

/**
 * A signed difference as an arrow, a sign and a number, so color is never the only sign. `up` and
 * `down` name what a rise means, for the screen reader.
 */
export function Delta({
  delta,
  className,
}: {
  readonly delta: number | null
  readonly className?: string
}) {
  if (delta === null)
    return <span className={cn("t-num text-[0.875rem] text-ink-3", className)}>none</span>
  const [Icon, tone, word] =
    delta > 0
      ? ([IconArrowUpRight, "text-pass", "up"] as const)
      : delta < 0
        ? ([IconArrowDownRight, "text-fail", "down"] as const)
        : ([IconMinus, "text-ink-3", "unchanged"] as const)
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 t-num text-[0.875rem] font-semibold whitespace-nowrap",
        tone,
        className,
      )}>
      <Icon aria-hidden size={16} />
      <span className="sr-only">{word} </span>
      {formatDelta(delta)}
    </span>
  )
}

/** The difference of two optional numbers, or `null` when either is missing. */
export const differenceOf = (
  from: number | null | undefined,
  to: number | null | undefined,
): number | null =>
  from === null || from === undefined || to === null || to === undefined ? null : to - from
