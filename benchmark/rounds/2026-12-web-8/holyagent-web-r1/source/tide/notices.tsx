"use client"

import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import { useEffect } from "react"

import type { Planner } from "./planner"

interface Styles {
  readonly [part: string]: string
}

/**
 * What the planner has to say: a notice on screen for what a person must know or can undo, and a
 * quiet line for screen readers about what everyone else sees happen.
 */
export function Notices({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) {
  return (
    <Toast.Provider timeout={7000} limit={1}>
      <Announcer planner={planner} />
      <output className="unseen">{planner.said}</output>
      <Toast.Portal>
        <Toast.Viewport className={styles["notices"]}>
          <NoticeList styles={styles} />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function Announcer({ planner }: { readonly planner: Planner }) {
  const { notice, undo } = planner
  const { add, close } = Toast.useToastManager()
  const key = notice?.key
  useEffect(() => {
    const id = "notice"
    if (notice === null) {
      close(id)
      return
    }
    add({
      id,
      title: notice.text,
      ...(notice.undo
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
    // The key names the notice; the rest of the planner changes every second.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key])
  return null
}

function NoticeList({ styles }: { readonly styles: Styles }) {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles["notice"]}>
      <Toast.Content className={styles["noticeContent"]}>
        <Toast.Title className={styles["noticeText"]} render={<p />} />
        {toast.actionProps === undefined ? null : (
          <Toast.Action className={styles["noticeAction"]} />
        )}
        <Toast.Close className={styles["noticeClose"]} aria-label="Dismiss">
          <IconX size={16} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}
