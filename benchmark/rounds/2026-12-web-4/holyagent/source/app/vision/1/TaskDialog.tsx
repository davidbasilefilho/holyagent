"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import {
  IconAlertCircle,
  IconCheck,
  IconMinus,
  IconPlus,
  IconSelector,
  IconX,
} from "@tabler/icons-react"
import { type FormEvent, useRef, useState } from "react"

import { DAY_END, DAY_START, TASK_KINDS, type Task, type TaskKind } from "../../tide/data"
import { clampMinutes } from "../../tide/store"
import { formatClock, formatClockPadded, snap } from "../../tide/time"
import { KIND_LABEL, latestStart } from "./coastline"

import css from "./popups.module.css"

/** What the add and edit form hands back. */
export interface TaskDraft {
  readonly title: string
  readonly minutes: number
  readonly kind: TaskKind
  readonly start: number | null
  readonly note: string
}

const KIND_ITEMS = TASK_KINDS.map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))

function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (match === null) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** The dialog for adding a stone or editing one. `task` is null when adding. */
export function TaskDialog({
  open,
  task,
  onClose,
  onSave,
}: {
  readonly open: boolean
  readonly task: Task | null
  readonly onClose: () => void
  readonly onSave: (draft: TaskDraft) => void
}) {
  const finalFocus = () => {
    const selector = task === null ? "[data-add-stone]" : `[data-stone-id="${task.id}"]`
    return document.querySelector<HTMLElement>(selector) ?? true
  }
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={css.backdrop} />
        <Dialog.Popup className={css.dialog} finalFocus={finalFocus}>
          <Dialog.Title className={css.dialogTitle}>
            {task === null ? "Set a new stone" : "Edit this stone"}
          </Dialog.Title>
          <Dialog.Description className={css.dialogText}>
            {task === null
              ? "Leave the time empty to keep it above the waterline for now."
              : "Clear the time to lift it above the waterline."}
          </Dialog.Description>
          <TaskForm task={task} onSave={onSave} />
          <Dialog.Close className={css.close} aria-label="Close">
            <IconX aria-hidden="true" size={18} stroke={1.75} />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The fields, mounted fresh each time the dialog opens so they start from the task. */
function TaskForm({
  task,
  onSave,
}: {
  readonly task: Task | null
  readonly onSave: (draft: TaskDraft) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "personal")
  const [time, setTime] = useState(task?.start == null ? "" : formatClockPadded(task.start))
  const [note, setNote] = useState(task?.note ?? "")
  const [titleError, setTitleError] = useState(false)
  const [timeError, setTimeError] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLInputElement>(null)

  const length = clampMinutes(minutes ?? 30)
  // The latest start that still ends by the end of the day, for this length.
  const latest = latestStart(length)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // A typed time is snapped to the 15-minute grid the coast uses.
    const typed = time === "" ? null : parseTime(time)
    const start = typed === null ? null : snap(typed)
    const badTitle = title.trim() === ""
    const badTime = time !== "" && (start === null || start < DAY_START || start > latest)
    setTitleError(badTitle)
    setTimeError(badTime)
    if (badTitle) {
      titleRef.current?.focus()
      return
    }
    if (badTime) {
      timeRef.current?.focus()
      return
    }
    onSave({
      title: title.trim(),
      minutes: length,
      kind,
      start,
      note: note.trim(),
    })
  }

  return (
    <form className={css.form} onSubmit={submit} noValidate>
      <Field.Root className={css.field} invalid={titleError}>
        <Field.Label className={css.label}>What is it</Field.Label>
        <Field.Control
          ref={titleRef}
          className={css.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            if (value.trim() !== "") setTitleError(false)
          }}
          autoComplete="off"
          placeholder="Call the plumber"
          required
        />
        <Field.Error className={css.error} match={titleError}>
          <IconAlertCircle className={css.errorIcon} aria-hidden="true" size={16} stroke={1.75} />
          Give the stone a name, even a short one.
        </Field.Error>
      </Field.Root>

      <div className={css.pair}>
        <Field.Root className={css.field}>
          <Field.Label className={css.label}>How long, in minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => {
              setMinutes(value)
              setTimeError(false)
            }}
            min={5}
            max={480}
            step={5}
            largeStep={30}
          >
            <NumberField.Group className={css.number}>
              <NumberField.Decrement className={css.step} aria-label="Five minutes less">
                <IconMinus aria-hidden="true" size={16} stroke={1.75} />
              </NumberField.Decrement>
              <NumberField.Input className={css.numberInput} />
              <NumberField.Increment className={css.step} aria-label="Five minutes more">
                <IconPlus aria-hidden="true" size={16} stroke={1.75} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={css.field} invalid={timeError}>
          <Field.Label className={css.label}>Starts at</Field.Label>
          <Field.Control
            ref={timeRef}
            className={css.input}
            type="time"
            step={900}
            min={formatClockPadded(DAY_START)}
            max={formatClockPadded(latest)}
            value={time}
            onValueChange={(value) => {
              setTime(value)
              setTimeError(false)
            }}
          />
          <Field.Error className={css.error} match={timeError}>
            <IconAlertCircle className={css.errorIcon} aria-hidden="true" size={16} stroke={1.75} />
            {`Pick a time from ${formatClock(DAY_START)} to ${formatClock(latest)}, so it ends by ${formatClock(DAY_END)}.`}
          </Field.Error>
        </Field.Root>
      </div>

      <Select.Root
        items={KIND_ITEMS}
        value={kind}
        onValueChange={(value) => {
          if (value !== null) setKind(value)
        }}
      >
        <div className={css.field}>
          <Select.Label className={css.label}>Kind</Select.Label>
          <Select.Trigger className={css.select}>
            <Select.Value />
            <Select.Icon className={css.selectIcon}>
              <IconSelector aria-hidden="true" size={16} stroke={1.75} />
            </Select.Icon>
          </Select.Trigger>
        </div>
        <Select.Portal>
          <Select.Positioner className={css.positioner} sideOffset={6}>
            <Select.Popup className={css.menu}>
              <Select.List>
                {KIND_ITEMS.map((item) => (
                  <Select.Item key={item.value} value={item.value} className={css.item}>
                    <Select.ItemIndicator className={css.indicator}>
                      <IconCheck aria-hidden="true" size={16} stroke={1.75} />
                    </Select.ItemIndicator>
                    <Select.ItemText>{item.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <Field.Root className={css.field}>
        <Field.Label className={css.label}>Note</Field.Label>
        <Field.Control
          className={css.input}
          value={note}
          onValueChange={setNote}
          autoComplete="off"
          placeholder="Optional"
        />
      </Field.Root>

      <div className={css.actions}>
        <Dialog.Close className={css.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={css.primary}>
          {task === null ? "Set the stone" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

/** Asks before a stone is washed away, since its focus time goes with it. */
export function RemoveDialog({
  open,
  task,
  onCancel,
  onConfirm,
}: {
  readonly open: boolean
  /** The stone being asked about; kept while the dialog fades out. */
  readonly task: Task | null
  readonly onCancel: () => void
  readonly onConfirm: (task: Task) => void
}) {
  const confirmed = useRef(false)
  const finalFocus = () => {
    if (confirmed.current) {
      confirmed.current = false
      return document.querySelector<HTMLElement>("[data-coast]") ?? true
    }
    if (task === null) return true
    return document.querySelector<HTMLElement>(`[data-menu-for="${task.id}"]`) ?? true
  }
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={css.backdrop} />
        <AlertDialog.Popup className={`${css.dialog} ${css.alert}`} finalFocus={finalFocus}>
          <AlertDialog.Title className={css.dialogTitle}>Remove “{task?.title}”?</AlertDialog.Title>
          <AlertDialog.Description className={css.dialogText}>
            The stone and the focus time spent on it are washed away for good.
          </AlertDialog.Description>
          <div className={css.actions}>
            <AlertDialog.Close className={css.secondary}>Keep it</AlertDialog.Close>
            <button
              type="button"
              className={css.danger}
              onClick={() => {
                if (task === null) return
                confirmed.current = true
                onConfirm(task)
              }}
            >
              Remove
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
