"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconPlayerPlayFilled, IconTrash, IconX } from "@tabler/icons-react"
import { type FormEvent, useId, useState } from "react"

import {
  DAY_END,
  DAY_START,
  DURATION_CHOICES,
  TAGS,
  type TagId,
  type Task,
  findFreeSlot,
  minuteOfDay,
  snapStart,
  useTide,
} from "../../../lib/tide"
import s from "./poster.module.css"
import { TAG_CLASS, cx, pad2 } from "./shared"

export type Editing = { readonly mode: "new" } | { readonly mode: "edit"; readonly id: string } | null

interface EditorProps {
  readonly editing: Editing
  readonly onClose: () => void
  readonly onRemove: (task: Task) => void
}

/** The task sheet: a hard black slab for adding and editing a task. */
export function Editor({ editing, onClose, onRemove }: EditorProps) {
  const tide = useTide()
  const task = editing?.mode === "edit" ? tide.getTask(editing.id) : undefined
  const open = editing !== null && (editing.mode === "new" || task !== undefined)

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={s.sheet}>
          {open ? (
            <EditorForm
              key={task?.id ?? "new"}
              task={task}
              onClose={onClose}
              onRemove={(t) => {
                onClose()
                onRemove(t)
              }}
            />
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const toTime = (minute: number) => `${pad2(Math.floor(minute / 60))}:${pad2(Math.round(minute % 60))}`
const fromTime = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function EditorForm({
  task,
  onClose,
  onRemove,
}: {
  readonly task: Task | undefined
  readonly onClose: () => void
  readonly onRemove: (task: Task) => void
}) {
  const tide = useTide()
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState(task?.durationMin ?? 30)
  const [onTimeline, setOnTimeline] = useState(task ? task.startMin !== null : false)
  const [time, setTime] = useState(() =>
    toTime(task?.startMin ?? findFreeSlot(tide.tasks, task?.durationMin ?? 30, Math.max(DAY_START, minuteOfDay(Date.now())), task?.id)),
  )
  const durations: readonly number[] = DURATION_CHOICES.includes(duration as (typeof DURATION_CHOICES)[number])
    ? DURATION_CHOICES
    : [...DURATION_CHOICES, duration].toSorted((a, b) => a - b)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = fromTime(time)
    const startMin = onTimeline && parsed !== null ? snapStart(parsed, duration, 5) : null
    if (task) {
      tide.updateTask(task.id, { title, notes, tag, durationMin: duration, startMin })
      tide.announce(`${title.trim() || "Task"} saved.`)
    } else {
      tide.addTask({ title, notes, tag, durationMin: duration, startMin })
      tide.announce(`${title.trim() || "Untitled task"} added${startMin === null ? " to the stack" : ""}.`)
    }
    onClose()
  }

  return (
    <form onSubmit={submit} className={s.sheetForm}>
      <div className={s.sheetHead}>
        <Dialog.Title className={s.sheetTitle}>{task ? "Edit task" : "New task"}</Dialog.Title>
        <Dialog.Close className={s.sheetClose} aria-label="Close">
          <IconX size={22} stroke={3} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Description className={s.srOnly}>
        Set the title, notes, kind, length and start time of the task.
      </Dialog.Description>

      <label className={s.field} htmlFor={`${id}-title`}>
        <span className={s.fieldLabel}>Title</span>
        <input
          id={`${id}-title`}
          className={s.input}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs doing"
          required
          autoComplete="off"
        />
      </label>

      <label className={s.field} htmlFor={`${id}-notes`}>
        <span className={s.fieldLabel}>Notes</span>
        <textarea
          id={`${id}-notes`}
          className={cx(s.input, s.textarea)}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </label>

      <fieldset className={s.fieldset}>
        <legend className={s.fieldLabel}>Kind</legend>
        <ToggleGroup
          className={s.chips}
          value={[tag]}
          onValueChange={(value) => {
            const next = value[0] as TagId | undefined
            if (next) setTag(next)
          }}
          aria-label="Kind"
        >
          {TAGS.map((t) => (
            <Toggle key={t.id} value={t.id} className={cx(s.chip, s.chipTag)}>
              <span className={cx(s.swatch, TAG_CLASS[t.id])} aria-hidden="true" />
              {t.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </fieldset>

      <fieldset className={s.fieldset}>
        <legend className={s.fieldLabel}>Length</legend>
        <ToggleGroup
          className={s.chips}
          value={[String(duration)]}
          onValueChange={(value) => {
            const next = Number(value[0])
            if (next) setDuration(next)
          }}
          aria-label="Length in minutes"
        >
          {durations.map((d) => (
            <Toggle key={d} value={String(d)} className={s.chip} aria-label={`${d} minutes`}>
              {d < 60 ? `${d}m` : d % 60 === 0 ? `${d / 60}h` : `${Math.floor(d / 60)}h${d % 60}`}
            </Toggle>
          ))}
        </ToggleGroup>
      </fieldset>

      <div className={s.timeRow}>
        <Checkbox.Root className={s.checkLabel} checked={onTimeline} onCheckedChange={setOnTimeline}>
          <span className={cx(s.check, s.checkInverse)} aria-hidden="true">
            <Checkbox.Indicator className={s.checkMark}>
              <IconCheck size={14} stroke={3.5} />
            </Checkbox.Indicator>
          </span>
          On the timeline
        </Checkbox.Root>
        <label className={cx(s.field, s.timeField)} htmlFor={`${id}-time`}>
          <span className={s.fieldLabel}>Starts</span>
          <input
            id={`${id}-time`}
            type="time"
            className={s.input}
            value={time}
            min={toTime(DAY_START)}
            max={toTime(DAY_END - 15)}
            step={300}
            disabled={!onTimeline}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
      </div>

      {task ? (
        <div className={s.sheetActions}>
          {!task.done ? (
            <button
              type="button"
              className={s.sheetAction}
              onClick={() => {
                tide.startFocus(task.id)
                tide.announce(`Focus started on ${task.title}.`)
                onClose()
              }}
            >
              <IconPlayerPlayFilled size={16} aria-hidden="true" /> Focus
            </button>
          ) : null}
          <button
            type="button"
            className={s.sheetAction}
            onClick={() => {
              tide.toggleDone(task.id)
              tide.announce(`${task.title} marked ${task.done ? "not done" : "done"}.`)
              onClose()
            }}
          >
            <IconCheck size={16} stroke={3} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
          </button>
          <button type="button" className={cx(s.sheetAction, s.sheetDanger)} onClick={() => onRemove(task)}>
            <IconTrash size={16} stroke={2.5} aria-hidden="true" /> Delete
          </button>
        </div>
      ) : null}

      <div className={s.sheetFoot}>
        <Dialog.Close className={s.btnGhost} type="button">
          Cancel
        </Dialog.Close>
        <button type="submit" className={s.btnPrimary}>
          {task ? "Save" : "Add task"}
        </button>
      </div>
    </form>
  )
}
