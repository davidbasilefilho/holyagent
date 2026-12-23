"use client"

import { IconX } from "@tabler/icons-react"
import { useState } from "react"

import { focusTask } from "./use-task-drag"
import type { Notice, Tide } from "./use-tide"

interface NoticesProps {
  readonly tide: Tide
  readonly styles: Readonly<Record<string, string>>
}

/** The line that says what just changed, with a way to undo it. It is read aloud as it changes. */
export const Notices = ({ tide, styles }: NoticesProps) => {
  const { notice } = tide
  const visible = notice !== null && !notice.quiet
  // The last notice stays in place while it fades out.
  const [shown, setShown] = useState<Notice | null>(null)
  if (visible && notice !== shown) setShown(notice)
  const undo = shown?.undo

  return (
    <>
      <output className="visually-hidden" aria-live="polite">
        {notice?.text}
      </output>
      <div
        className={styles["ntc"]}
        data-open={visible || undefined}
        data-tone={shown?.tone}
        inert={!visible}
      >
        <span className={styles["ntcText"]}>{shown?.text}</span>
        {undo === undefined ? null : (
          <button
            type="button"
            className={styles["ntcAction"]}
            onClick={() => {
              tide.undo()
              focusTask(undo.task.id)
            }}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          className={styles["ntcClose"]}
          aria-label="Dismiss the message"
          onClick={tide.dismiss}
        >
          <IconX size={16} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}
