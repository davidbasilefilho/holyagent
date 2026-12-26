"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react"

import { CATEGORIES, type Category, CATEGORY_NAMES, type Task } from "../lib/example-data"
import { conflictAt, type Draft, freeStarts, type Planner, type PlannerState } from "../lib/planner"
import { clamp, clock, DAY_END, duration, QUARTER, snap } from "../lib/time"

import styles from "./parts.module.css"

/** What the dialog is open on: a new task, or the task with this id. */
export interface Editing {
  readonly id: string | null
}

interface TaskDialogProps {
  readonly planner: Planner
  readonly state: PlannerState
  /** What it edits; it stays set while the dialog closes, so the content does not vanish early. */
  readonly editing: Editing
  readonly open: boolean
  readonly onClose: () => void
  /** The class that carries the vision's variables, since a dialog renders outside its page. */
  readonly theme: string
  readonly mark: (category: Category) => ReactNode
  /** What this vision calls a task that has no time yet. */
  readonly waiting: string
}

const LONGEST = 240

function TaskForm({
  planner,
  tasks,
  task,
  onClose,
  theme,
  mark,
  waiting,
  nameInput,
}: Omit<TaskDialogProps, "state" | "editing" | "open"> & {
  readonly tasks: ReadonlyArray<Task>
  readonly task: Task | undefined
  readonly nameInput: React.RefObject<HTMLInputElement | null>
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const startButton = useRef<HTMLButtonElement>(null)
  const categoryLabel = useId()
  const startError = useId()

  const length = clamp(snap(minutes), QUARTER, LONGEST)
  const id = task?.id ?? null
  const free = freeStarts(tasks, id, length)
  const conflict = start === null ? undefined : conflictAt(tasks, id, start, length)
  const startProblem =
    start === null || free.includes(start)
      ? null
      : conflict?.start != null
        ? `${duration(length)} from ${clock(start)} runs into ${conflict.title} at ${clock(conflict.start)}. Pick another start or a shorter length.`
        : `${duration(length)} from ${clock(start)} runs past ${clock(DAY_END)}. Pick an earlier start.`
  const nameProblem = title.trim() === ""

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (nameProblem) return nameInput.current?.focus()
    if (startProblem !== null) return startButton.current?.focus()
    const draft: Draft = { title: title.trim(), category, minutes: length, start }
    if (id === null) planner.add(draft)
    else planner.update(id, draft)
    onClose()
  }

  const items = [
    { value: null, label: waiting },
    ...(start === null || free.includes(start) ? [] : [{ value: start, label: clock(start) }]),
    ...free.map((value) => ({ value, label: clock(value) })),
  ]

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <Field.Root className={styles.field} invalid={tried && nameProblem}>
        <Field.Label className={styles.label}>Name</Field.Label>
        <Field.Control
          ref={nameInput}
          className={styles.input}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
          placeholder="What needs doing"
        />
        {tried && nameProblem && (
          <Field.Error match className={styles.error}>
            Give the task a name.
          </Field.Error>
        )}
      </Field.Root>

      <div className={styles.field}>
        <span id={categoryLabel} className={styles.label}>
          Category
        </span>
        <RadioGroup
          aria-labelledby={categoryLabel}
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
          className={styles.categories}
        >
          {CATEGORIES.map((value) => (
            <Radio.Root
              key={value}
              value={value}
              className={styles.category}
              data-part="category"
              render={<span />}
            >
              {mark(value)}
              {CATEGORY_NAMES[value]}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <Field.Label className={styles.label}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => setMinutes(value ?? QUARTER)}
            onValueCommitted={(value) =>
              setMinutes(clamp(snap(value ?? QUARTER), QUARTER, LONGEST))
            }
            min={QUARTER}
            max={LONGEST}
            step={QUARTER}
            largeStep={60}
            snapOnStep
          >
            <NumberField.Group className={styles.stepper} data-part="stepper">
              <NumberField.Decrement aria-label="Shorter">
                <IconMinus aria-hidden="true" size={18} />
              </NumberField.Decrement>
              <NumberField.Input className={styles.input} />
              <NumberField.Increment aria-label="Longer">
                <IconPlus aria-hidden="true" size={18} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <div className={styles.field}>
          <Select.Root items={items} value={start} onValueChange={setStart}>
            <Select.Label className={styles.label}>Start</Select.Label>
            <Select.Trigger
              ref={startButton}
              className={styles.select}
              data-part="select"
              aria-invalid={startProblem !== null}
              aria-describedby={startProblem === null ? undefined : startError}
            >
              <Select.Value />
              <Select.Icon>
                <IconChevronDown aria-hidden="true" size={18} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                sideOffset={4}
                alignItemWithTrigger={false}
                className={`${styles.over} ${theme}`}
              >
                <Select.Popup className={styles.options} data-part="options">
                  {items.map((item) => (
                    <Select.Item
                      key={item.value ?? "none"}
                      value={item.value}
                      className={styles.option}
                    >
                      <Select.ItemText>{item.label}</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck aria-hidden="true" size={16} />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      </div>
      {startProblem !== null && (
        <div id={startError} className={styles.error} role="alert">
          {startProblem}
        </div>
      )}

      <div className={styles.dialogActions}>
        <button type="button" data-part="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" data-part="primary">
          {task === undefined ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** Adds a task, or edits one. */
export function TaskDialog({ state, editing, open, onClose, theme, ...rest }: TaskDialogProps) {
  const nameInput = useRef<HTMLInputElement>(null)
  const task = state.tasks.find(({ id }) => id === editing.id)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.backdrop}`} data-part="backdrop" />
        <Dialog.Popup
          initialFocus={nameInput}
          className={`${theme} ${styles.dialog}`}
          data-part="dialog"
        >
          <Dialog.Title>{editing.id === null ? "Add a task" : "Edit task"}</Dialog.Title>
          <TaskForm
            {...rest}
            theme={theme}
            onClose={onClose}
            tasks={state.tasks}
            task={task}
            nameInput={nameInput}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Whether the task dialog is open, and on what. */
export const useEditing = () => {
  const [editing, setEditing] = useState<Editing>({ id: null })
  const [open, setOpen] = useState(false)
  return {
    editing,
    open,
    add: () => {
      setEditing({ id: null })
      setOpen(true)
    },
    edit: (id: string) => {
      setEditing({ id })
      setOpen(true)
    },
    close: () => setOpen(false),
  }
}
