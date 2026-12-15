"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { NumberField } from "@base-ui/react/number-field"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconMinus, IconPlus, IconTrash, IconX } from "@tabler/icons-react"
import { type FormEvent, type RefObject, useId, useRef, useState } from "react"

import {
  clamp,
  DAY_END,
  DAY_START,
  findFreeSlot,
  formatClock,
  minuteOfDay,
  TAGS,
  type TagId,
  type Task,
  useTide,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { fromTimeValue, TAG_CODE, tagVar, toTimeValue } from "./signal-lib"

export type EditorTarget = { readonly mode: "add" } | { readonly mode: "edit"; readonly id: string }

interface EditorProps {
  readonly target: EditorTarget | null
  readonly open: boolean
  /** Changes on every opening so the form starts fresh. */
  readonly session: number
  readonly onOpenChange: (open: boolean) => void
  readonly onPurge: (id: string) => void
  readonly onCreated: (id: string) => void
}

/** Adds or edits a task in a dialog styled as a pull-out panel. */
export function Editor({ target, open, session, onOpenChange, onPurge, onCreated }: EditorProps) {
  const tide = useTide()
  const task = target?.mode === "edit" ? tide.getTask(target.id) : undefined
  const ready = target?.mode === "add" || task !== undefined
  const titleRef = useRef<HTMLInputElement>(null)

  return (
    <Dialog.Root open={open && ready} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.dialog} initialFocus={titleRef}>
          {ready && target ? (
            <EditorForm
              key={session}
              titleRef={titleRef}
              task={task}
              onDone={() => onOpenChange(false)}
              onPurge={onPurge}
              onCreated={onCreated}
            />
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function EditorForm({
  titleRef,
  task,
  onDone,
  onPurge,
  onCreated,
}: {
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly task: Task | undefined
  readonly onDone: () => void
  readonly onPurge: (id: string) => void
  readonly onCreated: (id: string) => void
}) {
  const tide = useTide()
  const [title, setTitle] = useState(task?.title ?? "")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [tag, setTag] = useState<TagId>(task?.tag ?? "deep")
  const [duration, setDuration] = useState<number | null>(task?.durationMin ?? 30)
  const [onTrack, setOnTrack] = useState(task ? task.startMin !== null : false)
  const [time, setTime] = useState(() =>
    toTimeValue(
      task?.startMin ??
        findFreeSlot(tide.tasks, task?.durationMin ?? 30, Math.max(DAY_START, minuteOfDay(Date.now())), task?.id),
    ),
  )
  const [done, setDone] = useState(task?.done ?? false)
  const [error, setError] = useState("")
  const ids = {
    title: useId(),
    notes: useId(),
    time: useId(),
    duration: useId(),
    error: useId(),
    track: useId(),
    done: useId(),
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) {
      setError("A task needs a name.")
      return
    }
    const durationMin = clamp(duration ?? 30, 5, 480)
    const parsed = fromTimeValue(time)
    const startMin =
      onTrack && parsed !== null ? clamp(parsed, DAY_START, DAY_END - durationMin) : null
    if (task) {
      tide.updateTask(task.id, { title, notes, tag, durationMin, startMin })
      if (done !== task.done) tide.toggleDone(task.id)
      tide.announce(`Saved ${title.trim()}.`)
    } else {
      const id = tide.addTask({ title, notes, tag, durationMin, startMin })
      onCreated(id)
      tide.announce(
        `Added ${title.trim()}${startMin !== null ? ` at ${formatClock(startMin, "24h")}` : " to the queue"}.`,
      )
    }
    onDone()
  }

  return (
    <form onSubmit={save} className={styles.dialogForm} noValidate>
      <div className={styles.dialogHead}>
        <Dialog.Title className={styles.dialogTitle}>{task ? "Edit task" : "New task"}</Dialog.Title>
        <span className={styles.dialogId} aria-hidden="true">
          {task ? task.id.toUpperCase().slice(0, 14) : "CH-NEW"}
        </span>
        <Dialog.Close className={styles.iconKey} aria-label="Close">
          <IconX size={14} aria-hidden="true" />
        </Dialog.Close>
      </div>
      <Dialog.Description className={styles.srOnly}>
        Set the name, notes, tag, duration and start time of the task.
      </Dialog.Description>

      <div className={styles.field}>
        <label htmlFor={ids.title} className={styles.fieldLabel}>
          Name
        </label>
        <input
          ref={titleRef}
          id={ids.title}
          className={styles.input}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setError("")
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          autoComplete="off"
        />
        {error ? (
          <p id={ids.error} className={styles.fieldError}>
            {error}
          </p>
        ) : null}
      </div>

      <div className={styles.field}>
        <label htmlFor={ids.notes} className={styles.fieldLabel}>
          Notes
        </label>
        <textarea
          id={ids.notes}
          className={styles.textarea}
          value={notes}
          rows={2}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel} id={`${ids.title}-tag`}>
          Tag
        </span>
        <ToggleGroup
          className={styles.seg}
          value={[tag]}
          onValueChange={(value) => {
            const next = value[0]
            if (next) setTag(next as TagId)
          }}
          aria-labelledby={`${ids.title}-tag`}
        >
          {TAGS.map((t) => (
            <Toggle key={t.id} value={t.id} className={styles.segItem} style={tagVar(t.id)} aria-label={t.label}>
              {TAG_CODE[t.id]}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label htmlFor={ids.duration} className={styles.fieldLabel}>
            Minutes
          </label>
          <NumberField.Root
            value={duration}
            onValueChange={(value) => setDuration(value)}
            min={5}
            max={480}
            step={5}
            largeStep={30}
          >
            <NumberField.Group className={styles.stepper}>
              <NumberField.Decrement className={styles.stepKey} aria-label="Five minutes less">
                <IconMinus size={14} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input id={ids.duration} className={styles.stepInput} />
              <NumberField.Increment className={styles.stepKey} aria-label="Five minutes more">
                <IconPlus size={14} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </div>
        <div className={styles.field}>
          <label htmlFor={ids.time} className={styles.fieldLabel}>
            Start
          </label>
          <input
            id={ids.time}
            type="time"
            className={styles.input}
            value={time}
            min="06:00"
            max="23:55"
            step={300}
            disabled={!onTrack}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
      </div>

      <div className={styles.checkRow}>
        <div className={styles.checkLabel}>
          <Checkbox.Root
            id={ids.track}
            className={styles.check}
            checked={onTrack}
            onCheckedChange={(c) => setOnTrack(c)}
          >
            <Checkbox.Indicator className={styles.checkMark}>
              <IconCheck size={12} stroke={3} aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <label htmlFor={ids.track}>On the track</label>
        </div>
        {task ? (
          <div className={styles.checkLabel}>
            <Checkbox.Root
              id={ids.done}
              className={styles.check}
              checked={done}
              onCheckedChange={(c) => setDone(c)}
            >
              <Checkbox.Indicator className={styles.checkMark}>
                <IconCheck size={12} stroke={3} aria-hidden="true" />
              </Checkbox.Indicator>
            </Checkbox.Root>
            <label htmlFor={ids.done}>Done</label>
          </div>
        ) : null}
      </div>

      <div className={styles.dialogFoot}>
        {task ? (
          <button type="button" className={styles.keyFlat} data-tone="danger" onClick={() => onPurge(task.id)}>
            <IconTrash size={14} aria-hidden="true" /> Delete
          </button>
        ) : (
          <span />
        )}
        <div className={styles.dialogFootRight}>
          <Dialog.Close className={styles.keyFlat}>Cancel</Dialog.Close>
          <button type="submit" className={styles.key} data-tone="amber">
            <IconCheck size={16} aria-hidden="true" /> {task ? "Save" : "Add"}
          </button>
        </div>
      </div>
    </form>
  )
}

/** Confirms deleting a task. */
export function PurgeDialog({
  task,
  onClose,
  onConfirm,
}: {
  readonly task: Task | undefined
  readonly onClose: () => void
  readonly onConfirm: () => void
}) {
  return (
    <AlertDialog.Root
      open={task !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup className={`${styles.dialog} ${styles.alert}`}>
          <AlertDialog.Title className={styles.dialogTitle}>Delete task?</AlertDialog.Title>
          <AlertDialog.Description className={styles.alertText}>
            “{task?.title}” and its focus log will be erased from today.
          </AlertDialog.Description>
          <div className={styles.dialogFoot}>
            <span />
            <div className={styles.dialogFootRight}>
              <AlertDialog.Close className={styles.keyFlat}>Keep</AlertDialog.Close>
              <button type="button" className={styles.key} data-tone="danger" onClick={onConfirm}>
                <IconTrash size={16} aria-hidden="true" /> Delete
              </button>
            </div>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
