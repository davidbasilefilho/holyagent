/** @jsxImportSource react */
import { IconArrowsLeftRight, IconX } from "@tabler/icons-react"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"

import { HideInvalid } from "../components/hide-invalid.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { Page, PageHead } from "../components/page.tsx"
import { RoundsTable } from "../components/rounds-table.tsx"
import { Block } from "../components/skeleton.tsx"
import { Button, buttonClass } from "../components/ui/button.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { cn } from "../lib/cn.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { comparisonOf, pickedWords, visibleRounds } from "../lib/rounds.ts"
import type { Picks } from "../lib/rounds.ts"

/** The rounds list: every round with both conditions side by side, and the way to compare them. */
export const Route = createFileRoute("/rounds/")({ component: RoundsPage })

/**
 * The line above the table that says what the picked rounds will compare, with the way to clear
 * them and the comparison itself. It keeps its height with nothing picked, so no row moves.
 */
function CompareBar({
  picked,
  onClear,
}: {
  readonly picked: ReadonlyArray<string>
  readonly onClear: () => void
}) {
  const { rounds } = useBenchmark()
  const hideInvalid = useHideInvalid()
  const compared = comparisonOf(picked, visibleRounds(rounds, hideInvalid))
  const ready = compared.length >= 2
  return (
    <div className="flex min-h-10 items-center justify-between gap-x-4 gap-y-2 max-sm:flex-col max-sm:items-stretch">
      <p role="status" className="min-w-0 flex-1 t-body text-ink-2 max-sm:min-h-12">
        {pickedWords(picked, compared)}
        <span className={cn("max-md:hidden pointer-coarse:hidden", picked.length > 0 && "hidden")}>
          {" "}
          Hold Ctrl (Command on a Mac) to add one, or Shift to pick a range.
        </span>
      </p>
      <div className="flex items-center gap-2 max-sm:flex-row-reverse max-sm:justify-end">
        <Button variant="ghost" onClick={onClear} className={cn(picked.length === 0 && "hidden")}>
          <IconX aria-hidden size={18} />
          Clear
        </Button>
        <OriginLink
          to="/compare"
          search={{ rounds: picked.join(",") }}
          aria-disabled={!ready}
          tabIndex={ready ? undefined : -1}
          className={cn(
            buttonClass(ready ? "primary" : "quiet", "md"),
            !ready && "pointer-events-none",
          )}>
          <IconArrowsLeftRight aria-hidden size={18} />
          Compare
        </OriginLink>
      </div>
    </div>
  )
}

function RoundsPage() {
  const { rounds, ready } = useBenchmark()
  const hideInvalid = useHideInvalid()
  const shown = visibleRounds(rounds, hideInvalid)
  const [picks, setPicks] = useState<Picks>({ picked: [] })
  const picked = picks.picked.filter((id) => shown.some((round) => round.id === id))
  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        title="Rounds"
        lead="Each round holds both builds of the same brief."
        actions={<HideInvalid />}
      />
      <div className="flex flex-col gap-3">
        <CompareBar picked={picked} onClear={() => setPicks({ picked: [] })} />
        {ready ? (
          <RoundsTable rounds={shown} picks={{ ...picks, picked }} onPick={setPicks} />
        ) : (
          <Block className="h-72" />
        )}
      </div>
    </Page>
  )
}
