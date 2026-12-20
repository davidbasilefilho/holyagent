"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector, IconX } from "@tabler/icons-react"
import { type FormEvent, type RefObject, useId, useRef, useState } from "react"

import { DAY_END, TASK_KINDS, type Task, type TaskKind } from "../../tide/data"
import { formatClock } from "../../tide/time"
import { KIND_ICON } from "./Block"
import {
  KIND_LABEL,
  START_OPTIONS,
  capitalize,
  clashWith,
  rangeText,
  tileCount,
  tilesText,
} from "./tiles"

import styles from "./mosaic.module.css"

export interface TaskValues {
  readonly title: string
  readonly minutes: number
  readonly kind: TaskKind
  readonly start: number | null
  readonly note: string
}

/** What the dialog is for: a new task, or editing one. */
export type DialogTarget = { readonly mode: "add" } | { readonly mode: "edit"; readonly task: Task }

const TRAY = "tray"
const START_ITEMS = [
  { label: "In the tray", value: TRAY },
  ...START_OPTIONS.map((start) => ({ label: formatClock(start), value: String(start) })),
]

interface Errors {
  readonly title?: string
  readonly minutes?: string
  readonly start?: string
}

interface FormProps {
  readonly target: DialogTarget
  readonly tasks: readonly Task[]
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onSave: (values: TaskValues) => void
}

function TaskForm({ target, tasks, titleRef, onSave }: FormProps) {
  const editing = target.mode === "edit" ? target.task : null
  const [title, setTitle] = useState(editing?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(editing?.minutes ?? 30)
  const [kind, setKind] = useState<TaskKind>(editing?.kind ?? "deep")
  const [start, setStart] = useState(editing?.start == null ? TRAY : String(editing.start))
  const [note, setNote] = useState(editing?.note ?? "")
  const [errors, setErrors] = useState<Errors>({})
  const minutesRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)
  const ids = useId()
  const minutesId = `${ids}-minutes`
  const minutesError = `${ids}-minutes-error`
  const kindLabel = `${ids}-kind`
  const noteId = `${ids}-note`
  const startError = `${ids}-start-error`

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const found: { title?: string; minutes?: string; start?: string } = {}
    if (title.trim() === "") found.title = "Give the task a name."
    if (minutes === null || minutes < 5 || minutes > 480) {
      found.minutes = "Enter a length from 5 to 480 minutes."
    }
    const startAt = start === TRAY ? null : Number(start)
    if (startAt !== null && minutes !== null && found.minutes === undefined) {
      const span = tileCount(minutes) * 15
      if (startAt + span > DAY_END) {
        found.start = "It would run past 23:00. Pick an earlier start or a shorter length."
      } else {
        const clash = clashWith(tasks, editing?.id ?? null, startAt, minutes)
        if (clash !== null && clash.start !== null) {
          found.start = `It overlaps ${clash.title} (${rangeText(clash.start, clash.minutes)}). Pick another start.`
        }
      }
    }
    setErrors(found)
    if (found.title !== undefined) titleRef.current?.focus()
    else if (found.minutes !== undefined) minutesRef.current?.focus()
    else if (found.start !== undefined) startRef.current?.focus()
    else
      onSave({
        title: title.trim(),
        minutes: minutes ?? 30,
        kind,
        start: startAt,
        note: note.trim(),
      })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={errors.title !== undefined}>
        <Field.Label className={styles.label}>Name</Field.Label>
        <Field.Control
          ref={titleRef}
          className={styles.input}
          value={title}
          autoComplete="off"
          placeholder="What needs doing?"
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
        {errors.title === undefined ? null : (
          <Field.Error match className={styles.error}>
            {errors.title}
          </Field.Error>
        )}
      </Field.Root>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={minutesId}>
          Length in minutes
        </label>
        <NumberField.Root
          id={minutesId}
          className={styles.number}
          value={minutes}
          onValueChange={(value) => setMinutes(value)}
          min={5}
          max={480}
          step={15}
          smallStep={5}
          largeStep={60}
        >
          <NumberField.Group className={styles.numberGroup}>
            <NumberField.Decrement className={styles.stepper} aria-label="Fifteen minutes less">
              <IconMinus aria-hidden="true" size={18} stroke={2.5} />
            </NumberField.Decrement>
            <NumberField.Input
              ref={minutesRef}
              className={styles.numberInput}
              aria-invalid={errors.minutes === undefined ? undefined : true}
              aria-describedby={errors.minutes === undefined ? undefined : minutesError}
            />
            <NumberField.Increment className={styles.stepper} aria-label="Fifteen minutes more">
              <IconPlus aria-hidden="true" size={18} stroke={2.5} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        {errors.minutes === undefined ? (
          <p className={styles.help}>
            {minutes === null
              ? "\u00A0"
              : `${capitalize(tilesText(tileCount(minutes)))} on the grid`}
          </p>
        ) : (
          <p id={minutesError} className={styles.error}>
            {errors.minutes}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <p id={kindLabel} className={styles.label}>
          Kind
        </p>
        <RadioGroup
          aria-labelledby={kindLabel}
          className={styles.kinds}
          value={kind}
          onValueChange={(value) => setKind(value as TaskKind)}
        >
          {TASK_KINDS.map((option) => {
            const KindIcon = KIND_ICON[option]
            return (
              <label key={option} className={`${styles.kindOption} ${styles[option]}`}>
                <Radio.Root value={option} className={styles.radio}>
                  <Radio.Indicator className={styles.radioDot} />
                </Radio.Root>
                <KindIcon aria-hidden="true" size={16} stroke={2.25} />
                {KIND_LABEL[option]}
              </label>
            )
          })}
        </RadioGroup>
      </div>

      <div className={styles.field}>
        <Select.Root
          items={START_ITEMS}
          value={start}
          onValueChange={(value) => {
            if (typeof value === "string") setStart(value)
          }}
        >
          <Select.Label className={styles.label}>Start</Select.Label>
          <Select.Trigger
            ref={startRef}
            className={styles.selectTrigger}
            aria-invalid={errors.start === undefined ? undefined : true}
            aria-describedby={errors.start === undefined ? undefined : startError}
          >
            <Select.Value />
            <Select.Icon className={styles.selectIcon}>
              <IconSelector aria-hidden="true" size={18} stroke={2.25} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner className={styles.selectPositioner} sideOffset={6}>
              <Select.Popup className={styles.selectPopup}>
                <Select.List className={styles.selectList}>
                  {START_ITEMS.map((item) => (
                    <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                      <Select.ItemIndicator className={styles.selectCheck}>
                        <IconCheck aria-hidden="true" size={16} stroke={3} />
                      </Select.ItemIndicator>
                      <Select.ItemText>{item.label}</Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        {errors.start === undefined ? null : (
          <p id={startError} className={styles.error}>
            {errors.start}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={noteId}>
          Note <span className={styles.optional}>(optional)</span>
        </label>
        <textarea
          id={noteId}
          className={`${styles.input} ${styles.textarea}`}
          rows={2}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
      </div>

      <div className={styles.formActions}>
        <Dialog.Close className={styles.button}>Cancel</Dialog.Close>
        <button type="submit" className={`${styles.button} ${styles.primary}`}>
          {editing === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface TaskDialogProps {
  readonly open: boolean
  readonly target: DialogTarget
  /** Changes on every opening, so the form starts fresh. */
  readonly session: number
  readonly tasks: readonly Task[]
  readonly onClose: () => void
  readonly onSave: (values: TaskValues) => void
}

/** Adding and editing a task, in one dialog. */
export function TaskDialog({ open, target, session, tasks, onClose, onSave }: TaskDialogProps) {
  const editing = target.mode === "edit"
  const titleRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.dialog} initialFocus={titleRef}>
          <div className={styles.dialogHead}>
            <Dialog.Title className={styles.dialogTitle}>
              {editing ? "Edit task" : "Add a task"}
            </Dialog.Title>
            <Dialog.Close className={styles.dialogX} aria-label="Close">
              <IconX aria-hidden="true" size={20} stroke={2.5} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.dialogText}>
            {editing
              ? "Changes show on the grid as soon as you save."
              : "It waits in the tray, or goes straight onto the grid if you pick a start."}
          </Dialog.Description>
          <TaskForm
            key={session}
            target={target}
            tasks={tasks}
            titleRef={titleRef}
            onSave={onSave}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface RemoveDialogProps {
  readonly task: Task | null
  readonly open: boolean
  readonly onClose: () => void
  readonly onConfirm: (task: Task) => void
  readonly returnFocus: () => HTMLElement | null
}

/** Removing asks first, with the strong styling kept inside the confirmation. */
export function RemoveDialog({ task, open, onClose, onConfirm, returnFocus }: RemoveDialogProps) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup className={`${styles.dialog} ${styles.alert}`} finalFocus={returnFocus}>
          <AlertDialog.Title className={styles.dialogTitle}>
            Remove {task?.title ?? "this task"}?
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.dialogText}>
            Its tiles go back to empty and its focus time is lost. This cannot be undone.
          </AlertDialog.Description>
          <div className={styles.formActions}>
            <AlertDialog.Close className={styles.button}>Keep it</AlertDialog.Close>
            <button
              type="button"
              className={`${styles.button} ${styles.danger}`}
              onClick={() => {
                if (task !== null) onConfirm(task)
              }}
            >
              Remove task
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
