"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconAlertTriangle } from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { CSSProperties, FormEvent } from "react"

import {
  CATEGORIES,
  DURATION_CHOICES,
  clampStart,
  formatClock,
  formatDuration,
  overlapping,
  type Category,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { CategoryIcon } from "./category-icon"

import styles from "./task-dialog.module.css"
import theme from "./theme.module.css"

/** Where the control that opened a dialog sits, as an offset from the middle of the viewport. */
export interface Origin {
  readonly x: number
  readonly y: number
}

function originStyle(origin: Origin): CSSProperties {
  return { "--from-x": `${origin.x}px`, "--from-y": `${origin.y}px` } as CSSProperties
}

interface TaskDialogProps {
  readonly open: boolean
  /** The task being edited, or `null` when adding. */
  readonly task: Task | null
  readonly tasks: readonly Task[]
  readonly origin: Origin
  readonly onClose: () => void
  readonly onSave: (input: TaskInput) => void
}

/** Adds a task or edits one, in a dialog that grows out of the button that opened it. */
export function TaskDialog({ open, task, tasks, origin, onClose, onSave }: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${theme.theme} ${styles.popup}`} style={originStyle(origin)}>
          <TaskForm
            key={task?.id ?? "new"}
            task={task}
            tasks={tasks}
            onClose={onClose}
            onSave={onSave}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface FormErrors {
  title?: string
  minutes?: string
}

function TaskForm({
  task,
  tasks,
  onClose,
  onSave,
}: {
  readonly task: Task | null
  readonly tasks: readonly Task[]
  readonly onClose: () => void
  readonly onSave: (input: TaskInput) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [errors, setErrors] = useState<FormErrors>({})
  const titleRef = useRef<HTMLInputElement>(null)
  const lengthRef = useRef<HTMLDivElement>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    const next: FormErrors = {}
    if (title.trim() === "") next.title = "Give the task a title."
    if (task?.start != null) {
      const clash = overlapping(tasks, clampStart(task.start, minutes), minutes, task.id)[0]
      if (clash) {
        next.minutes = `That length would overlap ${clash.title} at ${formatClock(clash.start ?? 0)}. Pick a shorter length or move that task first.`
      }
    }
    setErrors(next)
    if (next.title) {
      titleRef.current?.focus()
      return
    }
    if (next.minutes) {
      lengthRef.current?.querySelector<HTMLElement>("[role=radio][data-checked]")?.focus()
      return
    }
    onSave({ title, minutes, category, notes })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Dialog.Title className={styles.title}>{task ? "Edit task" : "New task"}</Dialog.Title>
      <Dialog.Description className={styles.description}>
        {task
          ? "Changes show on the dial and in the lists right away."
          : "It joins the unscheduled list. Drag it onto the ring to give it a time."}
      </Dialog.Description>

      <Field.Root className={styles.field} name="title" invalid={errors.title !== undefined}>
        <Field.Label className={styles.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            setErrors((current) => ({ ...current, title: undefined }))
          }}
          placeholder="Draft the quarterly note"
          autoComplete="off"
          maxLength={120}
        />
        <Field.Error match={errors.title !== undefined} className={styles.error}>
          <IconAlertTriangle size={18} aria-hidden="true" />
          {errors.title}
        </Field.Error>
      </Field.Root>

      <Fieldset.Root className={styles.fieldset}>
        <Fieldset.Legend className={styles.label}>Planned length</Fieldset.Legend>
        <RadioGroup
          ref={lengthRef}
          className={styles.choices}
          value={String(minutes)}
          onValueChange={(value) => {
            setMinutes(Number(value))
            setErrors((current) => ({ ...current, minutes: undefined }))
          }}
          aria-label="Planned length"
          aria-describedby={errors.minutes ? "nocturne-length-error" : undefined}
          aria-invalid={errors.minutes !== undefined}
        >
          {DURATION_CHOICES.map((choice) => (
            <Radio.Root key={choice} value={String(choice)} className={styles.choice}>
              {formatDuration(choice)}
            </Radio.Root>
          ))}
        </RadioGroup>
        {errors.minutes !== undefined && (
          <p id="nocturne-length-error" className={styles.error} role="alert">
            <IconAlertTriangle size={18} aria-hidden="true" />
            {errors.minutes}
          </p>
        )}
      </Fieldset.Root>

      <Fieldset.Root className={styles.fieldset}>
        <Fieldset.Legend className={styles.label}>Category</Fieldset.Legend>
        <RadioGroup
          className={styles.choices}
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
          aria-label="Category"
        >
          {CATEGORIES.map((item) => (
            <Radio.Root
              key={item.id}
              value={item.id}
              className={`${styles.choice} ${theme.cat}`}
              data-category={item.id}
            >
              <span className={theme.swatch} aria-hidden="true" />
              <CategoryIcon category={item.id} size={16} />
              {item.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </Fieldset.Root>

      <Field.Root className={styles.field} name="notes">
        <Field.Label className={styles.label}>Notes, if any</Field.Label>
        <Field.Control
          render={<textarea rows={2} />}
          className={styles.input}
          value={notes}
          onValueChange={setNotes}
          maxLength={240}
        />
      </Field.Root>

      <div className={styles.actions}>
        <button type="button" className={theme.button} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={`${theme.button} ${theme.primary}`}>
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  /** The task as it was when the dialog opened, kept while the dialog fades out. */
  readonly task: Task | null
  /** True once the task is gone, so focus goes to the details heading and not a dead button. */
  readonly taskGone: boolean
  readonly origin: Origin
  readonly onClose: () => void
  readonly onConfirm: (id: string) => void
}

/** Removing is confirmed first; the strong styling lives here and not on the Remove button. */
export function RemoveDialog({
  open,
  task: shown,
  taskGone,
  origin,
  onClose,
  onConfirm,
}: RemoveDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup
          className={`${theme.theme} ${styles.popup} ${styles.confirm}`}
          style={originStyle(origin)}
          initialFocus={cancelRef}
          finalFocus={() => (taskGone ? document.getElementById("nocturne-panel-title") : null)}
        >
          <AlertDialog.Title className={styles.title}>
            Remove {shown ? `“${shown.title}”` : "this task"}?
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.description}>
            It leaves the dial and the lists, and the focus time on it is lost. This cannot be
            undone.
          </AlertDialog.Description>
          <div className={styles.actions}>
            <AlertDialog.Close ref={cancelRef} className={theme.button}>
              Keep task
            </AlertDialog.Close>
            <button
              type="button"
              className={`${theme.button} ${theme.danger}`}
              onClick={() => shown && onConfirm(shown.id)}
            >
              Remove task
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
