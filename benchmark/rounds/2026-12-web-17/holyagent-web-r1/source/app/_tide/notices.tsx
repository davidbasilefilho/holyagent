"use client"

import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import { useSyncExternalStore } from "react"

import css from "./shared.module.css"

const manager = Toast.createToastManager()

let spoken = ""
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Tells a screen reader what changed, for changes the eye sees on the page itself. */
export const announce = (text: string) => {
  // A repeated sentence is read again only when the text differs.
  spoken = text === spoken ? `${text}\u00a0` : text
  for (const listener of listeners) listener()
}

/** Shows a short message, with a way back when the change has one. */
export const notify = (title: string, undo?: () => void) => {
  const id = manager.add({
    title,
    timeout: undo === undefined ? 4000 : 8000,
    ...(undo === undefined
      ? {}
      : {
          actionProps: {
            children: "Undo",
            onClick: () => {
              undo()
              manager.close(id)
            },
          },
        }),
  })
}

function List({ className }: { readonly className: string | undefined }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={`${css.toast} ${className}`}>
      <Toast.Content className={css.toastContent}>
        <Toast.Title render={<p />} className={css.toastTitle} />
        <Toast.Action className={css.toastAction} />
        <Toast.Close className={css.toastClose} aria-label="Dismiss">
          <IconX aria-hidden size={18} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** The page's messages: the visible ones and the live region. `theme` carries a vision's look. */
export function Notices({
  theme,
  viewport,
  toast,
}: {
  readonly theme: string | undefined
  readonly viewport: string | undefined
  readonly toast: string | undefined
}) {
  const text = useSyncExternalStore(
    subscribe,
    () => spoken,
    () => "",
  )
  return (
    <>
      <output className={css.hidden}>{text}</output>
      <Toast.Provider toastManager={manager} limit={2}>
        <Toast.Portal>
          <Toast.Viewport className={`${css.toasts} ${theme} ${viewport}`}>
            <List className={toast} />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </>
  )
}
