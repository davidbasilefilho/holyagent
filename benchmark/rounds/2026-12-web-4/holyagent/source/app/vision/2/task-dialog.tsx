"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector, IconX } from "@tabler/icons-react"
import { useEffect, useRef, useState, type FormEvent } from "react"

import { DAY_END, DAY_START, TASK_KINDS, type Task, type TaskKind } from "../../tide/data"
import { formatClockPadded } from "../../tide/time"
import { KIND_LABELS, cx } from "./format"

import styles from "./departures.module.css"
import overlay from "./overlays.module.css"

export interface TaskDraft {
  readonly title: string
  readonly minutes: number
  readonly kind: TaskKind
  readonly start: number | null
  readonly note: string
}

const PLATFORM = "platform"

const DEPARTURES = [
  { value: PLATFORM, label: "Awaiting platform" },
  ...Array.from({ length: (DAY_END - DAY_START) / 15 }, (_, index) => {
    const minutes = DAY_START + index * 15
    return { value: String(minutes), label: formatClockPadded(minutes) }
  }),
]

const KINDS = TASK_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))

interface TaskDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** The task being edited, or null to add one. */
  readonly task: Task | null
  readonly onSave: (draft: TaskDraft) => void
}

/** Adding or editing a task: name, length, kind, departure and a note. */
export function TaskDialog({ open, onOpenChange, task, onSave }: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup className={cx(styles.theme, overlay.dialog)}>
          <Dialog.Title className={overlay.title}>
            {task === null ? "Add task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Description className={overlay.description}>
            {task === null
              ? "Give it a departure, or leave it on the awaiting platform to place later."
              : "Changes show on the board as soon as you save."}
          </Dialog.Description>
          {/* Keyed so each opening starts from the task's current values. */}
          <TaskForm key={task?.id ?? "new"} task={task} onSave={onSave} />
          <Dialog.Close className={overlay.close} aria-label="Close">
            <IconX aria-hidden="true" size={20} stroke={2} />
          </Dialog.Close>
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
  readonly onSave: (draft: TaskDraft) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "deep")
  const [start, setStart] = useState(task?.start == null ? PLATFORM : String(task.start))
  const [note, setNote] = useState(task?.note ?? "")
  const [missingTitle, setMissingTitle] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (title.trim() === "") {
      setMissingTitle(true)
      titleInput.current?.focus()
      return
    }
    onSave({
      title: title.trim(),
      minutes: minutes ?? 30,
      kind,
      start: start === PLATFORM ? null : Number(start),
      note: note.trim(),
    })
  }

  return (
    <form className={overlay.form} onSubmit={submit} noValidate>
      <Field.Root className={overlay.field} invalid={missingTitle}>
        <Field.Label className={overlay.label}>Task</Field.Label>
        <Field.Control
          ref={titleInput}
          className={overlay.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            if (value.trim() !== "") setMissingTitle(false)
          }}
          autoComplete="off"
          placeholder="What has to happen"
          required
        />
        {missingTitle ? (
          <Field.Error className={overlay.error} match>
            Name the task so it can go on the board.
          </Field.Error>
        ) : null}
      </Field.Root>

      <div className={overlay.pair}>
        <Field.Root className={overlay.field}>
          <NumberField.Root
            value={minutes}
            onValueChange={setMinutes}
            min={5}
            max={480}
            step={5}
            largeStep={30}
            locale="en-GB"
          >
            <Field.Label className={overlay.label}>Length in minutes</Field.Label>
            <NumberField.Group className={overlay.stepper}>
              <NumberField.Decrement className={overlay.step} aria-label="Five minutes shorter">
                <IconMinus aria-hidden="true" size={18} stroke={2.5} />
              </NumberField.Decrement>
              <NumberField.Input className={cx(overlay.input, overlay.number)} />
              <NumberField.Increment className={overlay.step} aria-label="Five minutes longer">
                <IconPlus aria-hidden="true" size={18} stroke={2.5} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={overlay.field}>
          <Select.Root
            items={KINDS}
            value={kind}
            onValueChange={(value) => {
              if (value !== null) setKind(value)
            }}
          >
            <Select.Label className={overlay.label}>Kind</Select.Label>
            <Choice items={KINDS} />
          </Select.Root>
        </Field.Root>
      </div>

      <Field.Root className={overlay.field}>
        <Select.Root
          items={DEPARTURES}
          value={start}
          onValueChange={(value) => {
            if (value !== null) setStart(value)
          }}
        >
          <Select.Label className={overlay.label}>Departure</Select.Label>
          <Choice items={DEPARTURES} />
        </Select.Root>
      </Field.Root>

      <Field.Root className={overlay.field}>
        <Field.Label className={overlay.label}>Note</Field.Label>
        <Field.Control
          className={overlay.input}
          value={note}
          onValueChange={setNote}
          autoComplete="off"
          placeholder="Optional"
        />
      </Field.Root>

      <div className={overlay.actions}>
        <Dialog.Close className={overlay.button}>Cancel</Dialog.Close>
        <button type="submit" className={cx(overlay.button, overlay.primary)}>
          {task === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

/** A Select trigger and its list, styled for the board. */
function Choice<Value extends string>({
  items,
}: {
  readonly items: readonly { readonly value: Value; readonly label: string }[]
}) {
  return (
    <>
      <Select.Trigger className={overlay.select}>
        <Select.Value className={overlay.selectValue} />
        <Select.Icon className={overlay.selectIcon}>
          <IconSelector aria-hidden="true" size={18} stroke={2} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className={overlay.positioner} sideOffset={4}>
          <Select.Popup className={cx(styles.theme, overlay.selectPopup)}>
            <Select.List className={overlay.selectList}>
              {items.map((item) => (
                <Select.Item key={item.value} value={item.value} className={overlay.option}>
                  <Select.ItemIndicator className={overlay.optionMark}>
                    <IconCheck aria-hidden="true" size={16} stroke={2.5} />
                  </Select.ItemIndicator>
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </>
  )
}

interface RemoveDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly task: Task | null
  readonly onConfirm: (id: string) => void
}

/** Confirms a removal, the one destructive action. */
export function RemoveDialog({ open, onOpenChange, task, onConfirm }: RemoveDialogProps) {
  const confirmed = useRef(false)
  // The dialog is opened from state, so `onOpenChange` never sees it open: reset here, or a
  // removal confirmed once would make every later cancel skip returning focus.
  useEffect(() => {
    if (open) confirmed.current = false
  }, [open])
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={overlay.backdrop} />
        <AlertDialog.Popup
          className={cx(styles.theme, overlay.dialog, overlay.alert)}
          finalFocus={() => !confirmed.current}
        >
          <AlertDialog.Title className={overlay.title}>Remove this task?</AlertDialog.Title>
          <AlertDialog.Description className={overlay.description}>
            <span className={overlay.quoted}>{task?.title ?? ""}</span> comes off the board and the
            platform for good. Its focus time goes with it.
          </AlertDialog.Description>
          <div className={overlay.actions}>
            <AlertDialog.Close className={overlay.button}>Keep it</AlertDialog.Close>
            <button
              type="button"
              className={cx(overlay.button, overlay.danger)}
              onClick={() => {
                if (task === null) return
                confirmed.current = true
                onConfirm(task.id)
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
