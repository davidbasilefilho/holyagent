/** @jsxImportSource react */
import { IconChevronDown } from "@tabler/icons-react"
import { useState, ViewTransition, startTransition } from "react"

import { cn } from "../../lib/cn.ts"
import { CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import { HUMAN_GROUP_IDS } from "../../shared/groups.ts"
import { ConditionMark } from "../outcome.tsx"
import { useContextOpen } from "../ui/context.ts"
import { Popover, PopoverClose } from "../ui/popover.tsx"
import { Segmented } from "../ui/segmented.tsx"
import { FILTER_LABELS, STATUS_FILTERS, STATUS_LOOK, matches } from "./model.ts"
import type { StatusFilter, VisionEntry } from "./model.ts"

/** A vision's status as a label: its icon and words, never a control. */
export function StatusLabel({
  entry,
  className,
}: {
  readonly entry: VisionEntry | undefined
  readonly className?: string
}) {
  const status = entry?.status ?? "todo"
  const look = STATUS_LOOK[status]
  const Icon = look.icon
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 t-label font-normal",
        entry === undefined && "hidden",
        className,
      )}>
      <Icon aria-hidden size={16} className={look.tone} />
      {look.label}
      <span className={cn("t-num text-ink-3", status !== "in-progress" && "hidden")}>
        {entry?.progress.scored.size ?? 0}/{HUMAN_GROUP_IDS.length}
      </span>
    </span>
  )
}

/**
 * The visions of the round, opened from the toolbar: filter by status to find what is still to
 * evaluate, then pick one. The current vision is marked; statuses update live for every viewer. The
 * trigger names only the build and vision, so it keeps one width while scores come in.
 */
export function VisionPicker({
  entries,
  condition,
  vision,
  onGo,
}: {
  readonly entries: ReadonlyArray<VisionEntry>
  readonly condition: Condition
  readonly vision: number
  readonly onGo: (condition: Condition, vision: number) => void
}) {
  const [filter, setFilter] = useState<StatusFilter>("open")
  const shown = entries.filter((entry) => matches(filter, entry.status))
  // A right-click on the trigger opens the same list at the pointer.
  const context = useContextOpen()

  return (
    <Popover
      {...context.popup}
      side="bottom"
      align="start"
      title="Visions"
      className="w-[min(25rem,calc(100vw-1.5rem))] p-3"
      trigger={
        <button
          type="button"
          {...context.target}
          className="press inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-[0.875rem] font-semibold whitespace-nowrap text-ink hover:bg-ink/6 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-ink/10 data-[popup-open]:bg-ink/8">
          <ConditionMark condition={condition} className="max-sm:hidden" />
          <span>
            <span className="max-sm:sr-only">{CONDITION_LABELS[condition]}, </span>vision {vision}
          </span>
          <IconChevronDown aria-hidden size={16} className="text-ink-2" />
        </button>
      }>
      <div className="flex flex-col gap-3">
        <Segmented
          label="Show"
          value={filter}
          onValueChange={(next) =>
            startTransition(() =>
              setFilter(STATUS_FILTERS.find((value) => value === next) ?? "open"),
            )
          }
          choices={STATUS_FILTERS.map((value) => ({
            value,
            label: FILTER_LABELS[value],
            count: entries.filter((entry) => matches(value, entry.status)).length,
          }))}
          stretch
        />
        {/* The list keeps one height whatever the filter shows, so the popover never resizes. */}
        <div className="relative -mx-1 h-[min(13rem,55dvh)] overflow-y-auto">
          <p
            className={cn(
              "absolute inset-0 flex items-center justify-center t-body text-ink-2",
              shown.length > 0 && "hidden",
            )}>
            No vision to show here.
          </p>
          <ul className="flex flex-col">
            {shown.map((entry) => {
              const here = entry.condition === condition && entry.vision === vision
              return (
                <ViewTransition
                  key={`${entry.condition}-${entry.vision}`}
                  enter="vt-item"
                  exit="vt-item"
                  default="none">
                  <li>
                    <PopoverClose
                      render={
                        <button
                          type="button"
                          aria-current={here ? "true" : undefined}
                          onClick={() => onGo(entry.condition, entry.vision)}
                          className={cn(
                            "press flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-ink/5 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-ink/8",
                            here && "bg-accent/10 hover:bg-accent/12",
                          )}
                        />
                      }>
                      <ConditionMark condition={entry.condition} />
                      <span className="min-w-0 flex-1 t-body font-semibold">
                        {CONDITION_LABELS[entry.condition]}, vision {entry.vision}
                      </span>
                      <StatusLabel entry={entry} />
                    </PopoverClose>
                  </li>
                </ViewTransition>
              )
            })}
          </ul>
        </div>
      </div>
    </Popover>
  )
}
