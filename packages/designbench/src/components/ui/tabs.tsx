/** @jsxImportSource react */
import { Tabs as BaseTabs } from "@base-ui/react/tabs"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/** One tab and the panel it shows. */
export interface TabItem {
  readonly value: string
  readonly label: string
  readonly icon?: ReactNode
  readonly panel: ReactNode
}

/** Tabs whose underline slides to the chosen tab and whose panels fade up as they appear. */
export function Tabs({
  items,
  value,
  onValueChange,
  label,
}: {
  readonly items: ReadonlyArray<TabItem>
  readonly value: string
  readonly onValueChange: (value: string) => void
  readonly label: string
}) {
  return (
    <BaseTabs.Root value={value} onValueChange={(next) => onValueChange(String(next))}>
      <BaseTabs.List
        aria-label={label}
        className="relative -mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
        {items.map((item) => (
          <BaseTabs.Tab
            key={item.value}
            value={item.value}
            className={cn(
              "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-lg px-3 text-sm font-medium text-ink-2 transition-colors hover:text-ink data-[active]:text-ink",
            )}>
            {item.icon}
            {item.label}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator className="tab-indicator" />
      </BaseTabs.List>
      {items.map((item) => (
        <BaseTabs.Panel
          key={item.value}
          value={item.value}
          className="panel-in pt-6 outline-offset-4">
          {item.panel}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  )
}
