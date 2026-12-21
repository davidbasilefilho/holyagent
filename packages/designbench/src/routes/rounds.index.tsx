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

/** The rounds list: every round with both conditions side by side, and the way to compare them. */
export const Route = createFileRoute("/rounds/")({ component: RoundsPage })

/**
 * The bar above the table that the round boxes feed: what the picked rounds will compare, a way to
 * clear them and the link to the comparison. It is always there, so the boxes have a visible
 * purpose before the first is ticked, and it sits beside the rows it acts on, not at the screen's
 * far edge.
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
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border px-4 py-2 transition-colors duration-[var(--dur-2)]",
        picked.length === 0 ? "border-line bg-surface" : "border-accent/40 bg-accent/8",
      )}>
      <p role="status" className="min-w-0 flex-1 basis-60 t-body">
        {pickedWords(picked, compared)}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={onClear}
          className={cn(picked.length === 0 && "hidden")}>
          <IconX aria-hidden size={16} />
          Clear
        </Button>
        <OriginLink
          to="/compare"
          search={{ rounds: picked.join(",") }}
          aria-disabled={!ready}
          tabIndex={ready ? undefined : -1}
          className={cn(buttonClass("primary", "md"), !ready && "pointer-events-none")}>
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
  const [picked, setPicked] = useState<ReadonlyArray<string>>([])
  const kept = picked.filter((id) => shown.some((round) => round.id === id))
  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        title="Rounds"
        lead="Each round holds both builds of the same brief."
        actions={<HideInvalid />}
      />
      <div className="flex flex-col gap-3">
        <CompareBar picked={kept} onClear={() => setPicked([])} />
        {ready ? (
          <RoundsTable
            rounds={shown}
            selectable
            selected={kept}
            onToggle={(id, on) =>
              setPicked((current) =>
                on ? [...current, id] : current.filter((other) => other !== id),
              )
            }
          />
        ) : (
          <Block className="h-72" />
        )}
      </div>
    </Page>
  )
}
