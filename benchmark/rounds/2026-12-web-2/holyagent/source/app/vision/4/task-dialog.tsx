"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import {
  IconAlertCircle,
  IconCheck,
  IconMinus,
  IconPlus,
  IconSelector,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { useRef, useState, type FormEvent } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  DURATION_CHOICES,
  SNAP_MIN,
  TAGS,
  TAG_LABELS,
  type Task,
  type TaskTag,
} from "../../_tide/data"
import { formatClock, formatDuration } from "../../_tide/time"
import { TagIcon, usePortalContainer } from "./parts"

import d from "./dialog.module.css"
import ui from "./ui.module.css"

export interface DialogState {
  readonly open: boolean
  readonly mode: "add" | "edit"
  readonly taskId: string | null
  /** Changes on every opening, so the form starts fresh each time. */
  readonly key: number
}

export interface TaskValues {
  readonly title: string
  readonly notes: string
  readonly tag: TaskTag
  readonly durationMin: number
  /** The start minute, or null to leave the task in the sticker tray. */
  readonly start: number | null
}

const TRAY_VALUE = "tray"

const START_ITEMS: readonly { readonly label: string; readonly value: string }[] = [
  { label: "Sticker tray, not on the rail yet", value: TRAY_VALUE },
  ...Array.from({ length: (DAY_END_MIN - DAY_START_MIN) / SNAP_MIN }, (_, index) => {
    const minute = DAY_START_MIN + index * SNAP_MIN
    return { label: formatClock(minute), value: String(minute) }
  }),
]

/** Where focus goes when a dialog closes: back to the task it was about, or to the add button. */
function returnTarget(taskId: string | null): HTMLElement | true {
  const selector = taskId === null ? "[data-add]" : `[data-task-main="${CSS.escape(taskId)}"]`
  const target = document.querySelector<HTMLElement>(selector)
  return target ?? true
}

interface TaskFormProps {
  readonly mode: "add" | "edit"
  readonly task: Task | null
  readonly onSave: (values: TaskValues) => void
  readonly onRemove: (taskId: string) => void
}

function TaskForm({ mode, task, onSave, onRemove }: TaskFormProps) {
  const container = usePortalContainer()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TaskTag>(task?.tag ?? "deep")
  const [duration, setDuration] = useState<number | null>(task?.durationMin ?? 30)
  const [startValue, setStartValue] = useState(
    task === null || task.start === null ? TRAY_VALUE : String(task.start),
  )
  const [error, setError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (title.trim() === "") {
      setError("Give the task a name so you can find it later.")
      titleRef.current?.focus()
      return
    }
    onSave({
      title,
      notes,
      tag,
      durationMin: Math.max(5, Math.round(duration ?? 30)),
      start: startValue === TRAY_VALUE ? null : Number(startValue),
    })
  }

  return (
    <form className={d.form} onSubmit={submit} noValidate>
      <div className={d.head}>
        <div>
          <Dialog.Title className={d.title}>
            {mode === "add" ? "New task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Description className={d.description}>
            {mode === "add"
              ? "Give it a time now, or leave it as a sticker in the tray."
              : "Change the details. Focus time already logged stays with the task."}
          </Dialog.Description>
        </div>
        <Dialog.Close className={`${ui.round} ${d.close}`} aria-label="Close without saving">
          <IconX size={22} stroke={2.75} aria-hidden="true" />
        </Dialog.Close>
      </div>

      <div className={d.body}>
        <Field.Root className={d.field} invalid={error !== null}>
          <Field.Label className={d.label}>Name</Field.Label>
          <Field.Control
            ref={titleRef}
            className={d.input}
            value={title}
            placeholder="What needs doing?"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={80}
            onChange={(event) => {
              setTitle(event.target.value)
              if (error !== null) setError(null)
            }}
          />
          <Field.Error className={d.error} match={error !== null}>
            <IconAlertCircle size={18} stroke={2.5} aria-hidden="true" />
            {error}
          </Field.Error>
        </Field.Root>

        <Field.Root className={d.field}>
          <Field.Label className={d.label}>Notes</Field.Label>
          <Field.Control
            className={`${d.input} ${d.textarea}`}
            render={<textarea rows={2} />}
            value={notes}
            placeholder="Optional"
            autoComplete="off"
            maxLength={200}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field.Root>

        <div className={d.field}>
          <span className={d.label} id="task-kind-label">
            Kind
          </span>
          <RadioGroup
            className={d.options}
            aria-labelledby="task-kind-label"
            value={tag}
            onValueChange={(value) => setTag(value as TaskTag)}
          >
            {TAGS.map((option) => (
              <Radio.Root key={option} value={option} data-tag={option} className={d.option}>
                <Radio.Indicator className={d.optionCheck}>
                  <IconCheck size={16} stroke={3.5} aria-hidden="true" />
                </Radio.Indicator>
                <TagIcon tag={option} />
                {TAG_LABELS[option]}
              </Radio.Root>
            ))}
          </RadioGroup>
        </div>

        <div className={d.field}>
          <span className={d.label} id="task-length-label">
            Length
          </span>
          <div className={d.lengthRow}>
            <NumberField.Root
              className={d.stepperRoot}
              value={duration}
              onValueChange={setDuration}
              min={5}
              max={480}
              step={5}
              largeStep={15}
              format={{ style: "unit", unit: "minute", unitDisplay: "short" }}
            >
              <NumberField.Group className={d.stepper}>
                <NumberField.Decrement
                  className={`${ui.round} ${ui.small}`}
                  aria-label="Shorter by 5 minutes"
                >
                  <IconMinus size={20} stroke={3} aria-hidden="true" />
                </NumberField.Decrement>
                <NumberField.Input
                  className={`${d.stepperInput} ${ui.pixel}`}
                  aria-labelledby="task-length-label"
                />
                <NumberField.Increment
                  className={`${ui.round} ${ui.small}`}
                  aria-label="Longer by 5 minutes"
                >
                  <IconPlus size={20} stroke={3} aria-hidden="true" />
                </NumberField.Increment>
              </NumberField.Group>
            </NumberField.Root>
            <RadioGroup
              className={d.quick}
              aria-label="Common lengths"
              value={duration}
              onValueChange={(value) => setDuration(Number(value))}
            >
              {DURATION_CHOICES.map((choice) => (
                <Radio.Root key={choice} value={choice} className={d.quickOption}>
                  {formatDuration(choice)}
                </Radio.Root>
              ))}
            </RadioGroup>
          </div>
        </div>

        <div className={d.field}>
          <span className={d.label} id="task-start-label">
            Starts at
          </span>
          <Select.Root
            items={START_ITEMS}
            value={startValue}
            onValueChange={(value) => {
              if (typeof value === "string") setStartValue(value)
            }}
          >
            <Select.Trigger className={ui.selectTrigger} aria-labelledby="task-start-label">
              <Select.Value />
              <Select.Icon>
                <IconSelector size={20} stroke={2.5} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal container={container}>
              <Select.Positioner
                sideOffset={8}
                alignItemWithTrigger={false}
                className={ui.selectPositioner}
              >
                <Select.Popup className={ui.selectPopup}>
                  <Select.List>
                    {START_ITEMS.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={ui.selectItem}>
                        <Select.ItemIndicator>
                          <IconCheck size={18} stroke={3} aria-hidden="true" />
                        </Select.ItemIndicator>
                        <Select.ItemText
                          className={item.value === TRAY_VALUE ? undefined : ui.pixel}
                        >
                          {item.label}
                        </Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      </div>

      <div className={d.footer}>
        {mode === "edit" && task !== null ? (
          <button
            type="button"
            className={`${ui.pill} ${ui.pillQuiet} ${d.remove}`}
            onClick={() => onRemove(task.id)}
          >
            <IconTrash size={20} stroke={2.5} aria-hidden="true" />
            Remove task
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className={`${ui.pill} ${ui.pillPrimary} ${d.save}`}>
          {mode === "add" ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

interface TaskDialogProps {
  readonly state: DialogState
  readonly task: Task | null
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (values: TaskValues) => void
  readonly onRemove: (taskId: string) => void
}

/** Adds or edits a task: a bottom sheet on phones, a centered card on wide screens. */
export function TaskDialog({ state, task, onOpenChange, onSave, onRemove }: TaskDialogProps) {
  const container = usePortalContainer()
  return (
    <Dialog.Root open={state.open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={d.backdrop} />
        <Dialog.Popup className={d.popup} finalFocus={() => returnTarget(state.taskId)}>
          <span className={d.handle} aria-hidden="true" />
          <TaskForm
            key={state.key}
            mode={state.mode}
            task={task}
            onSave={onSave}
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
  readonly onConfirm: () => void
}

/** Asks before a task goes away, since removing it also clears the focus logged on it. */
export function RemoveDialog({ open, task, onOpenChange, onConfirm }: RemoveDialogProps) {
  const container = usePortalContainer()
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={container}>
        <AlertDialog.Backdrop className={d.backdrop} />
        <AlertDialog.Popup
          className={`${d.popup} ${d.alert}`}
          finalFocus={() => returnTarget(null)}
        >
          <span className={d.handle} aria-hidden="true" />
          <div className={d.form}>
            <AlertDialog.Title className={d.title}>
              Remove {task === null ? "this task" : `“${task.title}”`}?
            </AlertDialog.Title>
            <AlertDialog.Description className={d.description}>
              It leaves your day, and the focus time logged on it goes too.
            </AlertDialog.Description>
            <div className={d.footer}>
              <AlertDialog.Close className={`${ui.pill}`}>Keep it</AlertDialog.Close>
              <button type="button" className={`${ui.pill} ${ui.pillDanger}`} onClick={onConfirm}>
                <IconTrash size={20} stroke={2.5} aria-hidden="true" />
                Remove
              </button>
            </div>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
