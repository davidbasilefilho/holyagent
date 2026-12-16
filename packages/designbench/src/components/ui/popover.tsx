/** @jsxImportSource react */
import { Popover as BasePopover } from "@base-ui/react/popover"
import type { ReactElement, ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * A small floating panel anchored to its trigger; it scales in from the trigger's edge and back
 * out.
 */
export function Popover({
  trigger,
  title,
  children,
  className,
}: {
  readonly trigger: ReactElement
  readonly title: string
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <BasePopover.Root>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner sideOffset={8} collisionPadding={12} className="z-50">
          <BasePopover.Popup
            className={cn(
              "popup w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-surface p-4 shadow-[var(--shadow)]",
              className,
            )}>
            <BasePopover.Title className="mb-1.5 text-sm font-semibold">{title}</BasePopover.Title>
            <div className="text-sm text-ink-2">{children}</div>
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}
