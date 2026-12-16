"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconCheck, IconTrash, IconX } from "@tabler/icons-react"
import { useId, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from "react"

import {
  CATEGORIES,
  DURATION_CHOICES,
  clampStart,
  formatClock,
  formatDuration,
  overlapping,
  type Category,
  type Task,
} from "../../tide/data"
import { usePebble } from "./context"
import { CATEGORY_ICON, CATEGORY_TONE, joinNames } from "./meta"

import styles from "./dialogs.module.css"
import tones from "./tones.module.css"
import ui from "./ui.module.css"

/** Where a dialog grows from: the offset of the control that opened it from the screen's center. */
export interface Origin {
  readonly dx: number
  readonly dy: number
}

export function originStyle(origin: Origin | null): CSSProperties {
  return {
    "--from-x": `${origin?.dx ?? 0}px`,
    "--from-y": `${origin?.dy ?? 24}px`,
  } as CSSProperties
}

export interface EditorState {
  /** The task being edited, or `null` when adding. */
  readonly task: Task | null
  readonly origin: Origin | null
}

export interface TaskDialogProps {
  readonly editor: EditorState | null
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onOpenChangeComplete: (open: boolean) => void
  /** Closes the dialog and says what happened once it is gone. */
  readonly onSaved: (message: string) => void
  readonly onRemove: (task: Task) => void
}

/** The add and edit dialog: name, length and category, with the errors shown beside their fields. */
export function TaskDialog({
  editor,
  open,
  onOpenChange,
  onOpenChangeComplete,
  onSaved,
  onRemove,
}: TaskDialogProps) {
  const api = usePebble()
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <Dialog.Portal container={api.portal}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup
          className={styles.popup}
          style={originStyle(editor?.origin ?? null)}
          initialFocus={titleRef}
        >
          {editor === null ? null : (
            <TaskForm editor={editor} titleRef={titleRef} onSaved={onSaved} onRemove={onRemove} />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  editor,
  titleRef,
  onSaved,
  onRemove,
}: {
  readonly editor: EditorState
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onSaved: (message: string) => void
  readonly onRemove: (task: Task) => void
}) {
  const api = usePebble()
  const { tide } = api
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [titleError, setTitleError] = useState<string | null>(null)
  const [lengthError, setLengthError] = useState<string | null>(null)
  const lengthRef = useRef<HTMLDivElement>(null)
  const lengthLabel = useId()
  const lengthErrorId = useId()
  const categoryLabelId = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = title.trim()
    if (name === "") {
      setTitleError("Give your pebble a name.")
      titleRef.current?.focus()
      return
    }
    if (task !== null && task.start !== null) {
      const start = clampStart(task.start, minutes)
      const hits = overlapping(tide.tasks, start, minutes, task.id)
      if (hits.length > 0) {
        setLengthError(
          `${formatDuration(minutes)} from ${formatClock(start)} would overlap ${joinNames(
            hits.map((hit) => hit.title),
          )}. Pick a shorter length or move that pebble first.`,
        )
        lengthRef.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus()
        return
      }
    }
    const input = { title: name, minutes, category, notes }
    if (task === null) {
      const id = tide.add(input)
      api.setFlash({ id, kind: "pop" })
      onSaved(`Added ${name} to the pile, ${formatDuration(minutes)}.`)
    } else {
      tide.update(task.id, input)
      api.setFlash({ id: task.id, kind: "settle" })
      onSaved(`Saved ${name}.`)
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={submit}>
      <div className={styles.head}>
        <Dialog.Title className={styles.title}>
          {task === null ? "Add a pebble" : "Edit pebble"}
        </Dialog.Title>
        <Dialog.Close className={styles.close} aria-label="Close without saving">
          <IconX size={22} stroke={2.6} aria-hidden="true" />
        </Dialog.Close>
      </div>

      <Field.Root className={styles.field} invalid={titleError !== null} name="title">
        <Field.Label className={styles.label}>Name</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          maxLength={80}
          autoComplete="off"
          placeholder="Write the onboarding guide"
          onChange={(event) => {
            setTitle(event.target.value)
            if (titleError !== null) setTitleError(null)
          }}
        />
        <Field.Error className={styles.error} match={titleError !== null}>
          {titleError}
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span id={lengthLabel} className={styles.label}>
          Length
        </span>
        <RadioGroup
          ref={lengthRef}
          className={styles.chips}
          aria-labelledby={lengthLabel}
          aria-describedby={lengthError === null ? undefined : lengthErrorId}
          aria-invalid={lengthError !== null || undefined}
          value={String(minutes)}
          onValueChange={(value) => {
            setMinutes(Number(value))
            setLengthError(null)
          }}
        >
          {DURATION_CHOICES.map((choice) => (
            <Radio.Root key={choice} value={String(choice)} className={styles.chip}>
              <Radio.Indicator className={styles.chipCheck}>
                <IconCheck size={16} stroke={3.2} aria-hidden="true" />
              </Radio.Indicator>
              {formatDuration(choice)}
            </Radio.Root>
          ))}
        </RadioGroup>
        {lengthError === null ? null : (
          <p id={lengthErrorId} className={styles.error} role="alert">
            {lengthError}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <span id={categoryLabelId} className={styles.label}>
          Category
        </span>
        <RadioGroup
          className={styles.chips}
          aria-labelledby={categoryLabelId}
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
        >
          {CATEGORIES.map((item) => {
            const Icon = CATEGORY_ICON[item.id]
            return (
              <Radio.Root
                key={item.id}
                value={item.id}
                className={`${styles.chip} ${styles.chipTone} ${tones[CATEGORY_TONE[item.id]]}`}
              >
                <Radio.Indicator className={styles.chipCheck}>
                  <IconCheck size={16} stroke={3.2} aria-hidden="true" />
                </Radio.Indicator>
                <span className={styles.chipSwatch} aria-hidden="true" />
                <Icon size={18} stroke={2.2} aria-hidden="true" />
                {item.label}
              </Radio.Root>
            )
          })}
        </RadioGroup>
      </div>

      <Field.Root className={styles.field} name="notes">
        <Field.Label className={styles.label}>Notes</Field.Label>
        <Field.Control
          render={<textarea rows={2} />}
          className={`${styles.input} ${styles.textarea}`}
          value={notes}
          placeholder="Anything to remember (optional)"
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field.Root>

      <div className={styles.footer}>
        {task === null ? null : (
          <button
            type="button"
            className={`${ui.btn} ${ui.quiet} ${styles.removeButton}`}
            onClick={() => onRemove(task)}
          >
            <IconTrash size={20} aria-hidden="true" />
            Remove
          </button>
        )}
        <Dialog.Close className={`${ui.btn} ${ui.quiet}`}>Cancel</Dialog.Close>
        <button type="submit" className={`${ui.btn} ${ui.primary}`}>
          {task === null ? "Add pebble" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

export interface RemoveDialogProps {
  readonly target: { readonly task: Task; readonly origin: Origin | null } | null
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onOpenChangeComplete: (open: boolean) => void
  readonly onConfirm: (task: Task) => void
  /** Where focus goes once the dialog closes; `true` means back to what opened it. */
  readonly finalFocus: () => HTMLElement | boolean | null
}

/** The confirmation before a pebble is removed for good. */
export function RemoveDialog({
  target,
  open,
  onOpenChange,
  onOpenChangeComplete,
  onConfirm,
  finalFocus,
}: RemoveDialogProps) {
  const api = usePebble()
  const task = target?.task ?? null
  const running = task !== null && api.tide.timer.taskId === task.id
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      <AlertDialog.Portal container={api.portal}>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup
          className={`${styles.popup} ${styles.alert}`}
          style={originStyle(target?.origin ?? null)}
          finalFocus={finalFocus}
        >
          <AlertDialog.Title className={styles.title}>
            Remove “{task?.title ?? ""}”?
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.description}>
            {task?.start === null ? "It leaves the pile" : "It leaves the stream"} for good
            {running ? " and the running timer stops" : ""}. This cannot be undone.
          </AlertDialog.Description>
          <div className={styles.footer}>
            <AlertDialog.Close className={`${ui.btn} ${ui.quiet}`}>Keep it</AlertDialog.Close>
            <AlertDialog.Close
              className={`${ui.btn} ${styles.removeConfirm}`}
              onClick={() => {
                if (task !== null) onConfirm(task)
              }}
            >
              <IconTrash size={20} aria-hidden="true" />
              Remove pebble
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
