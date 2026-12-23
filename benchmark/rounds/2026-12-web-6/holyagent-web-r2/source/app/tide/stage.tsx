"use client"

import { Toast } from "@base-ui/react/toast"
import type { ReactNode } from "react"

import { type Tide, useLive } from "./store"

import styles from "./stage.module.css"

interface StageProps {
  /** Paints the page behind the vision before it is live. */
  readonly className?: string | undefined
  readonly render: (live: boolean) => ReactNode
}

/**
 * Shows a vision. The static export holds its markup for an example time of day; once React is
 * running the vision starts over with the reader's own date and time and fades in, so nobody sees
 * the example time change.
 */
export function Stage({ className, render }: StageProps) {
  const live = useLive()
  return (
    <div className={className}>
      <div key={live ? "live" : "static"} className={live ? styles["live"] : styles["static"]}>
        {render(live)}
      </div>
    </div>
  )
}

interface MessagesProps {
  readonly tide: Tide
  readonly container: HTMLElement | null
  readonly className?: string | undefined
}

/** What a vision says: short messages on screen, and changes read out by a screen reader. */
export function Messages({ tide, container, className }: MessagesProps) {
  return (
    <>
      <output className={styles["spoken"]}>{tide.announcement}</output>
      <Toast.Provider toastManager={tide.toasts} limit={1} timeout={7000}>
        <Toast.Portal container={container}>
          <Toast.Viewport className={`${styles["viewport"]} ${className ?? ""}`}>
            <ToastList />
          </Toast.Viewport>
        </Toast.Portal>
      </Toast.Provider>
    </>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles["toast"] ?? ""} data-part="toast">
      <Toast.Content className={styles["content"] ?? ""}>
        <Toast.Title render={<p />} className={styles["message"] ?? ""} />
        <Toast.Action className={styles["button"] ?? ""} />
        <Toast.Close className={styles["button"] ?? ""}>Close</Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
