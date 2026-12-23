"use client"

import { Toast } from "@base-ui/react/toast"
import type { ReactNode } from "react"

import styles from "./tide.module.css"

/** Shows a short message, read out politely, with an optional way to undo what happened. */
export const useNotify = () => {
  const { add, close } = Toast.useToastManager()
  return (title: string, undo?: () => void) => {
    // One message at a time: an older one never comes back once the newest has gone.
    close()
    const id: string = add({
      title,
      timeout: undo ? 8000 : 3200,
      ...(undo
        ? {
            actionProps: {
              children: "Undo",
              onClick: () => {
                undo()
                close(id)
              },
            },
          }
        : {}),
    })
  }
}

const NoticeList = () => {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles.notice} data-part="notice">
      <Toast.Content className={styles.noticeContent}>
        <Toast.Title render={<p />} />
        <Toast.Action data-part="undo" />
      </Toast.Content>
    </Toast.Root>
  ))
}

/** Holds the messages of a vision; `className` carries the vision's own look. */
export function Notices({
  className,
  children,
}: {
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  return (
    <Toast.Provider limit={1}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className={`${styles.notices} ${className}`}>
          <NoticeList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}
