/** @jsxImportSource react */
import { Toggle } from "@base-ui/react/toggle"
import { IconAlertTriangle, IconCheck } from "@tabler/icons-react"

import { cn } from "../lib/cn.ts"
import { chronological } from "../lib/rounds.ts"
import type { RoundRow } from "../shared/data.ts"

/**
 * The rounds as a row of chips to pick for a comparison, oldest first. A picked chip fills with the
 * accent and shows a check; an invalid round carries a warning mark.
 */
export function RoundPicker({
  rounds,
  picked,
  onChange,
}: {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly picked: ReadonlyArray<string>
  readonly onChange: (picked: ReadonlyArray<string>) => void
}) {
  return (
    <div role="group" aria-label="Rounds to compare" className="flex flex-wrap gap-2">
      {chronological(rounds).map((round) => {
        const on = picked.includes(round.id)
        return (
          <Toggle
            key={round.id}
            pressed={on}
            onPressedChange={(next) =>
              onChange(next ? [...picked, round.id] : picked.filter((id) => id !== round.id))
            }
            className={cn(
              "press group inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface pr-3.5 pl-2.5 text-[0.875rem] font-semibold text-ink-2 shadow-quiet hover:border-line-strong hover:text-ink active:bg-surface-2",
              "data-[pressed]:border-accent data-[pressed]:bg-accent/10 data-[pressed]:text-ink",
            )}>
            <span className="relative flex size-4 items-center justify-center rounded-full border border-line-strong transition-colors duration-[var(--dur-1)] group-data-[pressed]:border-accent group-data-[pressed]:bg-accent">
              <IconCheck
                aria-hidden
                size={12}
                stroke={3}
                className="scale-50 text-accent-ink opacity-0 transition-[opacity,transform] duration-[var(--dur-1)] group-data-[pressed]:scale-100 group-data-[pressed]:opacity-100"
              />
            </span>
            {round.id}
            <IconAlertTriangle
              aria-label="invalid"
              size={15}
              className={cn("text-fail", round.invalid === null && "hidden")}
            />
          </Toggle>
        )
      })}
    </div>
  )
}
