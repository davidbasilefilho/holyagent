"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { useState, type FormEvent } from "react"

import { MAX_DURATION, MIN_DURATION, type Task } from "../../../lib/tide/data"
import { clock24 } from "../../../lib/tide/format"
import { figtree } from "./fonts"

import s from "./shoreline.module.css"

export interface TaskValues {
  readonly title: string
  readonly duration: number
  /** Minutes since midnight, or null to leave the task above the waterline. */
  readonly start: number | null
}

interface TaskDialogProps {
  readonly open: boolean
  /** The task being edited, or null when adding. */
  readonly task: Task | null
  /** A fresh key for each opening, so the form starts from the task. */
  readonly session: number
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (values: TaskValues) => void
}

/** Adding or editing a task, with an explicit time as the keyboard way to set it on the shore. */
export function TaskDialog(props: TaskDialogProps) {
  return (
    <Dialog.Root open={props.open} onOpenChange={(open) => props.onOpenChange(open)}>
      <Dialog.Portal>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={`${figtree.variable} ${s.dialog}`}>
          <TaskForm
            key={props.session}
            task={props.task}
            onSave={(values) => {
              props.onSave(values)
              props.onOpenChange(false)
            }}
          />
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

function TaskForm({ task, onSave }: { task: Task | null; onSave: (values: TaskValues) => void }) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [duration, setDuration] = useState<number | null>(task?.duration ?? 30)
  const [time, setTime] = useState(task?.start === null || !task ? "" : clock24(task.start))
  const [tried, setTried] = useState(false)
  const missing = title.trim() === ""

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (missing) {
      setTried(true)
      return
    }
    onSave({
      title: title.trim(),
      duration: duration ?? 30,
      start: time === "" ? null : parseTime(time),
    })
  }

  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <div className={s.dialogHead}>
        <Dialog.Title className={s.dialogTitle}>
          {task ? "Edit this stone" : "A new stone"}
        </Dialog.Title>
        <Dialog.Close className={s.iconButton} aria-label="Close">
          <IconX aria-hidden size={20} stroke={1.6} />
        </Dialog.Close>
      </div>
      <Dialog.Description className={s.dialogDescription}>
        {task
          ? "Change its name, its length or the hour it sits at."
          : "Name it, give it a length, and set it at an hour or leave it above the waterline."}
      </Dialog.Description>

      <Field.Root className={s.field} invalid={tried && missing}>
        <Field.Label className={s.label}>What is it</Field.Label>
        <Field.Control
          className={s.input}
          value={title}
          onValueChange={(value) => setTitle(String(value))}
          placeholder="Write the onboarding brief"
          autoComplete="off"
          required
        />
        {tried && missing ? <p className={s.error}>Give the stone a name.</p> : null}
      </Field.Root>

      <div className={s.fieldRow}>
        <Field.Root className={s.field}>
          <NumberField.Root
            className={s.numberRoot}
            value={duration}
            onValueChange={(value) => setDuration(value)}
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={15}
            largeStep={60}
            snapOnStep
          >
            <Field.Label className={s.label}>Minutes</Field.Label>
            <NumberField.Group className={s.numberGroup}>
              <NumberField.Decrement className={s.stepper} aria-label="Fifteen minutes less">
                <IconMinus aria-hidden size={16} stroke={1.8} />
              </NumberField.Decrement>
              <NumberField.Input className={s.numberInput} />
              <NumberField.Increment className={s.stepper} aria-label="Fifteen minutes more">
                <IconPlus aria-hidden size={16} stroke={1.8} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
          <Field.Description className={s.help}>
            In quarter hours, up to four hours.
          </Field.Description>
        </Field.Root>

        <Field.Root className={s.field}>
          <Field.Label className={s.label}>When</Field.Label>
          <Field.Control
            className={s.input}
            type="time"
            step={900}
            value={time}
            onValueChange={(value) => setTime(String(value))}
          />
          <Field.Description className={s.help}>Leave empty to keep it waiting.</Field.Description>
        </Field.Root>
      </div>

      <div className={s.dialogActions}>
        <Dialog.Close className={s.quiet}>Cancel</Dialog.Close>
        <Button type="submit" className={s.primarySmall}>
          {task ? "Save" : "Add the stone"}
        </Button>
      </div>
    </form>
  )
}
