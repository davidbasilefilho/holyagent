"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconTrash, IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useState } from "react"

import {
  DAY_END,
  DAY_START,
  DURATION_CHOICES,
  TAGS,
  type TagId,
  type Task,
  formatClock,
  formatDurationShort,
  useTide,
} from "../../../lib/tide"

import s from "./shoreline.module.css"

export interface EditorState {
  readonly open: boolean
  readonly taskId: string | null
  readonly start: number | null
  /** Bumped on every opening so the form starts fresh. */
  readonly version: number
}

const pad = (n: number) => String(n).padStart(2, "0")
const toTimeValue = (minute: number) => `${pad(Math.floor(minute / 60) % 24)}:${pad(minute % 60)}`
function fromTimeValue(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** The sheet for adding or editing a task. */
export function TaskDialog({
  editor,
  onOpenChange,
  onRemove,
}: {
  readonly editor: EditorState
  readonly onOpenChange: (open: boolean) => void
  readonly onRemove: (id: string) => void
}) {
  const tide = useTide()
  const task = editor.taskId ? tide.getTask(editor.taskId) : undefined

  return (
    <Dialog.Root open={editor.open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={s.dialogBackdrop} />
        <Dialog.Popup className={s.dialogPopup}>
          <TaskForm
            key={editor.version}
            task={task}
            start={editor.start}
            onDone={() => onOpenChange(false)}
            onRemove={(id) => {
              onOpenChange(false)
              onRemove(id)
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  start,
  onDone,
  onRemove,
}: {
  readonly task: Task | undefined
  readonly start: number | null
  readonly onDone: () => void
  readonly onRemove: (id: string) => void
}) {
  const tide = useTide()
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.durationMin ?? 30)
  const initialStart = task ? task.startMin : start
  const [when, setWhen] = useState<"pool" | "time">(initialStart === null ? "pool" : "time")
  const [time, setTime] = useState(toTimeValue(initialStart ?? 9 * 60))
  const [error, setError] = useState("")

  const durations: number[] = [...DURATION_CHOICES]
  if (!durations.includes(duration)) durations.push(duration)
  durations.sort((a, b) => a - b)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) {
      setError("Give the task a name first.")
      return
    }
    const startMin = when === "time" ? fromTimeValue(time) : null
    if (when === "time" && (startMin === null || startMin < DAY_START || startMin >= DAY_END)) {
      setError("Pick a time between 6:00 AM and midnight.")
      return
    }
    if (task) {
      tide.updateTask(task.id, { title, notes, tag, durationMin: duration })
      if (startMin === null) {
        if (task.startMin !== null) tide.unscheduleTask(task.id)
      } else {
        tide.scheduleTask(task.id, startMin)
      }
      tide.announce(`Saved ${title.trim()}.`)
    } else {
      tide.addTask({ title, notes, tag, durationMin: duration, startMin })
      tide.announce(
        startMin === null
          ? `Added ${title.trim()} to the tide pool.`
          : `Added ${title.trim()} at ${formatClock(startMin)}.`,
      )
    }
    onDone()
  }

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <div className={s.formHead}>
        <Dialog.Title className={s.formTitle}>{task ? "Edit task" : "Something new"}</Dialog.Title>
        <Dialog.Close className={s.iconButton} aria-label="Close">
          <IconX size={20} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Description className={s.formLead}>
        {task
          ? "Change anything, then save."
          : "Name it, size it, and choose open water or the tide pool."}
      </Dialog.Description>

      <label className={s.field}>
        <span className={s.fieldLabel}>Task</span>
        <input
          className={s.input}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setError("")
          }}
          placeholder="e.g. Draft the newsletter"
          aria-invalid={error !== "" && !title.trim()}
          aria-describedby={error ? `${id}-error` : undefined}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet exists to type a task
          autoFocus
        />
      </label>

      <label className={s.field}>
        <span className={s.fieldLabel}>Notes</span>
        <textarea
          className={s.input}
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional"
        />
      </label>

      <div className={s.field}>
        <span className={s.fieldLabel} id={`${id}-tag`}>
          Kind
        </span>
        <ToggleGroup
          className={s.chips}
          aria-labelledby={`${id}-tag`}
          value={[tag]}
          onValueChange={(value) => {
            const next = value[0]
            if (next) setTag(next as TagId)
          }}
        >
          {TAGS.map((t) => (
            <Toggle key={t.id} value={t.id} className={s.chip} data-tag={t.id}>
              <span className={s.chipDot} aria-hidden="true" />
              {t.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={s.field}>
        <span className={s.fieldLabel} id={`${id}-dur`}>
          How long
        </span>
        <ToggleGroup
          className={s.chips}
          aria-labelledby={`${id}-dur`}
          value={[String(duration)]}
          onValueChange={(value) => {
            const next = value[0]
            if (next) setDuration(Number(next))
          }}
        >
          {durations.map((d) => (
            <Toggle key={d} value={String(d)} className={s.pill}>
              {formatDurationShort(d)}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={s.field}>
        <span className={s.fieldLabel} id={`${id}-when`}>
          When
        </span>
        <div className={s.whenRow}>
          <ToggleGroup
            className={s.chips}
            aria-labelledby={`${id}-when`}
            value={[when]}
            onValueChange={(value) => {
              const next = value[0]
              if (next === "pool" || next === "time") setWhen(next)
              setError("")
            }}
          >
            <Toggle value="pool" className={s.pill}>
              Tide pool
            </Toggle>
            <Toggle value="time" className={s.pill}>
              At a time
            </Toggle>
          </ToggleGroup>
          {when === "time" && (
            <input
              className={`${s.input} ${s.timeInput}`}
              type="time"
              step={900}
              min="06:00"
              max="23:45"
              value={time}
              onChange={(e) => {
                setTime(e.target.value)
                setError("")
              }}
              aria-label="Start time"
            />
          )}
        </div>
      </div>

      <p className={s.formError} id={`${id}-error`} aria-live="polite">
        {error}
      </p>

      <div className={s.formActions}>
        {task && (
          <button type="button" className={s.ghostDanger} onClick={() => onRemove(task.id)}>
            <IconTrash size={18} aria-hidden="true" /> Remove
          </button>
        )}
        <Dialog.Close className={s.secondaryButton}>Cancel</Dialog.Close>
        <button type="submit" className={s.primaryButton}>
          {task ? "Save" : "Add task"}
        </button>
      </div>
    </form>
  )
}
