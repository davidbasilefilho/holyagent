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
  readonly trigger?: ReactElement
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  readonly title: string
  readonly description?: string
  readonly children: ReactNode
  readonly className?: string
}

/** A centered dialog that opens from its trigger and closes back into it. */
export function Modal({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: LayerProps) {
  const origin = useOrigin()
  return (
    <Dialog.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : { onOpenChange: (next: boolean) => onOpenChange(next) })}>
      {trigger === undefined ? null : <Dialog.Trigger render={trigger} onClick={origin.capture} />}
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop fixed inset-0 z-40" />
        <Dialog.Popup
          style={origin.style}
          className={cn(
            "modal fixed top-1/2 left-1/2 z-50 flex max-h-[min(92dvh,56rem)] w-[min(94vw,64rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line bg-surface shadow-[var(--shadow)]",
            className,
          )}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
              {description === undefined ? null : (
                <Dialog.Description className="mt-0.5 text-sm text-ink-2">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              render={<Button variant="ghost" size="icon" aria-label={`Close ${title}`} />}>
              <IconX aria-hidden size={20} />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** A panel attached to the bottom edge on a phone and the right edge elsewhere, sliding in from it. */
export function Sheet({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: LayerProps) {
  return (
    <Dialog.Root
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : { onOpenChange: (next: boolean) => onOpenChange(next) })}>
      {trigger === undefined ? null : <Dialog.Trigger render={trigger} />}
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop fixed inset-0 z-40" />
        <Dialog.Popup
          className={cn(
            "sheet fixed right-0 bottom-0 left-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border border-line bg-surface shadow-[var(--shadow)] md:top-0 md:left-auto md:max-h-none md:w-[28rem] md:rounded-none md:rounded-l-2xl",
            className,
          )}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
              {description === undefined ? null : (
                <Dialog.Description className="mt-0.5 text-sm text-ink-2">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              render={<Button variant="ghost" size="icon" aria-label={`Close ${title}`} />}>
              <IconX aria-hidden size={20} />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
