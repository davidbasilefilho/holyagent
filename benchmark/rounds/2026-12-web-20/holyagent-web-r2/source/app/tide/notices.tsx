"use client"

import { Toast } from "@base-ui/react/toast"
import { IconX } from "@tabler/icons-react"
import { useEffect } from "react"

import { Announcer, usePortalRoot } from "./stage"
import type { Notice, Tide } from "./use-tide"

import styles from "./overlay.module.css"

/** Whether a notice needs to be seen: the page itself already shows what the quiet ones say. */
const isLoud = (notice: Notice | null) =>
  notice !== null && (notice.tone !== "plain" || notice.undo !== null)

const NoticeStack = ({ tide }: { readonly tide: Tide }) => {
  const root = usePortalRoot()
  const { toasts, add, close } = Toast.useToastManager()
  const { notice } = tide

  useEffect(() => {
    if (notice !== null && isLoud(notice))
      add({
        id: "notice",
        title: notice.text,
        timeout: notice.undo === null ? 6000 : 10_000,
        priority: notice.tone === "problem" ? "high" : "low",
        data: { undo: notice.undo !== null },
      })
    else close("notice")
  }, [notice, add, close])

  return (
    <Toast.Portal container={root}>
      <Toast.Viewport className={styles["notices"]}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={styles["notice"]}>
            <Toast.Title className={styles["noticeText"]} render={<p />} />
            {notice?.undo ? (
              <button
                type="button"
                className={styles["noticeButton"]}
                data-undo=""
                onClick={tide.undo}
              >
                Undo
              </button>
            ) : null}
            <Toast.Close className={styles["noticeButton"]} aria-label="Dismiss">
              <IconX size={16} aria-hidden="true" />
            </Toast.Close>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/** Shows what needs to be seen in a corner of the page, and tells a screen reader the rest. */
export const Notices = ({ tide }: { readonly tide: Tide }) => (
  <Toast.Provider limit={1}>
    <NoticeStack tide={tide} />
    <Announcer text={isLoud(tide.notice) ? "" : (tide.notice?.text ?? "")} />
  </Toast.Provider>
)
