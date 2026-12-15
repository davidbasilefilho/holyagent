"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Switch } from "@base-ui/react/switch"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useState } from "react"

import {
  DAY_END,
  DAY_START,
  DURATION_CHOICES,
  TAGS,
  findFreeSlot,
  formatDurationShort,
  minuteOfDay,
  type TagId,
  type Task,
  type TaskInput,
} from "../../../lib/tide"
import { TAG_COLOR } from "./geometry"
import styles from "./orbit.module.css"

const pad = (n: number) => String(n).padStart(2, "0")
const toTimeValue = (minute: number) => `${pad(Math.floor(minute / 60) % 24)}:${pad(Math.round(minute) % 60)}`
function fromTimeValue(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export interface TaskDialogProps {
  readonly open: boolean
  /** Changes every time the dialog opens, so the form starts fresh. */
  readonly formKey: number
  /** The task being edited, or `undefined` to add a new one. */
  readonly task: Task | undefined
  readonly allTasks: readonly Task[]
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (input: Required<TaskInput>) => void
  readonly onRemove?: () => void
}

export function TaskDialog({
  open,
  formKey,
  task,
  allTasks,
  onOpenChange,
  onSave,
  onRemove,
}: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.dialog}>
          <TaskForm
            key={formKey}
            task={task}
            allTasks={allTasks}
            onSave={onSave}
            onRemove={onRemove}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  allTasks,
  onSave,
  onRemove,
}: Pick<TaskDialogProps, "task" | "allTasks" | "onSave" | "onRemove">) {
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.durationMin ?? 30)
  const [onDial, setOnDial] = useState(task ? task.startMin !== null : false)
  const [time, setTime] = useState(() =>
    toTimeValue(
      task?.startMin ??
        findFreeSlot(allTasks, task?.durationMin ?? 30, Math.max(DAY_START, minuteOfDay(Date.now())), task?.id),
    ),
  )
  const [error, setError] = useState("")
  const durations: readonly number[] = DURATION_CHOICES.includes(duration as (typeof DURATION_CHOICES)[number])
    ? DURATION_CHOICES
    : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) {
      setError("Give the task a name.")
      return
    }
    const start = onDial ? fromTimeValue(time) : null
    if (onDial && (start === null || start < DAY_START || start + duration > DAY_END)) {
      setError("Pick a time between 06:00 and midnight that leaves room for the task.")
      return
    }
    onSave({ title: title.trim(), notes: notes.trim(), tag, durationMin: duration, startMin: start })
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      <div className={styles.dialogHead}>
        <Dialog.Title className={styles.dialogTitle}>{task ? "Edit task" : "New task"}</Dialog.Title>
        <Dialog.Close className={styles.iconButton} aria-label="Close">
          <IconX size={18} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Description className={styles.dialogDescription}>
        {task ? "Change what it is, how long it takes and where it sits on the dial." : "Name it, size it, and choose whether it goes on the dial now."}
      </Dialog.Description>

      <div className={styles.field}>
        <label htmlFor={`${id}-title`} className={styles.label}>
          Title
        </label>
        <input
          id={`${id}-title`}
          className={styles.input}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setError("")
          }}
          autoComplete="off"
          aria-invalid={error !== "" && !title.trim()}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-notes`} className={styles.label}>
          Notes
        </label>
        <textarea
          id={`${id}-notes`}
          className={styles.textarea}
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <span id={`${id}-tag`} className={styles.label}>
          Kind
        </span>
        <ToggleGroup
          aria-labelledby={`${id}-tag`}
          className={styles.chips}
          value={[tag]}
          onValueChange={(value) => {
            const next = value[0]
            if (next) setTag(next as TagId)
          }}
        >
          {TAGS.map((item) => (
            <Toggle key={item.id} value={item.id} className={styles.chip}>
              <span className={styles.dot} style={{ background: TAG_COLOR[item.id] }} aria-hidden="true" />
              {item.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={styles.field}>
        <span id={`${id}-duration`} className={styles.label}>
          Duration
        </span>
        <ToggleGroup
          aria-labelledby={`${id}-duration`}
          className={styles.chips}
          value={[String(duration)]}
          onValueChange={(value) => {
            const next = value[0]
            if (next) setDuration(Number(next))
          }}
        >
          {durations.map((minutes) => (
            <Toggle key={minutes} value={String(minutes)} className={styles.chip} aria-label={`${minutes} minutes`}>
              {formatDurationShort(minutes)}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={styles.fieldRow}>
        <label className={styles.switchLabel} htmlFor={`${id}-ondial`}>
          <Switch.Root
            id={`${id}-ondial`}
            className={styles.switch}
            checked={onDial}
            onCheckedChange={(checked) => {
              setOnDial(checked)
              setError("")
            }}
          >
            <Switch.Thumb className={styles.switchThumb} />
          </Switch.Root>
          Place on the dial
        </label>
        <label htmlFor={`${id}-time`} className={styles.timeLabel} data-disabled={!onDial || undefined}>
          <span>Starts at</span>
          <input
            id={`${id}-time`}
            type="time"
            step={300}
            min="06:00"
            className={styles.timeInput}
            value={time}
            disabled={!onDial}
            onChange={(e) => {
              setTime(e.target.value)
              setError("")
            }}
          />
        </label>
      </div>

      <p id={`${id}-error`} className={styles.formError} role="alert">
        {error}
      </p>

      <div className={styles.dialogActions}>
        {task && onRemove && (
          <button type="button" className={styles.ghostDanger} onClick={onRemove}>
            Remove
          </button>
        )}
        <span className={styles.spacer} />
        <Dialog.Close className={styles.ghostButton}>Cancel</Dialog.Close>
        <button type="submit" className={styles.primaryButton}>
          {task ? "Save" : "Add task"}
        </button>
      </div>
    </form>
  )
}
