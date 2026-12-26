"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconAlertTriangle, IconTrash, IconX } from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { FormEvent, RefObject } from "react"

import {
  CATEGORIES,
  DAY_END,
  DURATION_CHOICES,
  formatClock,
  formatDuration,
  overlapping,
  type Category,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { Glyph, THEME, cx } from "./ui"

import styles from "./dialogs.module.css"
import ui from "./ui.module.css"

interface TaskDialogProps {
  readonly open: boolean
  readonly mode: "add" | "edit"
  /** The task being edited. */
  readonly task: Task | null
  /** The slot an added task goes to, or `null` to add it to the queue. */
  readonly start: number | null
  readonly tasks: readonly Task[]
  readonly onClose: () => void
  readonly onSubmit: (input: TaskInput) => void
}

/** The add and edit dialog: labeled title, length and category, with errors beside their fields. */
export function TaskDialog(props: TaskDialogProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  const heading = props.mode === "add" ? "New task" : "Edit task"
  return (
    <Dialog.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(THEME, styles.backdrop)} />
        <Dialog.Popup
          className={cx(THEME, styles.popup)}
          initialFocus={(type) => (type === "touch" ? true : titleRef.current)}
        >
          <Dialog.Title className={styles.title}>{heading}</Dialog.Title>
          <TaskForm
            mode={props.mode}
            task={props.task}
            start={props.start}
            tasks={props.tasks}
            titleRef={titleRef}
            onSubmit={props.onSubmit}
          />
          <Dialog.Close className={styles.close} aria-label="Close without saving">
            <IconX size={22} stroke={3} aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface FormProps {
  readonly mode: "add" | "edit"
  readonly task: Task | null
  readonly start: number | null
  readonly tasks: readonly Task[]
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onSubmit: (input: TaskInput) => void
}

function TaskForm({ mode, task, start, tasks, titleRef, onSubmit }: FormProps) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [category, setCategory] = useState<Category>(task?.category ?? "admin")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [titleError, setTitleError] = useState<string | null>(null)
  const [lengthError, setLengthError] = useState<string | null>(null)
  const lengthRef = useRef<HTMLDivElement>(null)

  const slot = mode === "add" ? start : (task?.start ?? null)
  const where =
    slot === null
      ? "It goes to the queue; drag it onto the card when you are ready."
      : `It starts at ${formatClock(slot)} on the card.`

  function fitProblem(nextMinutes: number): string | null {
    if (slot === null) return null
    if (slot + nextMinutes > DAY_END) {
      return `${formatDuration(nextMinutes)} from ${formatClock(slot)} runs past ${formatClock(DAY_END)}. Pick a shorter length.`
    }
    const clash = overlapping(tasks, slot, nextMinutes, task?.id)
    if (clash.length === 0) return null
    return `${formatDuration(nextMinutes)} from ${formatClock(slot)} overlaps ${clash.map((item) => item.title).join(" and ")}. Pick a shorter length, or move that task first.`
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const missingTitle =
      title.trim() === "" ? "Give the task a title so you can find it later." : null
    const tooLong = fitProblem(minutes)
    setTitleError(missingTitle)
    setLengthError(tooLong)
    if (missingTitle) {
      titleRef.current?.focus()
      return
    }
    if (tooLong) {
      lengthRef.current?.querySelector<HTMLElement>("[role=radio][data-checked]")?.focus()
      return
    }
    onSubmit({ title: title.trim(), minutes, category, notes })
  }

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      <Dialog.Description className={styles.lede}>{where}</Dialog.Description>

      <div className={styles.field}>
        <label htmlFor="punch-title" className={styles.label}>
          Title
        </label>
        <input
          id="punch-title"
          ref={titleRef}
          className={styles.input}
          type="text"
          name="title"
          value={title}
          autoComplete="off"
          aria-invalid={titleError ? true : undefined}
          aria-describedby={titleError ? "punch-title-error" : undefined}
          onChange={(event) => {
            setTitle(event.target.value)
            if (titleError) setTitleError(null)
          }}
        />
        {titleError && (
          <p id="punch-title-error" className={styles.error} role="alert">
            <IconAlertTriangle size={18} stroke={2.5} aria-hidden="true" />
            {titleError}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <p id="punch-length-label" className={styles.label}>
          Length
        </p>
        <div ref={lengthRef}>
          <RadioGroup
            aria-labelledby="punch-length-label"
            aria-describedby={lengthError ? "punch-length-error" : undefined}
            value={minutes}
            onValueChange={(value) => {
              setMinutes(Number(value))
              if (lengthError) setLengthError(null)
            }}
            className={styles.choices}
          >
            {DURATION_CHOICES.map((choice) => (
              <Radio.Root key={choice} value={choice} className={styles.choice}>
                {formatDuration(choice)}
              </Radio.Root>
            ))}
          </RadioGroup>
        </div>
        {lengthError && (
          <p id="punch-length-error" className={styles.error} role="alert">
            <IconAlertTriangle size={18} stroke={2.5} aria-hidden="true" />
            {lengthError}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <p id="punch-category-label" className={styles.label}>
          Category
        </p>
        <RadioGroup
          aria-labelledby="punch-category-label"
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
          className={styles.choices}
        >
          {CATEGORIES.map((item) => (
            <Radio.Root key={item.id} value={item.id} className={styles.choice}>
              <Glyph category={item.id} size={12} />
              {item.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.field}>
        <label htmlFor="punch-notes" className={styles.label}>
          Notes <span className={styles.optional}>optional</span>
        </label>
        <textarea
          id="punch-notes"
          className={cx(styles.input, styles.notes)}
          name="notes"
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>

      <div className={styles.actions}>
        <Dialog.Close className={ui.button}>Cancel</Dialog.Close>
        <button type="submit" className={cx(ui.button, ui.primary)}>
          {mode === "add" ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  readonly title: string
  readonly scheduled: boolean
  readonly onClose: () => void
  readonly onConfirm: () => void
}

/** Removing is confirmed: the strong styling lives here, not on the button that asks. */
export function RemoveDialog({ open, title, scheduled, onClose, onConfirm }: RemoveDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={cx(THEME, styles.backdrop)} />
        <AlertDialog.Popup className={cx(THEME, styles.popup)} initialFocus={cancelRef}>
          <div className={styles.hatch} aria-hidden="true" />
          <AlertDialog.Title className={cx(styles.title, styles.plain)}>
            Remove &ldquo;{title}&rdquo;?
          </AlertDialog.Title>
          <AlertDialog.Description className={cx(styles.lede, styles.padded)}>
            {scheduled
              ? "It leaves the card and its punched cells for good."
              : "It leaves the queue for good."}{" "}
            Any focus time on it goes with it.
          </AlertDialog.Description>
          <div className={cx(styles.actions, styles.padded)}>
            <AlertDialog.Close ref={cancelRef} className={ui.button}>
              Keep task
            </AlertDialog.Close>
            <button type="button" className={cx(ui.button, ui.primary)} onClick={onConfirm}>
              <IconTrash size={18} stroke={2.5} aria-hidden="true" />
              Remove task
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
