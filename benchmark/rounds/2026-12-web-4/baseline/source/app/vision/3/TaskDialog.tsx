"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import { useState, type FormEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { MAX_DURATION, MIN_DURATION, QUARTER, type Task } from "../../../lib/tide/data"
import { clock24 } from "../../../lib/tide/format"
import { nearestFreeStart, snapDuration, snapStart, tide } from "../../../lib/tide/store"
import styles from "./dial.module.css"

export type DialogConfig =
  | { readonly mode: "add"; readonly serial: number }
  | { readonly mode: "edit"; readonly id: string; readonly serial: number }

function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** The add and edit form, in a Base UI dialog. */
export function TaskDialog({
  open,
  config,
  tasks,
  onClose,
}: {
  readonly open: boolean
  readonly config: DialogConfig
  readonly tasks: readonly Task[]
  readonly onClose: () => void
}) {
  const task = config.mode === "edit" ? tasks.find((candidate) => candidate.id === config.id) : undefined
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.popup}>
          <TaskForm key={config.serial} task={task} tasks={tasks} onClose={onClose} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task: live,
  tasks,
  onClose,
}: {
  readonly task: Task | undefined
  readonly tasks: readonly Task[]
  readonly onClose: () => void
}) {
  // The task as it was when the dialog opened, so the form stays put while it closes.
  const [task] = useState(live)
  const [title, setTitle] = useState(task?.title ?? "")
  const [duration, setDuration] = useState<number | null>(task?.duration ?? 30)
  const [time, setTime] = useState(task?.start != null ? clock24(task.start) : "")
  const [touched, setTouched] = useState(false)

  const length = snapDuration(duration ?? 30)
  const asked = parseTime(time)
  const wanted = asked === null ? null : snapStart(asked, length)
  const resolved = wanted === null ? null : nearestFreeStart(tasks, length, wanted, task?.id)
  const titleMissing = title.trim() === ""

  let hint = "Leave empty to keep it waiting beside the dial."
  if (wanted !== null && resolved === null) hint = "No free time fits it today; it will wait beside the dial."
  else if (wanted !== null && resolved !== wanted && resolved !== null)
    hint = `That overlaps another task; it will go at ${clock24(resolved)}, the nearest free time.`
  else if (wanted !== null && asked !== wanted) hint = `Rounded to the quarter-hour: ${clock24(wanted)}.`
  else if (wanted !== null) hint = `From ${clock24(wanted)} to ${clock24(wanted + length)}.`

  function submit(event: FormEvent) {
    event.preventDefault()
    setTouched(true)
    if (titleMissing) return
    const name = title.trim()
    if (task) {
      tide.editTask(task.id, { title: name, duration: length, start: resolved })
      announce(
        resolved === null
          ? `${name} saved, waiting beside the dial.`
          : `${name} saved, ${clock24(resolved)} to ${clock24(resolved + length)}.`,
      )
    } else {
      tide.addTask({ title: name, duration: length, start: resolved })
      announce(
        resolved === null
          ? `${name} added to waiting.`
          : `${name} added, ${clock24(resolved)} to ${clock24(resolved + length)}.`,
      )
    }
    onClose()
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Dialog.Title className={styles.dialogTitle}>{task ? "edit task" : "new task"}</Dialog.Title>
      <Dialog.Description className={styles.dialogDescription}>
        {task
          ? "Change its name, length or time."
          : "Give it a name and a length. Add a time to put it straight on the dial."}
      </Dialog.Description>

      <Field.Root className={styles.field} invalid={touched && titleMissing}>
        <Field.Label className={styles.label}>name</Field.Label>
        <Field.Control
          className={styles.input}
          value={title}
          onValueChange={(value) => setTitle(value)}
          placeholder="what needs doing"
          autoComplete="off"
          required
        />
        <Field.Error className={styles.error} match={touched && titleMissing}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={styles.fieldRow}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>length in minutes</Field.Label>
          <NumberField.Root
            value={duration}
            onValueChange={(value) => setDuration(value)}
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={QUARTER}
            largeStep={60}
            snapOnStep
          >
            <NumberField.Group className={styles.numberGroup}>
              <NumberField.Decrement className={styles.stepper} aria-label="15 minutes shorter">
                <IconMinus size={16} stroke={1.5} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles.numberInput} />
              <NumberField.Increment className={styles.stepper} aria-label="15 minutes longer">
                <IconPlus size={16} stroke={1.5} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>start</Field.Label>
          <Field.Control
            className={styles.input}
            type="time"
            step={900}
            value={time}
            onValueChange={(value) => setTime(value)}
          />
        </Field.Root>
      </div>
      <p className={styles.fieldHint} aria-live="polite">
        {hint}
      </p>

      <div className={styles.dialogFooter}>
        {task ? (
          <div className={styles.footerStart}>
            <Button
              className={styles.textAction}
              onClick={() => {
                tide.removeTask(task.id)
                announce(`${task.title} removed.`)
                onClose()
              }}
            >
              remove
            </Button>
            {task.start !== null ? (
              <Button
                className={styles.textAction}
                onClick={() => {
                  tide.unschedule(task.id)
                  announce(`${task.title} moved back to waiting.`)
                  onClose()
                }}
              >
                move to waiting
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className={styles.footerEnd}>
          <Dialog.Close className={styles.action}>cancel</Dialog.Close>
          <Button type="submit" className={styles.primaryAction}>
            {task ? "save" : "add task"}
          </Button>
        </div>
      </div>
    </form>
  )
}
