/** @jsxImportSource react */
import { IconArrowsLeftRight, IconX } from "@tabler/icons-react"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"

import { OriginLink } from "../components/origin-link.tsx"
import { Page, PageHead } from "../components/page.tsx"
import { RoundsTable } from "../components/rounds-table.tsx"
import { Block } from "../components/skeleton.tsx"
import { Button, buttonClass } from "../components/ui/button.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { cn } from "../lib/cn.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { comparisonOf, visibleRounds } from "../lib/rounds.ts"

/** The rounds list: every round with both conditions side by side, and the way to compare them. */
export const Route = createFileRoute("/rounds/")({ component: RoundsPage })

/**
 * The bar that rises from the bottom edge once a round is picked: what the comparison will hold and
 * the link to it. It stays mounted and slides back down when nothing is picked.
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
  const open = picked.length > 0
  const words =
    picked.length === 1
      ? compared.length === 2
        ? `${compared[1]?.id} against ${compared[0]?.id}, the round before it`
        : `${picked[0]} has no earlier round to compare with`
      : `${picked.length} rounds, oldest first`
  return (
    <div
      inert={!open}
      data-open={open}
      className={cn(
        "fixed inset-x-3 bottom-4 z-30 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-ink py-2 pr-2 pl-4 text-bg shadow-panel transition-[transform,opacity] duration-[var(--dur-3)] ease-[var(--ease-out)]",
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[140%] opacity-0",
      )}>
      <p role="status" className="min-w-0 flex-1 truncate t-body">
        {open ? words : ""}
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Clear the picked rounds"
        onClick={onClear}
        className="text-bg/70 hover:bg-bg/10 hover:text-bg active:bg-bg/15">
        <IconX aria-hidden size={18} />
      </Button>
      <OriginLink
        to="/compare"
        search={{ rounds: picked.join(",") }}
        aria-disabled={compared.length < 2}
        className={cn(
          buttonClass("quiet", "md"),
          "border-transparent bg-bg text-ink hover:bg-bg/90",
          compared.length < 2 && "pointer-events-none",
        )}>
        <IconArrowsLeftRight aria-hidden size={18} />
        Compare
      </OriginLink>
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
        lead="Each round holds both builds of the same brief. Pick one round to see what changed since the round before it, or several to compare them."
      />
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
      <CompareBar picked={kept} onClear={() => setPicked([])} />
    </Page>
  )
}
