"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconAlertTriangle, IconX } from "@tabler/icons-react"
import { useId, useRef, useState, type FormEvent } from "react"

import {
  CATEGORIES,
  DURATION_CHOICES,
  formatDuration,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { Mark } from "./controls"
import { vars } from "./model"

import styles from "./dialogs.module.css"
import shared from "./shared.module.css"

/** Where a dialog grows from, as an offset from the center of the window in pixels. */
export interface Anchor {
  readonly x: number
  readonly y: number
}

export interface EditorState {
  readonly open: boolean
  /** Counts the openings, so each one starts with fresh fields. */
  readonly seq: number
  /** The task being edited, or `null` when adding. */
  readonly task: Task | null
  readonly anchor: Anchor
}

export interface RemovalState {
  readonly open: boolean
  readonly task: Task | null
  readonly anchor: Anchor
}

function anchorStyle(anchor: Anchor) {
  return vars({ "--ox": `${anchor.x}px`, "--oy": `${anchor.y}px` })
}

interface TaskDialogProps {
  readonly state: EditorState | null
  readonly onClose: () => void
  readonly onSubmit: (input: TaskInput, task: Task | null) => void
  readonly finalFocus: () => HTMLElement | null
}

/** The add and edit dialog: title, length, category and notes. */
export function TaskDialog({ state, onClose, onSubmit, finalFocus }: TaskDialogProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root
      open={state?.open ?? false}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Viewport className={`${shared.tokens} ${styles.viewport}`}>
          <Dialog.Popup
            className={styles.popup}
            style={anchorStyle(state?.anchor ?? { x: 0, y: 0 })}
            initialFocus={titleRef}
            finalFocus={finalFocus}
          >
            {state ? (
              <TaskForm
                key={state.seq}
                task={state.task}
                titleRef={titleRef}
                onClose={onClose}
                onSubmit={onSubmit}
              />
            ) : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  titleRef,
  onClose,
  onSubmit,
}: {
  readonly task: Task | null
  readonly titleRef: React.RefObject<HTMLInputElement | null>
  readonly onClose: () => void
  readonly onSubmit: (input: TaskInput, task: Task | null) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const lengthLabel = useId()
  const categoryLabel = useId()
  const editing = task !== null

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => {
      const value = data.get(name)
      return typeof value === "string" ? value : ""
    }
    const title = text("title").trim()
    if (title === "") {
      setError("Give the task a title.")
      titleRef.current?.focus()
      return
    }
    const minutes = Number(text("minutes"))
    const category = CATEGORIES.find((item) => item.id === text("category"))?.id ?? "deep"
    onSubmit(
      {
        title,
        minutes: DURATION_CHOICES.includes(minutes) ? minutes : 30,
        category,
        notes: text("notes"),
      },
      task,
    )
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.top}>
        <Dialog.Title className={styles.title}>{editing ? "Edit task" : "Add task"}</Dialog.Title>
        <Dialog.Close className={shared.iconBtn} aria-label="Close dialog">
          <IconX size={18} stroke={1.75} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Description className={styles.description}>
        {editing
          ? "Change what it is, how long it takes or what kind of work it is."
          : "New tasks wait in the inbox until you give them a place on the timeline."}
      </Dialog.Description>

      <Field.Root className={styles.field} invalid={error !== null}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          name="title"
          className={styles.input}
          defaultValue={task?.title ?? ""}
          maxLength={80}
          autoComplete="off"
          placeholder="Write the release notes"
          onChange={() => setError(null)}
        />
        <Field.Error className={styles.error} match={error !== null}>
          <IconAlertTriangle size={16} stroke={2} aria-hidden="true" />
          {error}
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span id={lengthLabel} className={styles.label}>
          Length
        </span>
        <RadioGroup
          name="minutes"
          defaultValue={String(task?.minutes ?? 30)}
          aria-labelledby={lengthLabel}
          className={styles.options}
        >
          {DURATION_CHOICES.map((minutes) => (
            <Radio.Root key={minutes} value={String(minutes)} className={styles.chip}>
              {formatDuration(minutes)}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.field}>
        <span id={categoryLabel} className={styles.label}>
          Category
        </span>
        <RadioGroup
          name="category"
          defaultValue={task?.category ?? "deep"}
          aria-labelledby={categoryLabel}
          className={styles.options}
        >
          {CATEGORIES.map((category) => (
            <Radio.Root key={category.id} value={category.id} className={styles.chip}>
              <Mark category={category.id} />
              {category.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          name="notes"
          className={`${styles.input} ${styles.notes}`}
          defaultValue={task?.notes ?? ""}
          maxLength={200}
          render={<textarea rows={2} />}
        />
      </Field.Root>

      <div className={styles.actions}>
        <button type="button" className={shared.btn} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={`${shared.btn} ${shared.btnInk}`}>
          {editing ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}

interface RemoveDialogProps {
  readonly state: RemovalState | null
  readonly onClose: () => void
  readonly onConfirm: (task: Task) => void
  readonly finalFocus: () => HTMLElement | null
}

/** Confirms removing a task. */
export function RemoveDialog({ state, onClose, onConfirm, finalFocus }: RemoveDialogProps) {
  const task = state?.task ?? null
  return (
    <AlertDialog.Root
      open={state?.open ?? false}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Viewport className={`${shared.tokens} ${styles.viewport}`}>
          <AlertDialog.Popup
            className={`${styles.popup} ${styles.confirm}`}
            style={anchorStyle(state?.anchor ?? { x: 0, y: 0 })}
            finalFocus={finalFocus}
          >
            <AlertDialog.Title className={styles.title}>Remove this task?</AlertDialog.Title>
            <AlertDialog.Description className={styles.description}>
              {task ? `“${task.title}” will be removed from today's plan.` : ""}
            </AlertDialog.Description>
            <div className={styles.actions}>
              <AlertDialog.Close className={shared.btn}>Keep task</AlertDialog.Close>
              <button
                type="button"
                className={`${shared.btn} ${shared.btnInk}`}
                onClick={() => {
                  if (task) onConfirm(task)
                }}
              >
                Remove task
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
