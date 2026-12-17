/** @jsxImportSource react */
import { Tabs as BaseTabs } from "@base-ui/react/tabs"
import { Activity } from "react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import { useIndicator } from "./indicator.ts"

/** One tab and the panel it shows. */
export interface TabItem {
  readonly value: string
  readonly label: string
  readonly icon?: ReactNode
  readonly panel: ReactNode
}

/**
 * Tabs whose underline slides to the chosen tab. Every panel stays mounted: a hidden one is kept in
 * an `<Activity>` boundary, so its state and scroll survive and switching back is instant.
 */
export function Tabs({
  items,
  value,
  onValueChange,
  label,
  className,
}: {
  readonly items: ReadonlyArray<TabItem>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly label: string
  readonly className?: string
}) {
  const { ref: indicatorRef, style: indicatorStyle } = useIndicator(value, "[data-active]")
  return (
    <BaseTabs.Root
      value={value}
      onValueChange={(next) => onValueChange(String(next))}
      className={className}>
      <BaseTabs.List
        ref={indicatorRef}
        aria-label={label}
        className="relative flex gap-1 overflow-x-auto border-b border-line">
        {items.map((item) => (
          <BaseTabs.Tab
            key={item.value}
            value={item.value}
            className={cn(
              "press inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-md px-3 text-[0.875rem] font-semibold text-ink-2 hover:bg-ink/4 hover:text-ink active:bg-ink/8 data-[active]:text-ink",
            )}>
            {item.icon}
            {item.label}
          </BaseTabs.Tab>
        ))}
        <span
          aria-hidden
          style={indicatorStyle}
          className="pointer-events-none absolute bottom-0 left-0 h-0.5 origin-left bg-ink transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]"
        />
      </BaseTabs.List>
      {items.map((item) => (
        <BaseTabs.Panel
          key={item.value}
          value={item.value}
          keepMounted
          className="pt-8 outline-none">
          <Activity mode={item.value === value ? "visible" : "hidden"}>{item.panel}</Activity>
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  )
}
