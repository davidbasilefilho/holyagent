/** @jsxImportSource react */
import { IconDownload, IconLayoutGrid } from "@tabler/icons-react"
import { useState } from "react"

import { useHuman, useSession } from "../../db/hooks.ts"
import { cn } from "../../lib/cn.ts"
import { criterionLabel } from "../../lib/rubric.ts"
import { CONDITION_LABELS, VISIONS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import { scoreToStars } from "../../shared/evaluation.ts"
import { CRITERION_IDS } from "../../shared/rubric.ts"
import { Button } from "../ui/button.tsx"
import { Sheet } from "../ui/modal.tsx"

/**
 * A sheet that shows which criteria of which visions are scored, to jump to one, and the link to
 * the evaluation file.
 */
export function ProgressSheet({
  round,
  condition,
  onGo,
}: {
  readonly round: string
  readonly condition: Condition
  readonly onGo: (vision: number, criterion: string) => void
}) {
  const [open, setOpen] = useState(false)
  const { scores } = useHuman()
  const session = useSession()
  const mine = scores.filter((row) => row.round === round && row.condition === condition)
  const total = VISIONS.length * CRITERION_IDS.length
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Progress"
      description={`${mine.length} of ${total} criteria scored for ${CONDITION_LABELS[condition]}.`}
      trigger={
        <Button variant="outline" className="self-start">
          <IconLayoutGrid aria-hidden size={18} />
          Progress, {mine.length} of {total}
        </Button>
      }>
      <div className="flex flex-col gap-6 p-5">
        {VISIONS.map((vision) => (
          <section key={vision} aria-label={`Vision ${vision}`} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Vision {vision}</h3>
            <ul className="grid grid-cols-5 gap-2">
              {CRITERION_IDS.map((id, position) => {
                const row = mine.find((score) => score.vision === vision && score.criterion === id)
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-label={`Vision ${vision}, ${criterionLabel(id)}, ${row === undefined ? "not scored" : `${scoreToStars(row.score)} stars`}`}
                      onClick={() => {
                        onGo(vision, id)
                        setOpen(false)
                      }}
                      className={cn(
                        "inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-lg border text-sm font-medium tabular-nums hover:bg-surface-2",
                        row === undefined
                          ? "border-line text-ink-2"
                          : "border-accent bg-accent text-accent-ink",
                      )}>
                      {position + 1}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <a
          href={`/api/export/${encodeURIComponent(round)}`}
          download
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium underline underline-offset-4">
          <IconDownload aria-hidden size={18} />
          Download the evaluation file of{" "}
          {session.allowedLogin === "" ? "the maintainer" : session.allowedLogin}
        </a>
      </div>
    </Sheet>
  )
}
