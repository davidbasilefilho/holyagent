/** @jsxImportSource react */
import { Popover as BasePopover } from "@base-ui/react/popover"
import type { ReactElement, ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/** A point on the page a floating element is positioned against, such as a selection or a pick. */
export interface Anchor {
  readonly getBoundingClientRect: () => DOMRect
}

/** An anchor at one point of the viewport. */
export const pointAnchor = (x: number, y: number): Anchor => boxAnchor(x, y, 0)

/** An anchor on a square of the viewport, which the floating element opens beside and never covers. */
export const boxAnchor = (x: number, y: number, size: number): Anchor => ({
  getBoundingClientRect: () => new DOMRect(x, y, size, size),
})

/**
 * A floating panel. It grows out of its trigger (or its anchor) and returns to it; give it a
 * `trigger` to open on press, or `open` and an `anchor` to open it from code at a point.
 */
export function Popover({
  trigger,
  anchor,
  open,
  onOpenChange,
  title,
  children,
  className,
  side = "bottom",
  align = "center",
  modal = false,
}: {
  readonly trigger?: ReactElement
  readonly anchor?: Anchor
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly title?: string
  readonly children: ReactNode
  readonly className?: string
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly align?: "start" | "center" | "end"
  readonly modal?: boolean
}) {
  return (
    <BasePopover.Root
      modal={modal}
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : { onOpenChange: (next: boolean) => onOpenChange(next) })}>
      <BasePopover.Trigger
        render={trigger ?? <span aria-hidden className="sr-only" />}
        nativeButton={trigger !== undefined}
      />
      <BasePopover.Portal>
        <BasePopover.Positioner
          sideOffset={8}
          collisionPadding={12}
          side={side}
          align={align}
          {...(anchor === undefined ? {} : { anchor })}
          className="z-[70]">
          <BasePopover.Popup
            className={cn(
              "popup w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-surface p-4 shadow-panel outline-none",
              className,
            )}>
            <BasePopover.Title
              className={cn("mb-2 t-body font-semibold", title === undefined && "sr-only")}>
              {title ?? "Details"}
            </BasePopover.Title>
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}

/** A popover's close control, for a panel that closes itself from inside. */
export const PopoverClose = BasePopover.Close
