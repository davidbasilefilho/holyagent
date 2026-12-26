"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type FormEvent, useRef, useState } from "react"

import { TASK_KINDS, type Task, type TaskKind } from "../../tide/data"
import { clampMinutes } from "../../tide/store"
import { formatClockPadded } from "../../tide/time"

import styles from "./dial.module.css"

export interface TaskValues {
  readonly title: string
  readonly minutes: number
  readonly kind: TaskKind
  readonly start: number | null
  readonly note: string
}

const KIND_LABEL: Record<TaskKind, string> = {
  deep: "deep work",
  admin: "admin",
  meeting: "meeting",
  personal: "personal",
  errand: "errand",
  health: "health",
}
const KIND_ITEMS = TASK_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))

function isKind(value: unknown): value is TaskKind {
  return TASK_KINDS.some((kind) => kind === value)
}

/** "09:30" from a time input, as minutes after midnight; null when empty or malformed. */
function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (match === null) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

interface TaskFormProps {
  readonly task: Task | null
  readonly onSave: (values: TaskValues) => void
}

function TaskForm({ task, onSave }: TaskFormProps) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "personal")
  const [start, setStart] = useState(task?.start == null ? "" : formatClockPadded(task.start))
  const [note, setNote] = useState(task?.note ?? "")
  const [titleMissing, setTitleMissing] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (title.trim() === "") {
      setTitleMissing(true)
      titleRef.current?.focus()
      return
    }
    onSave({
      title: title.trim(),
      minutes: clampMinutes(minutes ?? 30),
      kind,
      start: parseTime(start),
      note: note.trim(),
    })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Dialog.Title className={styles.dialogTitle}>
        {task === null ? "new task" : "edit task"}
      </Dialog.Title>
      <Dialog.Description className={styles.srOnly}>
        {task === null
          ? "A new task waits outside the ring unless you give it a start time."
          : "Change the task's title, length, kind, start or note."}
      </Dialog.Description>

      <Field.Root className={styles.field} invalid={titleMissing}>
        <Field.Label className={styles.fieldLabel}>title</Field.Label>
        <Input
          ref={titleRef}
          className={styles.input}
          value={title}
          autoComplete="off"
          onValueChange={(value) => {
            setTitle(value)
            if (value.trim() !== "") setTitleMissing(false)
          }}
        />
        <Field.Error className={styles.fieldError} match={titleMissing}>
          give the task a title to save it
        </Field.Error>
      </Field.Root>

      <div className={styles.fieldRow}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.fieldLabel}>length in minutes</Field.Label>
          <NumberField.Root
            className={styles.number}
            value={minutes}
            onValueChange={(value) => setMinutes(value)}
            min={5}
            max={480}
            step={5}
            largeStep={30}
            locale="en-GB"
          >
            <NumberField.Group className={styles.numberGroup}>
              <NumberField.Decrement
                className={styles.numberStep}
                aria-label="five minutes shorter"
              >
                <IconMinus aria-hidden="true" size={16} stroke={1.5} />
              </NumberField.Decrement>
              <NumberField.Input className={styles.numberInput} />
              <NumberField.Increment className={styles.numberStep} aria-label="five minutes longer">
                <IconPlus aria-hidden="true" size={16} stroke={1.5} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.fieldLabel}>starts at</Field.Label>
          <Input
            className={styles.input}
            type="time"
            step={900}
            value={start}
            onValueChange={(value) => setStart(value)}
          />
          <Field.Description className={styles.fieldNote}>empty keeps it waiting</Field.Description>
        </Field.Root>
      </div>

      <Select.Root
        items={KIND_ITEMS}
        value={kind}
        onValueChange={(value) => {
          if (isKind(value)) setKind(value)
        }}
      >
        <div className={styles.field}>
          <Select.Label className={styles.fieldLabel}>kind</Select.Label>
          <Select.Trigger className={styles.selectTrigger}>
            <Select.Value />
            <Select.Icon className={styles.selectIcon}>
              <IconSelector aria-hidden="true" size={16} stroke={1.5} />
            </Select.Icon>
          </Select.Trigger>
        </div>
        <Select.Portal>
          <Select.Positioner
            className={styles.selectPositioner}
            sideOffset={6}
            alignItemWithTrigger={false}
          >
            <Select.Popup className={`${styles.menu} ${styles.tokens}`}>
              <Select.List>
                {KIND_ITEMS.map((item) => (
                  <Select.Item key={item.value} value={item.value} className={styles.selectItem}>
                    <Select.ItemIndicator className={styles.selectMark}>
                      <IconCheck aria-hidden="true" size={14} stroke={2} />
                    </Select.ItemIndicator>
                    <Select.ItemText>{item.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.fieldLabel}>note</Field.Label>
        <Input
          className={styles.input}
          value={note}
          autoComplete="off"
          onValueChange={(value) => setNote(value)}
        />
      </Field.Root>

      <div className={styles.dialogActions}>
        <Dialog.Close className={styles.textButton}>cancel</Dialog.Close>
        <button type="submit" className={styles.solidButton}>
          {task === null ? "add task" : "save changes"}
        </button>
      </div>
    </form>
  )
}

interface TaskDialogProps {
  readonly open: boolean
  readonly task: Task | null
  /** Changes on every opening, so the form starts from the task as it is now. */
  readonly formKey: number
  /** Where focus goes on closing; the menu item that opened an edit has unmounted by then. */
  readonly finalFocus: () => HTMLElement | null
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (values: TaskValues) => void
}

/** Adding and editing a task, in one dialog. */
export function TaskDialog({
  open,
  task,
  formKey,
  finalFocus,
  onOpenChange,
  onSave,
}: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${styles.dialog} ${styles.tokens}`} finalFocus={finalFocus}>
          <TaskForm key={formKey} task={task} onSave={onSave} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  /** The task's title, kept by the caller so it stays the same while the dialog fades out. */
  readonly title: string
  readonly finalFocus: () => HTMLElement | null
  readonly onOpenChange: (open: boolean) => void
  readonly onConfirm: () => void
}

/** Removing a task asks first; its arc and its focus time go with it. */
export function RemoveDialog({
  open,
  title,
  finalFocus,
  onOpenChange,
  onConfirm,
}: RemoveDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup className={`${styles.dialog} ${styles.tokens}`} finalFocus={finalFocus}>
          <AlertDialog.Title className={styles.dialogTitle}>
            remove {title === "" ? "this task" : `“${title.toLowerCase()}”`}?
          </AlertDialog.Title>
          <AlertDialog.Description className={styles.dialogText}>
            it leaves today, and the focus time logged on it goes too.
          </AlertDialog.Description>
          <div className={styles.dialogActions}>
            <AlertDialog.Close className={styles.textButton}>keep it</AlertDialog.Close>
            <button type="button" className={styles.solidButton} onClick={onConfirm}>
              remove task
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
