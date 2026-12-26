"use client"

import { Dialog } from "@base-ui/react/dialog"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, type RefObject, useId, useRef, useState } from "react"

import { clockTime, parseTime } from "./format"
import {
  CATEGORIES,
  type CategoryId,
  clashWith,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  nearestFree,
  snap,
  STEP,
  type Task,
} from "./model"
import { focusTask, type Planner } from "./planner"
import { usePortal } from "./ui"

import styles from "./ui.module.css"

/** What the dialog is open for: a new task, or a task to edit. */
export type Editing = { readonly kind: "new" } | { readonly kind: "edit"; readonly task: Task }

/** The dialog that adds or edits a task; each vision styles it and draws its own category marks. */
export const TaskDialog = ({
  planner,
  editing,
  onClose,
  mark,
}: {
  readonly planner: Planner
  readonly editing: Editing | null
  readonly onClose: () => void
  readonly mark: (category: CategoryId) => ReactNode
}) => {
  const host = usePortal()
  const title = useRef<HTMLInputElement>(null)
  // The last content stays while the dialog fades out.
  const [shown, setShown] = useState<Editing>({ kind: "new" })
  if (editing !== null && editing !== shown) setShown(editing)
  return (
    <Dialog.Root
      open={editing !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles["backdrop"]} data-ui="backdrop" />
        <Dialog.Viewport className={styles["viewport"]}>
          <Dialog.Popup className={styles["dialog"]} data-ui="dialog" initialFocus={title}>
            <Dialog.Title data-ui="dialog-title">
              {shown.kind === "new" ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <TaskForm
              key={shown.kind === "new" ? "new" : shown.task.id}
              planner={planner}
              task={shown.kind === "new" ? null : shown.task}
              titleRef={title}
              onClose={onClose}
              mark={mark}
            />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const TaskForm = ({
  planner,
  task,
  titleRef,
  onClose,
  mark,
}: {
  readonly planner: Planner
  readonly task: Task | null
  readonly titleRef: RefObject<HTMLInputElement | null>
  readonly onClose: () => void
  readonly mark: (category: CategoryId) => ReactNode
}) => {
  const id = useId()
  const startRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task === null || task.start === null ? "" : clockTime(task.start),
  )
  const [errors, setErrors] = useState<{ title?: string; start?: string }>({})

  // A typed length counts as the nearest whole quarter, also when Enter submits it.
  const length = Math.min(MAX_MINUTES, Math.max(STEP, snap(minutes)))

  const checkStart = (): { value: number | null; error?: string } => {
    if (start.trim() === "") return { value: null }
    const typed = parseTime(start)
    if (typed === null) return { value: null, error: "Write a time such as 14:30." }
    const value = snap(typed)
    if (value < DAY_START || value + length > DAY_END)
      return {
        value,
        error: `Choose a start from ${clockTime(DAY_START)} to ${clockTime(DAY_END - length)}.`,
      }
    const clash = clashWith(planner.tasks, task?.id ?? null, value, length)
    if (clash === undefined) return { value }
    const free = nearestFree(planner.tasks, task?.id ?? null, value, length)
    return {
      value,
      error: `Overlaps ${clash.title}.${free === null ? "" : ` ${clockTime(free)} is free.`}`,
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const name = title.trim()
    const { value, error } = checkStart()
    const found = {
      ...(name === "" ? { title: "Give the task a name." } : {}),
      ...(error === undefined ? {} : { start: error }),
    }
    setErrors(found)
    if (found.title !== undefined) return titleRef.current?.focus()
    if (found.start !== undefined) return startRef.current?.focus()
    const draft = { title: name, category, minutes: length, start: value }
    if (task === null) focusTask(planner.add(draft))
    else {
      planner.edit(task.id, draft)
      focusTask(task.id)
    }
    onClose()
  }

  return (
    <form className={styles["form"]} data-ui="form" noValidate onSubmit={submit}>
      <div className={styles["field"]}>
        <label htmlFor={`${id}-title`} data-ui="label">
          Name
        </label>
        <input
          ref={titleRef}
          id={`${id}-title`}
          data-ui="input"
          value={title}
          maxLength={120}
          autoComplete="off"
          aria-invalid={errors.title !== undefined}
          aria-describedby={errors.title === undefined ? undefined : `${id}-title-error`}
          onChange={(event) => setTitle(event.target.value)}
        />
        {errors.title !== undefined && (
          <p id={`${id}-title-error`} data-ui="error">
            {errors.title}
          </p>
        )}
      </div>
      <fieldset className={styles["field"]}>
        <legend id={`${id}-kind`} data-ui="label">
          Category
        </legend>
        <RadioGroup
          aria-labelledby={`${id}-kind`}
          className={styles["kinds"]}
          value={category}
          onValueChange={(value) => setCategory(value)}
        >
          {CATEGORIES.map((option) => (
            <label
              key={option.id}
              className={styles["kind"]}
              data-ui="kind"
              data-on={category === option.id ? "" : undefined}
            >
              <Radio.Root value={option.id} className={styles["radio"]} />
              {mark(option.id)}
              {option.name}
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <div className={styles["row"]}>
        <NumberField.Root
          className={styles["field"]}
          id={`${id}-minutes`}
          value={minutes}
          min={STEP}
          max={MAX_MINUTES}
          step={STEP}
          onValueChange={(value) => setMinutes(value ?? STEP)}
          onValueCommitted={(value) =>
            setMinutes(Math.min(MAX_MINUTES, Math.max(STEP, snap(value ?? STEP))))
          }
        >
          <label htmlFor={`${id}-minutes`} data-ui="label">
            Minutes
          </label>
          <NumberField.Group className={styles["stepper"]} data-ui="stepper">
            <NumberField.Decrement data-ui="step" aria-label="Shorter">
              <IconMinus aria-hidden="true" size={18} />
            </NumberField.Decrement>
            <NumberField.Input data-ui="input" />
            <NumberField.Increment data-ui="step" aria-label="Longer">
              <IconPlus aria-hidden="true" size={18} />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <div className={styles["field"]}>
          <label htmlFor={`${id}-start`} data-ui="label">
            Start time
          </label>
          <input
            ref={startRef}
            id={`${id}-start`}
            data-ui="input"
            value={start}
            placeholder="Not scheduled"
            autoComplete="off"
            aria-invalid={errors.start !== undefined}
            aria-describedby={errors.start === undefined ? undefined : `${id}-start-error`}
            onChange={(event) => setStart(event.target.value)}
          />
          {errors.start !== undefined && (
            <p id={`${id}-start-error`} data-ui="error">
              {errors.start}
            </p>
          )}
        </div>
      </div>
      <div className={styles["actions"]}>
        <Dialog.Close data-ui="cancel">Cancel</Dialog.Close>
        <button type="submit" data-ui="submit">
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}
