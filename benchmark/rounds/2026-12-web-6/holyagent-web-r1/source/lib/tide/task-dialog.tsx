"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { type ComponentType, type FormEvent, useRef, useState } from "react"

import { CATEGORY_NAMES } from "./example"
import {
  CATEGORY_IDS,
  type CategoryId,
  clamp,
  clock,
  collision,
  DAY_END,
  DAY_START,
  length,
  MAX_DURATION,
  overlapReason,
  QUARTER,
  type Task,
} from "./plan"
import type { TaskDraft } from "./planner"
import type { Planner } from "./use-planner"

interface Editing {
  readonly key: number
  /** The task being changed, or undefined for a new one. */
  readonly task?: Task
  readonly start: number | null
}

/** Whether the task form is open, and on what. */
export const useEditor = () => {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Editing>({ key: 0, start: null })
  const show = (next: Omit<Editing, "key">) => {
    setEditing((current) => ({ ...next, key: current.key + 1 }))
    setOpen(true)
  }
  return {
    open,
    editing,
    add: (start: number | null = null) => show({ start }),
    edit: (task: Task) => show({ task, start: task.start }),
    close: () => setOpen(false),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface TaskDialogStyles {
  readonly backdrop: string
  /** The dialog itself. Its parts are styled through their `data-part`. */
  readonly popup: string
  /** The list of start times. */
  readonly menu: string
}

interface TaskDialogProps {
  readonly planner: Planner
  readonly editor: Editor
  readonly styles: TaskDialogStyles
  /** The mark a vision gives each category. */
  readonly mark: ComponentType<{ readonly category: CategoryId }>
}

const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / QUARTER },
  (_, index) => DAY_START + index * QUARTER,
)

const START_ITEMS: ReadonlyArray<{ readonly value: number | null; readonly label: string }> = [
  { value: null, label: "Not scheduled" },
  ...STARTS.map((value) => ({ value, label: clock(value) })),
]

/** The form that adds or changes a task. Every vision uses it, each in its own dress. */
export function TaskDialog({ planner, editor, styles, mark }: TaskDialogProps) {
  const title = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => (open ? undefined : editor.close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.popup} initialFocus={title}>
          <div data-part="head">
            <Dialog.Title data-part="title">
              {editor.editing.task === undefined ? "Add a task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Close data-part="close" aria-label="Close">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <TaskForm
            key={editor.editing.key}
            planner={planner}
            editor={editor}
            menu={styles.menu}
            mark={mark}
            titleRef={title}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface TaskFormProps {
  readonly planner: Planner
  readonly editor: Editor
  readonly menu: string
  readonly mark: TaskDialogProps["mark"]
  readonly titleRef: React.RefObject<HTMLInputElement | null>
}

function TaskForm({ planner, editor, menu, mark: Mark, titleRef }: TaskFormProps) {
  const { task } = editor.editing
  const [name, setName] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "studio")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState(editor.editing.start)
  const [tried, setTried] = useState(false)
  const startTrigger = useRef<HTMLButtonElement>(null)

  const id = task?.id ?? ""
  const taken = (value: number) => collision(planner.state.tasks, id, value, duration)
  const blocker = start === null ? undefined : taken(start)
  const nameError = tried && name.trim() === "" ? "Give the task a name" : undefined
  const startError =
    start === null
      ? undefined
      : start + duration > DAY_END
        ? "The day ends at 24:00"
        : blocker === undefined
          ? undefined
          : overlapReason(blocker)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (name.trim() === "") {
      titleRef.current?.focus()
      return
    }
    if (startError !== undefined) {
      startTrigger.current?.focus()
      return
    }
    const draft: TaskDraft = { title: name, category, duration, start }
    planner.dispatch(task === undefined ? { type: "add", draft } : { type: "edit", id, draft })
    editor.close()
  }

  return (
    <form data-part="form" onSubmit={submit} noValidate>
      <Field.Root data-part="field" invalid={nameError !== undefined}>
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          ref={titleRef}
          data-part="input"
          value={name}
          onValueChange={setName}
          maxLength={80}
          autoComplete="off"
          placeholder="What needs doing?"
          required
        />
        <Field.Error data-part="error" match={nameError !== undefined}>
          {nameError}
        </Field.Error>
      </Field.Root>

      <div data-part="field">
        <span data-part="label" id="tide-category">
          Category
        </span>
        <RadioGroup
          data-part="categories"
          aria-labelledby="tide-category"
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORY_IDS.map((value) => (
            <label key={value} data-part="category">
              <Radio.Root value={value} data-part="radio">
                <Radio.Indicator data-part="dot" />
              </Radio.Root>
              <Mark category={value} />
              {CATEGORY_NAMES[value]}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div data-part="pair">
        <NumberField.Root
          data-part="field"
          id="tide-duration"
          value={duration}
          onValueChange={(value) => setDuration(value ?? QUARTER)}
          onValueCommitted={(value) =>
            setDuration(
              clamp(Math.round((value ?? QUARTER) / QUARTER) * QUARTER, QUARTER, MAX_DURATION),
            )
          }
          min={QUARTER}
          max={MAX_DURATION}
          step={QUARTER}
          largeStep={60}
          snapOnStep
        >
          <label data-part="label" htmlFor="tide-duration">
            Minutes
          </label>
          <NumberField.Group data-part="stepper">
            <NumberField.Decrement data-part="step" aria-label="15 minutes less">
              <IconMinus aria-hidden="true" size={18} />
            </NumberField.Decrement>
            <NumberField.Input data-part="number" />
            <NumberField.Increment data-part="step" aria-label="15 minutes more">
              <IconPlus aria-hidden="true" size={18} />
            </NumberField.Increment>
          </NumberField.Group>
          <span data-part="hint">{length(duration)}</span>
        </NumberField.Root>

        <div data-part="field">
          <Select.Root items={START_ITEMS} value={start} onValueChange={setStart}>
            <Select.Label data-part="label">Start</Select.Label>
            <Select.Trigger
              ref={startTrigger}
              data-part="select"
              data-invalid={startError === undefined ? undefined : ""}
              aria-describedby="tide-start-note"
            >
              <Select.Value />
              <Select.Icon data-part="chevron">
                <IconChevronDown aria-hidden="true" size={18} />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner sideOffset={4} alignItemWithTrigger={false} style={{ zIndex: 60 }}>
                <Select.Popup className={menu}>
                  <Select.List data-part="list">
                    {START_ITEMS.map(({ value, label }) => {
                      const busy = value === null ? undefined : taken(value)
                      const late = value !== null && value + duration > DAY_END
                      return (
                        <Select.Item
                          key={label}
                          value={value}
                          disabled={busy !== undefined || late}
                          data-part="option"
                        >
                          <Select.ItemText>{label}</Select.ItemText>
                          {busy === undefined ? undefined : (
                            <span data-part="busy">{busy.title}</span>
                          )}
                          <Select.ItemIndicator data-part="picked">
                            <IconCheck aria-hidden="true" size={16} />
                          </Select.ItemIndicator>
                        </Select.Item>
                      )
                    })}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <output id="tide-start-note" data-part={startError === undefined ? "hint" : "error"}>
            {startError ??
              (start === null ? "Waits in the list" : `Ends at ${clock(start + duration)}`)}
          </output>
        </div>
      </div>

      <div data-part="actions">
        <Dialog.Close data-part="cancel">Cancel</Dialog.Close>
        <button type="submit" data-part="submit">
          {task === undefined ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}
