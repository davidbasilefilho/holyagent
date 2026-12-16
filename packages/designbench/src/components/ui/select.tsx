/** @jsxImportSource react */
import { Select as BaseSelect } from "@base-ui/react/select"
import { IconCheck, IconSelector } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"

/** One choice of a {@link Select}. */
export interface Choice {
  readonly value: string
  readonly label: string
}

/** A labelled select whose list opens from the trigger and scales back into it. */
export function Select({
  label,
  value,
  onValueChange,
  choices,
  className,
}: {
  readonly label: string
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly choices: ReadonlyArray<Choice>
  readonly className?: string
}) {
  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") onValueChange(next)
      }}
      items={choices.map((choice) => ({ value: choice.value, label: choice.label }))}>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
        <BaseSelect.Label className="text-xs font-medium tracking-wide text-ink-2 uppercase">
          {label}
        </BaseSelect.Label>
        <BaseSelect.Trigger className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-left text-sm hover:bg-surface-2">
          <BaseSelect.Value className="min-w-0 truncate" />
          <BaseSelect.Icon>
            <IconSelector aria-hidden size={18} />
          </BaseSelect.Icon>
        </BaseSelect.Trigger>
      </div>
      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
          <BaseSelect.Popup className="popup max-h-[min(20rem,60dvh)] min-w-[var(--anchor-width)] overflow-auto rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow)]">
            <BaseSelect.List>
              {choices.map((choice) => (
                <BaseSelect.Item
                  key={choice.value}
                  value={choice.value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm data-[highlighted]:bg-surface-2">
                  <BaseSelect.ItemText>{choice.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator>
                    <IconCheck aria-hidden size={16} />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}
