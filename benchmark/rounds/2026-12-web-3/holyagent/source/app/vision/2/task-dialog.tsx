"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconAlertCircle, IconCheck, IconX } from "@tabler/icons-react"
import { useId, useRef, useState } from "react"
import type { FormEvent, RefObject } from "react"

import {
  CATEGORIES,
  DURATION_CHOICES,
  formatDuration,
  type Category,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { CategoryIcon } from "./category-icon"

import controls from "./controls.module.css"
import styles from "./dialogs.module.css"

interface TaskDialogProps {
  readonly open: boolean
  /** The task being edited, or `null` when adding. */
  readonly task: Task | null
  /** Where the dialog is rendered, so it inherits the page's colors and fonts. */
  readonly container: RefObject<HTMLElement | null>
  readonly onOpenChange: (open: boolean) => void
  readonly onSave: (input: TaskInput) => void
}

/** Adds a task, or edits one: a title, a length and a category. */
export function TaskDialog({ open, task, container, onOpenChange, onSave }: TaskDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Viewport className={styles.viewport}>
          <Dialog.Popup className={styles.popup}>
            <Dialog.Title className={styles.title}>{task ? "Edit task" : "New task"}</Dialog.Title>
            <Dialog.Description className={styles.description}>
              {task
                ? "Changes show on the timeline and the shelf right away."
                : "It goes on the shelf; drag it onto the timeline when you know when."}
            </Dialog.Description>
            <TaskForm task={task} onSave={onSave} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  task,
  onSave,
}: {
  readonly task: Task | null
  readonly onSave: (input: TaskInput) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [notes, setNotes] = useState(task?.notes ?? "")
  const [missingTitle, setMissingTitle] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const lengthId = useId()
  const categoryId = useId()

  const lengths = DURATION_CHOICES.includes(minutes)
    ? DURATION_CHOICES
    : [...DURATION_CHOICES, minutes].toSorted((a, b) => a - b)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (title.trim() === "") {
      setMissingTitle(true)
      titleRef.current?.focus()
      return
    }
    onSave({ title, minutes, category, notes })
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root invalid={missingTitle} className={controls.field}>
        <Field.Label className={controls.label}>Title</Field.Label>
        <Field.Control
          ref={titleRef}
          className={controls.input}
          value={title}
          maxLength={80}
          autoComplete="off"
          placeholder="Write the release notes"
          onChange={(event) => {
            setTitle(event.target.value)
            setMissingTitle(false)
          }}
        />
        <Field.Error match={missingTitle} className={controls.error}>
          <IconAlertCircle size={18} stroke={2} aria-hidden="true" />
          Give the task a title.
        </Field.Error>
      </Field.Root>

      <fieldset className={styles.group}>
        <legend className={controls.label} id={lengthId}>
          Length
        </legend>
        <RadioGroup
          className={styles.choices}
          aria-labelledby={lengthId}
          value={minutes}
          onValueChange={(value) => setMinutes(Number(value))}
        >
          {lengths.map((length) => (
            <Radio.Root key={length} value={length} className={styles.choice}>
              {formatDuration(length)}
            </Radio.Root>
          ))}
        </RadioGroup>
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={controls.label} id={categoryId}>
          Category
        </legend>
        <RadioGroup
          className={styles.choices}
          aria-labelledby={categoryId}
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
        >
          {CATEGORIES.map((item) => (
            <Radio.Root key={item.id} value={item.id} className={styles.choice}>
              <CategoryIcon category={item.id} />
              {item.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </fieldset>

      <Field.Root className={controls.field}>
        <Field.Label className={controls.label}>Notes</Field.Label>
        <Field.Control
          render={<textarea rows={3} />}
          className={`${controls.input} ${styles.textarea}`}
          value={notes}
          maxLength={200}
          placeholder="Optional"
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field.Root>

      <div className={styles.footer}>
        <Dialog.Close className={controls.button}>
          <IconX size={18} stroke={2} aria-hidden="true" />
          Cancel
        </Dialog.Close>
        <button type="submit" className={`${controls.button} ${controls.primary}`}>
          <IconCheck size={18} stroke={2.5} aria-hidden="true" />
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}
