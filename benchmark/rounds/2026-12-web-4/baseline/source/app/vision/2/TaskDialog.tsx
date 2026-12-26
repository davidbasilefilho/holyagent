"use client"

/** Adding and editing a service: name, length, and a departure time or the awaiting platform. */

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { IconCheck, IconMinus, IconPlus, IconTrash, IconX } from "@tabler/icons-react"
import { useState, type FormEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { MAX_DURATION, MIN_DURATION, QUARTER, type Task } from "../../../lib/tide/data"
import { clock24 } from "../../../lib/tide/format"
import { nearestFreeStart, snapDuration, snapStart, tide } from "../../../lib/tide/store"
import { removeService } from "./actions"
import styles from "./departures.module.css"
import { barlow } from "./fonts"

export interface DialogTarget {
  readonly mode: "add" | "edit"
  readonly id: string | null
  /** Changes on every opening, so the form starts fresh. */
  readonly serial: number
}

interface TaskDialogProps {
  readonly open: boolean
  readonly target: DialogTarget | null
  readonly tasks: readonly Task[]
  /** A sensible time to offer for a new departure. */
  readonly suggested: number
  readonly onOpenChange: (open: boolean) => void
}

export function TaskDialog({ open, target, tasks, suggested, onOpenChange }: TaskDialogProps) {
  const task = target?.mode === "edit" ? tasks.find((candidate) => candidate.id === target.id) : undefined
  const adding = target?.mode !== "edit"
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${styles.dialog} ${barlow.variable}`}>
          <Dialog.Title className={styles.dialogTitle}>{adding ? "New service" : "Edit service"}</Dialog.Title>
          <Dialog.Description className={styles.dialogText}>
            {adding
              ? "Give it a name and a length. Put it on the board at a time, or leave it waiting on the platform."
              : "Change the name, the length or the departure time."}
          </Dialog.Description>
          {target && (adding || task) ? (
            <ServiceForm
              key={target.serial}
              task={task}
              tasks={tasks}
              suggested={suggested}
              onDone={() => onOpenChange(false)}
            />
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const TWO_DIGITS: Intl.NumberFormatOptions = { minimumIntegerDigits: 2, useGrouping: false }

function ServiceForm({
  task,
  tasks,
  suggested,
  onDone,
}: {
  readonly task: Task | undefined
  readonly tasks: readonly Task[]
  readonly suggested: number
  readonly onDone: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [duration, setDuration] = useState<number | null>(task?.duration ?? 30)
  const [onBoard, setOnBoard] = useState(task ? task.start !== null : false)
  const initial = task?.start ?? suggested
  const [hour, setHour] = useState<number | null>(Math.floor(initial / 60))
  const [minute, setMinute] = useState<number | null>(initial % 60)
  const [done, setDone] = useState(task?.done ?? false)
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = title.trim()
    if (!name) {
      setError("Give the service a name.")
      return
    }
    const length = snapDuration(duration ?? 30)
    let start: number | null = null
    let note = ""
    if (onBoard) {
      if (hour === null || minute === null) {
        setError("Enter a departure time: an hour and a minute, such as 14 and 30.")
        return
      }
      const desired = hour * 60 + minute
      const snapped = snapStart(desired, length)
      start = nearestFreeStart(tasks, length, snapped, task?.id)
      if (start === null) {
        setError("The board is full: there is no free slot of that length today.")
        return
      }
      if (start !== snapped) note = ` The platform was busy at ${clock24(snapped)}.`
    }
    if (task) {
      if (start === null && task.start !== null) tide.unschedule(task.id)
      tide.editTask(task.id, { title: name, duration: length, start })
      if (done !== task.done) tide.setDone(task.id, done)
      announce(
        start === null
          ? `${name} updated, waiting on the platform.`
          : `${name} updated: ${clock24(start)} to ${clock24(start + length)}.${note}`,
      )
    } else {
      tide.addTask({ title: name, duration: length, start })
      announce(
        start === null
          ? `${name} added to the awaiting platform.`
          : `${name} on the board at ${clock24(start)}, until ${clock24(start + length)}.${note}`,
      )
    }
    onDone()
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={error !== null && !title.trim()}>
        <Field.Label className={styles.label}>Service</Field.Label>
        <Field.Control
          className={styles.input}
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            setError(null)
          }}
          placeholder="Write the brief"
          autoComplete="off"
          required
        />
      </Field.Root>

      <Field.Root className={styles.field}>
        <Field.Label className={styles.label}>Length in minutes</Field.Label>
        <NumberField.Root
          className={styles.number}
          value={duration}
          onValueChange={(value) => setDuration(value)}
          min={MIN_DURATION}
          max={MAX_DURATION}
          step={QUARTER}
          largeStep={60}
          snapOnStep
        >
          <NumberField.Group className={styles.numberGroup}>
            <NumberField.Decrement className={styles.iconButton} aria-label="Fifteen minutes shorter">
              <IconMinus aria-hidden="true" size="1em" stroke={2.5} />
            </NumberField.Decrement>
            <NumberField.Input className={styles.numberInput} />
            <NumberField.Increment className={styles.iconButton} aria-label="Fifteen minutes longer">
              <IconPlus aria-hidden="true" size="1em" stroke={2.5} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <Field.Description className={styles.help}>Quarter-hours, from 15 to 240.</Field.Description>
      </Field.Root>

      <div className={styles.field}>
        {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control -- Base UI Checkbox is the control inside */}
        <label className={styles.check}>
          <Checkbox.Root
            className={styles.checkbox}
            checked={onBoard}
            onCheckedChange={(checked) => {
              setOnBoard(checked)
              setError(null)
            }}
          >
            <Checkbox.Indicator className={styles.checkMark}>
              <IconCheck aria-hidden="true" size="0.9em" stroke={3} />
            </Checkbox.Indicator>
          </Checkbox.Root>
          On the board at a time
        </label>
        <fieldset className={styles.timeSet} disabled={!onBoard} aria-describedby="v2-time-help">
          <legend className={styles.label}>Departs at (24-hour)</legend>
          <div className={styles.timeRow}>
            <NumberField.Root
              className={styles.number}
              value={hour}
              onValueChange={(value) => {
                setHour(value)
                setError(null)
              }}
              min={0}
              max={23}
              step={1}
              largeStep={6}
              format={TWO_DIGITS}
              disabled={!onBoard}
            >
              <NumberField.Input className={styles.timeInput} aria-label="Hour" />
            </NumberField.Root>
            <span className={styles.timeColon} aria-hidden="true">
              :
            </span>
            <NumberField.Root
              className={styles.number}
              value={minute}
              onValueChange={(value) => {
                setMinute(value)
                setError(null)
              }}
              min={0}
              max={45}
              step={QUARTER}
              snapOnStep
              format={TWO_DIGITS}
              disabled={!onBoard}
            >
              <NumberField.Input className={styles.timeInput} aria-label="Minute" />
            </NumberField.Root>
          </div>
          <p className={styles.help} id="v2-time-help">
            {onBoard
              ? "Arrow keys step the hour, and the minute by quarter-hours. A busy slot moves to the nearest free one."
              : "Waits on the awaiting platform until you give it a time."}
          </p>
        </fieldset>
      </div>

      {task && task.start !== null ? (
        // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- Base UI Checkbox is the control inside
        <label className={styles.check}>
          <Checkbox.Root className={styles.checkbox} checked={done} onCheckedChange={setDone}>
            <Checkbox.Indicator className={styles.checkMark}>
              <IconCheck aria-hidden="true" size="0.9em" stroke={3} />
            </Checkbox.Indicator>
          </Checkbox.Root>
          Arrived (done)
        </label>
      ) : null}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.dialogActions}>
        {task ? (
          <Button
            className={styles.danger}
            onClick={() => {
              removeService(task)
              onDone()
            }}
          >
            <IconTrash aria-hidden="true" size="1em" stroke={2.5} />
            Remove
          </Button>
        ) : null}
        <span className={styles.spacer} />
        <Dialog.Close className={styles.secondary}>
          <IconX aria-hidden="true" size="1em" stroke={2.5} />
          Cancel
        </Dialog.Close>
        <Button type="submit" className={styles.primary}>
          <IconCheck aria-hidden="true" size="1em" stroke={2.5} />
          {task ? "Save" : "Add service"}
        </Button>
      </div>
    </form>
  )
}
