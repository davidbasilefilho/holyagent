"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { IconTrash, IconX } from "@tabler/icons-react"
import type { RefObject } from "react"

import type { Task } from "../../tide/data"

import controls from "./controls.module.css"
import styles from "./dialogs.module.css"

interface RemoveDialogProps {
  readonly open: boolean
  readonly task: Task | null
  /** The timer runs on this task, so removing it stops the timer too. */
  readonly timerRuns: boolean
  readonly container: RefObject<HTMLElement | null>
  /** Where focus goes once the task is gone and its button with it. */
  readonly finalFocus: RefObject<HTMLElement | null>
  readonly onOpenChange: (open: boolean) => void
  readonly onConfirm: (id: string) => void
}

/** Asks before a task is removed for good. */
export function RemoveDialog({
  open,
  task,
  timerRuns,
  container,
  finalFocus,
  onOpenChange,
  onConfirm,
}: RemoveDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Viewport className={styles.viewport}>
          <AlertDialog.Popup className={styles.popup} finalFocus={finalFocus}>
            <AlertDialog.Title className={styles.title}>
              Remove “{task?.title ?? "this task"}”?
            </AlertDialog.Title>
            <AlertDialog.Description className={styles.description}>
              It leaves the timeline and the shelf for good.
              {timerRuns ? " Its focus timer stops too." : ""}
            </AlertDialog.Description>
            <div className={styles.footer}>
              <AlertDialog.Close className={controls.button}>
                <IconX size={18} stroke={2} aria-hidden="true" />
                Keep task
              </AlertDialog.Close>
              <button
                type="button"
                className={`${controls.button} ${styles.danger}`}
                onClick={() => task && onConfirm(task.id)}
              >
                <IconTrash size={18} stroke={2} aria-hidden="true" />
                Remove task
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
