/** @jsxImportSource react */
import { cn } from "../lib/cn.ts"
import type { RoundRow } from "../shared/data.ts"
import { provenanceText } from "../shared/provenance.ts"

/**
 * The line that says what a round's scores rest on: `judge @ <commit> / <condition and version> @
 * <commit>`. It sits wherever a round's scores are shown, and stays out of the layout for a round
 * that was not judged.
 */
export function Provenance({
  round,
  className,
}: {
  readonly round: Pick<RoundRow, "judge" | "judgeKit" | "origins">
  readonly className?: string
}) {
  return (
    <p className={cn("t-label font-normal t-num", round.judge === null && "hidden", className)}>
      {provenanceText(round)}
    </p>
  )
}
