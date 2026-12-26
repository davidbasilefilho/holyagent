"use client"

import { Dialog } from "@base-ui/react/dialog"
import type { ReactNode } from "react"

import type { CategoryId, Task } from "./data"
import { type FormClass, TaskForm } from "./task-form"
import type { Tide } from "./use-tide"

/** Which task the dialog is open for: none adds a new one. */
export interface Editing {
  readonly open: boolean
  readonly task?: Task | undefined
}

/** The task form in a dialog. */
export function TaskDialog({
  editing,
  onClose,
  tide,
  classes,
  mark,
}: {
  readonly editing: Editing
  readonly onClose: () => void
  readonly tide: Tide
  readonly classes: Readonly<
    Partial<Record<FormClass | "backdrop" | "dialog" | "dialogTitle", string>>
  >
  readonly mark: (category: CategoryId) => ReactNode
}) {
  const { task } = editing
  return (
    <Dialog.Root open={editing.open} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={classes.backdrop} />
        <Dialog.Popup
          className={classes.dialog}
          initialFocus={() => document.querySelector<HTMLElement>("[data-first-field]")}
        >
          <Dialog.Title className={classes.dialogTitle}>
            {task === undefined ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm
            task={task}
            tasks={tide.state.tasks}
            classes={classes}
            mark={mark}
            verb={task === undefined ? "Add task" : "Save"}
            onCancel={onClose}
            onSave={(draft) => {
              if (task === undefined) tide.add(draft)
              else tide.edit(task.id, draft)
              onClose()
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
