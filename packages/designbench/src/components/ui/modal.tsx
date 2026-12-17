/** @jsxImportSource react */
import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"
import type { ReactElement, ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import { Button } from "./button.tsx"
import { useOrigin } from "./origin.ts"

/** The props both {@link Modal} and {@link Sheet} take. */
interface LayerProps {
  /** The control that opens it; the layer grows out of this control and returns to it. */
  readonly trigger: ReactElement
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly title: string
  readonly children: ReactNode
  readonly className?: string
}

const controlled = (
  open: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
) => ({
  ...(open === undefined ? {} : { open }),
  ...(onOpenChange === undefined ? {} : { onOpenChange: (next: boolean) => onOpenChange(next) }),
})

function LayerHeader({ title }: { readonly title: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3 pr-3 pl-5">
      <Dialog.Title className="t-section">{title}</Dialog.Title>
      <Dialog.Close render={<Button variant="ghost" size="icon" aria-label={`Close ${title}`} />}>
        <IconX aria-hidden size={20} />
      </Dialog.Close>
    </div>
  )
}

/** A centered dialog that opens from its trigger and closes back into it. */
export function Modal({ trigger, open, onOpenChange, title, children, className }: LayerProps) {
  const origin = useOrigin()
  return (
    <Dialog.Root {...controlled(open, onOpenChange)}>
      <Dialog.Trigger render={trigger} onClick={origin.capture} />
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop fixed inset-0 z-50" />
        <Dialog.Popup
          style={origin.style}
          className={cn(
            "modal fixed top-1/2 left-1/2 z-50 flex max-h-[min(92dvh,60rem)] w-[min(96vw,80rem)] flex-col overflow-hidden rounded-2xl bg-surface shadow-panel outline-none",
            className,
          )}>
          <LayerHeader title={title} />
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/**
 * A panel attached to an edge, sliding in from it and back out the same way: the bottom edge on a
 * phone, the right edge on wider screens.
 */
export function Sheet({ trigger, open, onOpenChange, title, children, className }: LayerProps) {
  return (
    <Dialog.Root {...controlled(open, onOpenChange)}>
      <Dialog.Trigger render={trigger} />
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop fixed inset-0 z-50" />
        <Dialog.Popup
          className={cn(
            "sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl bg-surface shadow-panel outline-none md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:max-h-none md:w-[24rem] md:rounded-2xl",
            className,
          )}>
          <LayerHeader title={title} />
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** A control inside a {@link Modal} or {@link Sheet} that closes it, such as a row that navigates. */
export const LayerClose = Dialog.Close
