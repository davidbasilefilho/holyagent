/** @jsxImportSource react */
import { Switch as BaseSwitch } from "@base-ui/react/switch"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/** An on-off setting with its label; the thumb slides across and the track fills with the accent. */
export function Switch({
  checked,
  onCheckedChange,
  children,
  className,
}: {
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <label
      className={cn(
        "press inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[0.8125rem] font-semibold text-ink-2 select-none hover:bg-ink/6 hover:text-ink",
        className,
      )}>
      <BaseSwitch.Root
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next)}
        className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-ink/15 p-0.5 transition-colors duration-[var(--dur-2)] data-[checked]:bg-accent">
        <BaseSwitch.Thumb className="size-4 rounded-full bg-surface shadow-quiet transition-transform duration-[var(--dur-2)] ease-[var(--ease-out)] data-[checked]:translate-x-4" />
      </BaseSwitch.Root>
      {children}
    </label>
  )
}
