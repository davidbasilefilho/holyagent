"use client"

/** The dialogs for adding and editing a task, and for confirming that one is removed. */

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector, IconX } from "@tabler/icons-react"
import { useRef, useState, type FormEvent } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  TAGS,
  TAG_LABELS,
  type Task,
  type TaskTag,
} from "../../_tide/data"
import { formatClock } from "../../_tide/time"
import styles from "./moonpool.module.css"
import { TagGlyph } from "./ui"

/** What the form hands back when it is submitted. */
export interface TaskValues {
  readonly title: string
  readonly notes: string
  readonly tag: TaskTag
  readonly durationMin: number
  /** Minutes since midnight, or null to keep the task on the shore. */
  readonly start: number | null
}

export type TaskDialogMode = { readonly kind: "add" } | { readonly kind: "edit"; readonly task: Task }

const TAG_ITEMS = TAGS.map((tag) => ({ value: tag, label: TAG_LABELS[tag] }))

function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (match === null) return null
  return Number(match[1]) * 60 + Number(match[2])
}

interface TaskFormProps {
  readonly mode: TaskDialogMode
  readonly onSubmit: (values: TaskValues) => void
  readonly onRemove: (task: Task) => void
}

function TaskForm({ mode, onSubmit, onRemove }: TaskFormProps) {
  const task = mode.kind === "edit" ? mode.task : null
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TaskTag>(task?.tag ?? "deep")
  const [duration, setDuration] = useState<number | null>(task?.durationMin ?? 30)
  const [start, setStart] = useState(task === null || task.start === null ? "" : formatClock(task.start))
  const [titleError, setTitleError] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const startRef = useRef<HTMLInputElement | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    const startMin = start === "" ? null : parseClock(start)
    const nextTitleError = cleanTitle === "" ? "Give the task a name so you can find it on the dial." : null
    const nextStartError =
      start !== "" && (startMin === null || startMin < DAY_START_MIN || startMin > DAY_END_MIN)
        ? `Pick a start between ${formatClock(DAY_START_MIN)} and ${formatClock(DAY_END_MIN)}, or clear it.`
        : null
    setTitleError(nextTitleError)
    setStartError(nextStartError)
    if (nextTitleError !== null) {
      titleRef.current?.focus()
      return
    }
    if (nextStartError !== null) {
      startRef.current?.focus()
      return
    }
    onSubmit({
      title: cleanTitle,
      notes: notes.trim(),
      tag,
      durationMin: Math.max(5, Math.round(duration ?? 30)),
      start: startMin,
    })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={titleError !== null}>
        <Field.Label className={styles.fieldLabel}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          placeholder="What needs doing?"
          autoComplete="off"
          aria-describedby={titleError === null ? undefined : "mp-title-error"}
          onChange={(event) => {
            setTitle(event.currentTarget.value)
            if (titleError !== null) setTitleError(null)
          }}
        />
        {titleError === null ? null : (
          <p id="mp-title-error" className={styles.error} role="alert">
            {titleError}
          </p>
        )}
      </Field.Root>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.fieldLabel}>Notes</Field.Label>
        <Field.Control
          className={styles.input}
          value={notes}
          placeholder="Optional"
          autoComplete="off"
          onChange={(event) => setNotes(event.currentTarget.value)}
        />
      </Field.Root>

      <div className={styles.fieldRow}>
        <Field.Root className={styles.field}>
          <Select.Root
            items={TAG_ITEMS}
            value={tag}
            onValueChange={(value) => {
              if (value !== null) setTag(value as TaskTag)
            }}
          >
            <Select.Label className={styles.fieldLabel}>Kind</Select.Label>
            <Select.Trigger className={styles.select}>
              <Select.Value className={styles.selectValue} />
              <Select.Icon className={styles.selectIcon}>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner sideOffset={6} className={styles.positioner}>
                <Select.Popup className={`${styles.theme} ${styles.selectPopup}`}>
                  <Select.List>
                    {TAG_ITEMS.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                        <Select.ItemIndicator className={styles.selectCheck}>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                        <Select.ItemText className={styles.selectText}>
                          <TagGlyph tag={item.value} size={16} />
                          {item.label}
                        </Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>

        <Field.Root className={styles.field}>
          <NumberField.Root
            className={styles.numberField}
            value={duration}
            onValueChange={(value) => setDuration(value)}
            min={5}
            max={480}
            step={5}
            largeStep={15}
          >
            <Field.Label className={styles.fieldLabel}>Minutes</Field.Label>
            <NumberField.Group className={styles.numberGroup}>
              <NumberField.Decrement className={styles.stepper} aria-label="Shorter by 5 minutes">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles.numberInput} />
              <NumberField.Increment className={styles.stepper} aria-label="Longer by 5 minutes">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>
      </div>

      <Field.Root className={styles.field} invalid={startError !== null}>
        <Field.Label className={styles.fieldLabel}>Start on the dial</Field.Label>
        <div className={styles.timeRow}>
          <Field.Control
            ref={startRef}
            className={`${styles.input} ${styles.timeInput}`}
            type="time"
            step={900}
            min={formatClock(DAY_START_MIN)}
            max={formatClock(DAY_END_MIN)}
            value={start}
            aria-describedby="mp-start-hint"
            onChange={(event) => {
              setStart(event.currentTarget.value)
              if (startError !== null) setStartError(null)
            }}
          />
          {start === "" ? null : (
            <button type="button" className={styles.textButton} onClick={() => setStart("")}>
              <IconX size={15} aria-hidden="true" />
              Clear
            </button>
          )}
        </div>
        <p id="mp-start-hint" className={styles.fieldHint}>
          {start === "" ? "Left empty, the task waits on the shore." : "Snaps to the nearest quarter hour."}
        </p>
        {startError === null ? null : (
          <p className={styles.error} role="alert">
            {startError}
          </p>
        )}
      </Field.Root>

      <div className={styles.dialogActions}>
        {task === null ? null : (
          <button
            type="button"
            className={styles.dangerText}
            onClick={() => onRemove(task)}
          >
            Remove task
          </button>
        )}
        <span className={styles.spacer} />
        <Dialog.Close className={styles.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={styles.primaryButton}>
          {task === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface TaskDialogProps {
  readonly open: boolean
  /** Kept while the dialog closes, so its content does not vanish mid-fade. */
  readonly mode: TaskDialogMode
  readonly onOpenChange: (open: boolean) => void
  readonly onSubmit: (values: TaskValues) => void
  readonly onRemove: (task: Task) => void
  readonly restoreFocus: () => HTMLElement | null
}

export function TaskDialog({
  open,
  mode,
  onOpenChange,
  onSubmit,
  onRemove,
  restoreFocus,
}: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup
          className={`${styles.theme} ${styles.dialog}`}
          finalFocus={() => restoreFocus()}
        >
          <Dialog.Title className={styles.dialogTitle}>
            {mode.kind === "add" ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Description className={styles.dialogText}>
            {mode.kind === "add"
              ? "New tasks start on the shore, or on the dial when you give them a time."
              : "Changes appear on the dial as soon as you save."}
          </Dialog.Description>
          <TaskForm
            key={mode.kind === "edit" ? mode.task.id : "add"}
            mode={mode}
            onSubmit={onSubmit}
            onRemove={onRemove}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  readonly task: Task | null
  readonly onOpenChange: (open: boolean) => void
  readonly onConfirm: (task: Task) => void
  readonly restoreFocus: () => HTMLElement | null
}

/** Removing is confirmed here, since the focus time logged on the task goes with it. */
export function RemoveDialog({ open, task, onOpenChange, onConfirm, restoreFocus }: RemoveDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup
          className={`${styles.theme} ${styles.dialog} ${styles.dialogSmall}`}
          finalFocus={() => restoreFocus()}
        >
          <AlertDialog.Title className={styles.dialogTitle}>
            Remove &ldquo;{task?.title ?? "this task"}&rdquo;?
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.dialogText}>
            It leaves the dial, and any focus time logged on it goes with it. This cannot be undone.
          </AlertDialog.Description>
          <div className={styles.dialogActions}>
            <span className={styles.spacer} />
            <AlertDialog.Close className={styles.secondary}>Keep task</AlertDialog.Close>
            <AlertDialog.Close
              className={styles.dangerButton}
              onClick={() => {
                if (task !== null) onConfirm(task)
              }}
            >
              Remove task
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
