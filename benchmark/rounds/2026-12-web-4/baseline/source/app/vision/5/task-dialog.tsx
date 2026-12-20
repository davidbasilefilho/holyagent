"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import { useState, type FormEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { MAX_DURATION, MIN_DURATION, QUARTER, type Task } from "../../../lib/tide/data"
import { nearestFreeStart, overlaps, snapDuration, snapStart, tide } from "../../../lib/tide/store"
import styles from "./dialog.module.css"
import { clock, lengthWords, span } from "./words"

export interface DialogState {
  readonly open: boolean
  /** The line being revised as it was when the slip opened, or undefined for a new line. */
  readonly task: Task | undefined
  /** Bumped on every opening, so the slip starts fresh each time. */
  readonly serial: number
}

export interface TaskDialogProps {
  readonly dialog: DialogState
  readonly tasks: readonly Task[]
  readonly className: string
  readonly onClose: () => void
}

/** The slip of paper for writing a new line or revising one. */
export function TaskDialog({ dialog, tasks, className, onClose }: TaskDialogProps) {
  return (
    <Dialog.Root
      open={dialog.open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${className} ${styles.popup}`}>
          <Slip key={dialog.serial} task={dialog.task} tasks={tasks} onClose={onClose} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function Slip({
  task,
  tasks,
  onClose,
}: {
  readonly task: Task | undefined
  readonly tasks: readonly Task[]
  readonly onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [duration, setDuration] = useState<number | null>(task?.duration ?? 30)
  const [time, setTime] = useState(task?.start == null ? "" : clock(task.start))
  const [missing, setMissing] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = title.trim()
    if (!name) {
      setMissing(true)
      return
    }
    const length = snapDuration(duration ?? 30)
    const wanted = parseTime(time)
    let start: number | null = wanted === null ? null : snapStart(wanted, length)
    let shifted = false
    if (start !== null && overlaps(tasks, start, length, task?.id)) {
      const free = nearestFreeStart(tasks, length, start, task?.id)
      shifted = free !== start
      start = free
    }
    const where =
      start === null
        ? "at the foot of the page"
        : `${shifted ? "at the nearest free time, " : ""}${span(start, length)}`
    if (!task) {
      tide.addTask({ title: name, duration: length, start })
      announce(`${name} written ${where}.`)
    } else {
      if (start === null && task.start !== null) {
        tide.unschedule(task.id)
        tide.editTask(task.id, { title: name, duration: length })
      } else {
        tide.editTask(task.id, { title: name, duration: length, start })
      }
      announce(`${name} revised, ${where}.`)
    }
    onClose()
  }

  function remove() {
    if (!task) return
    tide.removeTask(task.id)
    announce(`${task.title} struck out of the day.`)
    onClose()
  }

  function toFoot() {
    if (!task) return
    tide.unschedule(task.id)
    announce(`${task.title} returned to the foot of the page.`)
    onClose()
  }

  function begin() {
    if (!task) return
    if (task.start === null) {
      const now = new Date()
      const quarter = Math.floor((now.getHours() * 60 + now.getMinutes()) / QUARTER) * QUARTER
      const start = nearestFreeStart(tasks, task.duration, quarter, task.id)
      if (start !== null) tide.schedule(task.id, start)
    }
    tide.startFocus(task.id)
    announce(`Focus begun on ${task.title}.`)
    onClose()
  }

  function setDone(done: boolean) {
    if (!task) return
    tide.setDone(task.id, done)
    announce(done ? `${task.title} struck through, done.` : `${task.title} restored, not done.`)
    onClose()
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Dialog.Title className={styles.title}>{task ? "Revise the line" : "A new line"}</Dialog.Title>
      <Dialog.Description className={styles.description}>
        {task
          ? "Change its words, its length or its time."
          : "Give it a time to write it into the day, or leave the time empty to keep it at the foot of the page."}
      </Dialog.Description>

      <Field.Root className={styles.field} invalid={missing}>
        <Field.Label className={styles.label}>What</Field.Label>
        <Field.Control
          className={styles.input}
          value={title}
          autoComplete="off"
          required
          onChange={(event) => {
            setTitle(event.currentTarget.value)
            if (missing) setMissing(false)
          }}
        />
        <Field.Error className={styles.error} match={missing}>
          A line needs a few words.
        </Field.Error>
      </Field.Root>

      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>How long, in minutes</Field.Label>
          <NumberField.Root
            className={styles.number}
            value={duration}
            onValueChange={(value) => setDuration(value)}
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={QUARTER}
            snapOnStep
          >
            <NumberField.Group className={styles.numberGroup}>
              <NumberField.Decrement className={styles.stepper} aria-label="A quarter of an hour less">
                <IconMinus size={14} stroke={1.5} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles.numberInput} />
              <NumberField.Increment className={styles.stepper} aria-label="A quarter of an hour more">
                <IconPlus size={14} stroke={1.5} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
          <Field.Description className={styles.hint}>
            {lengthWords(snapDuration(duration ?? 30))}
          </Field.Description>
        </Field.Root>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>At what time</Field.Label>
          <Field.Control
            className={styles.input}
            type="time"
            step={QUARTER * 60}
            value={time}
            onChange={(event) => setTime(event.currentTarget.value)}
          />
          <Field.Description className={styles.hint}>
            {time ? "set to the nearest quarter-hour" : "empty: at the foot of the page"}
          </Field.Description>
        </Field.Root>
      </div>

      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>
          {task ? "Keep the changes" : "Write it down"}
        </button>
        <Dialog.Close className={styles.quiet}>Cancel</Dialog.Close>
      </div>

      {task ? (
        <div className={styles.more}>
          <button type="button" className={styles.quiet} onClick={begin}>
            Begin focus now
          </button>
          <button type="button" className={styles.quiet} onClick={() => setDone(!task.done)}>
            {task.done ? "Restore it, not done" : "Cross it through, done"}
          </button>
          {task.start !== null ? (
            <button type="button" className={styles.quiet} onClick={toFoot}>
              Return it to the foot of the page
            </button>
          ) : null}
          <button type="button" className={styles.danger} onClick={remove}>
            Strike it out of the day
          </button>
        </div>
      ) : null}
    </form>
  )
}
