"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Input } from "@base-ui/react/input"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { useId, useRef, useState, type FormEvent } from "react"

import { DAY_START, TASK_KINDS, type Task, type TaskKind } from "../../tide/data"
import { formatClock } from "../../tide/time"
import { lastStart } from "./drag"
import { KIND_LABEL } from "./words"

import s from "./daybook.module.css"
import o from "./overlay.module.css"

export interface TaskValues {
  readonly title: string
  readonly minutes: number
  readonly kind: TaskKind
  readonly start: number | null
  readonly note: string
}

const UNSCHEDULED = "unscheduled"

const KIND_ITEMS = TASK_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))

/** The start times a task of this length can take: the quarter hours up to `lastStart`. */
function timeItems(current: number | null, minutes: number) {
  const items = [{ value: UNSCHEDULED, label: "Unscheduled, at the foot of the page" }]
  const last = lastStart(minutes)
  for (let start = DAY_START; start <= last; start += 15) {
    items.push({ value: String(start), label: formatClock(start) })
  }
  if (current !== null && current % 15 !== 0 && current <= last) {
    items.push({ value: String(current), label: formatClock(current) })
  }
  return items
}

type FocusTarget = () => HTMLElement | null

interface TaskDialogProps {
  readonly open: boolean
  /** Changes on every opening, so the form starts afresh. */
  readonly serial: number
  /** The task to edit, or null to add one. */
  readonly task: Task | null
  readonly onClose: () => void
  readonly onSave: (values: TaskValues) => void
  readonly finalFocus: FocusTarget
}

/** The slip of paper for adding a task or editing one. */
export function TaskDialog({ open, serial, task, onClose, onSave, finalFocus }: TaskDialogProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={o.backdrop} />
        <Dialog.Popup className={`${s.theme} ${o.sheet}`} finalFocus={finalFocus}>
          <Dialog.Title className={o.sheetTitle}>
            {task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <TaskForm key={serial} task={task} onSave={onSave} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  onSave,
}: {
  readonly task: Task | null
  readonly onSave: (values: TaskValues) => void
}) {
  const id = useId()
  const titleRef = useRef<HTMLInputElement | null>(null)
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "personal")
  const [start, setStart] = useState(task?.start == null ? UNSCHEDULED : String(task.start))
  const [note, setNote] = useState(task?.note ?? "")
  const [error, setError] = useState<string | null>(null)

  // The chosen time is held to the latest start that still ends by the close of the day, as
  // dragging and the arrow keys hold it. Shortening the task again restores the earlier choice.
  const last = lastStart(minutes ?? 30)
  const chosen = start === UNSCHEDULED ? null : Math.min(Number(start), last)
  const timeValue = chosen === null ? UNSCHEDULED : String(chosen)
  const times = timeItems(task?.start ?? null, minutes ?? 30)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (title.trim() === "") {
      setError("Write a few words for the task.")
      titleRef.current?.focus()
      return
    }
    onSave({
      title: title.trim(),
      minutes: minutes ?? 30,
      kind,
      start: chosen,
      note: note.trim(),
    })
  }

  return (
    <form className={o.form} onSubmit={submit} noValidate>
      <Field.Root className={o.field} invalid={error !== null}>
        <Field.Label className={o.label}>Title</Field.Label>
        <Input
          ref={titleRef}
          className={o.input}
          value={title}
          autoComplete="off"
          onValueChange={(value) => {
            setTitle(value)
            if (error !== null && value.trim() !== "") setError(null)
          }}
        />
        {error === null ? null : (
          <Field.Error className={o.error} match>
            {error}
          </Field.Error>
        )}
      </Field.Root>

      <div className={o.pair}>
        <NumberField.Root
          id={`${id}-minutes`}
          className={o.field}
          value={minutes}
          onValueChange={(value) => setMinutes(value)}
          min={5}
          max={480}
          step={5}
        >
          <label htmlFor={`${id}-minutes`} className={o.label}>
            Length in minutes
          </label>
          <NumberField.Group className={o.numberGroup}>
            <NumberField.Decrement className={o.stepper} aria-label="Five minutes less">
              <IconMinus aria-hidden="true" stroke={1.5} />
            </NumberField.Decrement>
            <NumberField.Input className={`${o.input} ${o.numberInput}`} />
            <NumberField.Increment className={o.stepper} aria-label="Five minutes more">
              <IconPlus aria-hidden="true" stroke={1.5} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>

        <div className={o.field}>
          <Select.Root
            items={KIND_ITEMS}
            value={kind}
            onValueChange={(value) => {
              if (value !== null) setKind(value)
            }}
          >
            <Select.Label className={o.label}>Kind</Select.Label>
            <SelectTrigger />
            <SelectPopup items={KIND_ITEMS} />
          </Select.Root>
        </div>
      </div>

      <div className={o.field}>
        <Select.Root
          items={times}
          value={timeValue}
          onValueChange={(value) => {
            if (value !== null) setStart(value)
          }}
        >
          <Select.Label className={o.label}>Time</Select.Label>
          <SelectTrigger />
          <SelectPopup items={times} />
        </Select.Root>
      </div>

      <Field.Root className={o.field}>
        <Field.Label className={o.label}>Margin note</Field.Label>
        <Input
          className={o.input}
          value={note}
          autoComplete="off"
          onValueChange={(value) => setNote(value)}
        />
      </Field.Root>

      <div className={o.buttons}>
        <Dialog.Close className={o.quiet}>Cancel</Dialog.Close>
        <button type="submit" className={o.confirm}>
          {task === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

function SelectTrigger() {
  return (
    <Select.Trigger className={o.selectTrigger}>
      <Select.Value />
      <Select.Icon className={o.selectIcon}>
        <IconSelector aria-hidden="true" stroke={1.5} />
      </Select.Icon>
    </Select.Trigger>
  )
}

function SelectPopup({ items }: { readonly items: readonly { value: string; label: string }[] }) {
  return (
    <Select.Portal>
      <Select.Positioner className={o.positioner} sideOffset={4} alignItemWithTrigger={false}>
        <Select.Popup className={`${s.theme} ${o.selectPopup}`}>
          <Select.List className={o.selectList}>
            {items.map((item) => (
              <Select.Item key={item.value} value={item.value} className={o.item}>
                <Select.ItemIndicator className={o.itemIndicator}>
                  <IconCheck aria-hidden="true" stroke={2} />
                </Select.ItemIndicator>
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  /** The task's title, kept while the dialog closes after the task is gone. */
  readonly title: string
  readonly onClose: () => void
  readonly onConfirm: () => void
  readonly finalFocus: FocusTarget
}

/** Asks before a task is taken off the page. */
export function RemoveDialog({ open, title, onClose, onConfirm, finalFocus }: RemoveDialogProps) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={o.backdrop} />
        <AlertDialog.Popup className={`${s.theme} ${o.sheet}`} finalFocus={finalFocus}>
          <AlertDialog.Title className={o.sheetTitle}>Remove “{title}”?</AlertDialog.Title>
          <AlertDialog.Description className={o.description}>
            It comes off the page, with the focus time written against it.
          </AlertDialog.Description>
          <div className={o.buttons}>
            <AlertDialog.Close className={o.quiet}>Keep it</AlertDialog.Close>
            <button type="button" className={o.confirm} onClick={onConfirm}>
              Remove
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
