import { useState } from "react"
import type { MouseEvent } from "react"

import { pointAnchor } from "./popover.tsx"
import type { Anchor } from "./popover.tsx"

/** What {@link useContextOpen} hands out: the props of the pop-up and the props of its targets. */
export interface ContextOpen {
  /**
   * Spread on the `Popover` or `Menu`: its open state and, after a right-click, the point to open
   * at.
   */
  readonly popup: {
    readonly open: boolean
    readonly onOpenChange: (open: boolean) => void
    readonly anchor?: Anchor
  }
  /** Spread on the trigger and on any element that shows the item's information. */
  readonly target: { readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void }
}

/**
 * Where a context menu opens: at the pointer, or nowhere in particular (`undefined`, so the pop-up
 * anchors to its trigger) when the event came from the keyboard, which carries no pointer
 * position.
 *
 * @example
 *   contextAnchor({ button: 2, clientX: 140, clientY: 36 }) // an anchor at 140, 36
 *   contextAnchor({ button: 0, clientX: 0, clientY: 0 }) // undefined: the context-menu key
 */
export const contextAnchor = (event: {
  readonly button: number
  readonly clientX: number
  readonly clientY: number
}): Anchor | undefined =>
  event.button === 0 && event.clientX === 0 && event.clientY === 0
    ? undefined
    : pointAnchor(event.clientX, event.clientY)

/**
 * Lets a right-click open an item's dropdown as a context menu. Spread `target` on the trigger and
 * on the element that shows the item's information, and `popup` on the pop-up they share: the
 * trigger stays the primary way in (press, Enter, Space), and a right-click anywhere on a target
 * opens the same pop-up at the pointer, so it grows out of that point and not out of the trigger.
 * The context-menu key and Shift+F10 open it from the trigger as a press does, since a keyboard has
 * no pointer to open it at.
 *
 * @example
 *   const context = useContextOpen()
 *   <Popover {...context.popup} trigger={<button {...context.target}>Visions</button>}>…</Popover>
 */
export function useContextOpen(): ContextOpen {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<Anchor | undefined>(undefined)
  return {
    popup: {
      open,
      // Any opening that is not a right-click comes from the trigger, so it anchors there again.
      onOpenChange: (next) => {
        if (next) setAnchor(undefined)
        setOpen(next)
      },
      ...(anchor === undefined ? {} : { anchor }),
    },
    target: {
      onContextMenu: (event) => {
        event.preventDefault()
        setAnchor(contextAnchor(event))
        setOpen(true)
      },
    },
  }
}
