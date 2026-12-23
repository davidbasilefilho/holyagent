"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconSelector } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, type RefObject, useId, useState } from "react"

import {
  CATEGORIES,
  CATEGORY_IDS,
  type CategoryId,
  DAY_END,
  DAY_START,
  SLOT,
  type Task,
} from "./data"
import { conflictOf, lengthOf, spanOf, timeOf } from "./time"
import type { Tide } from "./use-tide"

const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240]
const UNSCHEDULED = -1

/** Which task the editor is open for; the subject stays while the dialog closes. */
export const useEditor = () => {
  const [state, setState] = useState<{
    readonly open: boolean
    readonly task: Task | undefined
    readonly turn: number
  }>({ open: false, task: undefined, turn: 0 })
  return {
    ...state,
    /** Opens the editor for a task, or for a new one. */
    show: (task?: Task) => setState(({ turn }) => ({ open: true, task, turn: turn + 1 })),
    hide: () => setState((now) => ({ ...now, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface Look {
  /** Where the dialog is drawn, so it takes the vision's type and colours. */
  readonly container: RefObject<HTMLElement | null>
  readonly className?: string | undefined
  readonly backdropClassName?: string | undefined
  readonly popupClassName?: string | undefined
  /** The mark a vision tells a category apart by. */
  readonly mark: (category: CategoryId) => ReactNode
  /** The choice of leaving a task unscheduled, as in "In the inbox". */
  readonly unscheduled: string
}

function Choice({
  label,
  value,
  onChange,
  items,
  look,
}: {
  readonly label: string
  readonly value: number
  readonly onChange: (value: number) => void
  readonly items: ReadonlyArray<{ readonly value: number; readonly label: string }>
  readonly look: Look
}) {
  return (
    <div data-part="field">
      <Select.Root
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next !== null) onChange(next)
        }}
      >
        <Select.Label data-part="label">{label}</Select.Label>
        <Select.Trigger data-part="control">
          <Select.Value />
          <Select.Icon data-part="chevron">
            <IconSelector size={16} aria-hidden="true" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal container={look.container}>
          <Select.Positioner
            alignItemWithTrigger={false}
            sideOffset={4}
            style={{ zIndex: 70 }}
            className={look.popupClassName}
          >
            <Select.Popup data-part="options">
              <Select.List data-part="list">
                {items.map((item) => (
                  <Select.Item key={item.value} value={item.value} data-part="option">
                    <Select.ItemText>{item.label}</Select.ItemText>
                    <Select.ItemIndicator>
                      <IconCheck size={14} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  )
}

function EditorForm({
  tide,
  editor,
  look,
}: {
  readonly tide: Tide
  readonly editor: Editor
  readonly look: Look
}) {
  const { task } = editor
  const categoryLabel = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(task?.start ?? UNSCHEDULED)
  const [problem, setProblem] = useState<string | null>(null)

  const lengths = LENGTHS.includes(minutes)
    ? LENGTHS
    : [...LENGTHS, minutes].toSorted((a, b) => a - b)
  const starts = Array.from(
    { length: (DAY_END - DAY_START) / SLOT },
    (_, index) => DAY_START + index * SLOT,
  )

  const save = (event: FormEvent) => {
    event.preventDefault()
    const name = title.trim()
    if (name === "") return setProblem("Give the task a name.")
    if (start !== UNSCHEDULED) {
      if (start + minutes > DAY_END)
        return setProblem(
          `It would run past midnight. Start at ${timeOf(DAY_END - minutes)} or earlier.`,
        )
      const conflict = conflictOf(tide.tasks, task?.id, start, minutes)
      if (conflict !== undefined && conflict.start !== null)
        return setProblem(
          `That overlaps ${conflict.title}, ${spanOf(conflict.start, conflict.minutes)}. Pick another start or length.`,
        )
    }
    const draft = { title: name, category, minutes, start: start === UNSCHEDULED ? null : start }
    if (task === undefined) tide.add(draft)
    else tide.edit(task.id, draft)
    editor.hide()
  }

  return (
    <form data-part="form" onSubmit={save} noValidate>
      <Field.Root data-part="field">
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          data-part="control"
          value={title}
          onValueChange={(value) => {
            setTitle(value)
            setProblem(null)
          }}
          autoComplete="off"
          maxLength={60}
          placeholder="What needs doing?"
        />
      </Field.Root>
      <div data-part="field">
        <span data-part="label" id={categoryLabel}>
          Category
        </span>
        <RadioGroup
          data-part="categories"
          aria-labelledby={categoryLabel}
          value={category}
          onValueChange={(value) => setCategory(value)}
        >
          {CATEGORY_IDS.map((id) => (
            <label key={id} data-part="category" data-category={id}>
              <Radio.Root value={id} data-part="radio">
                <Radio.Indicator data-part="dot" />
              </Radio.Root>
              {look.mark(id)}
              {CATEGORIES[id]}
            </label>
          ))}
        </RadioGroup>
      </div>
      <div data-part="pair">
        <Choice
          label="Length"
          value={minutes}
          onChange={(value) => {
            setMinutes(value)
            setProblem(null)
          }}
          items={lengths.map((value) => ({ value, label: lengthOf(value) }))}
          look={look}
        />
        <Choice
          label="Start"
          value={start}
          onChange={(value) => {
            setStart(value)
            setProblem(null)
          }}
          items={[
            { value: UNSCHEDULED, label: look.unscheduled },
            ...starts.map((value) => ({ value, label: timeOf(value) })),
          ]}
          look={look}
        />
      </div>
      <p data-part="problem" role="alert">
        {problem}
      </p>
      <div data-part="buttons">
        <Dialog.Close data-part="cancel">Cancel</Dialog.Close>
        <button type="submit" data-part="save">
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}

/** The dialog that adds a task or edits one. Each vision draws it in its own style. */
export function TaskEditor({
  tide,
  editor,
  ...look
}: { readonly tide: Tide; readonly editor: Editor } & Look) {
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) editor.hide()
      }}
    >
      <Dialog.Portal container={look.container}>
        <Dialog.Backdrop className={look.backdropClassName} />
        <Dialog.Popup
          className={look.className}
          data-editor=""
          finalFocus={() =>
            document.querySelector<HTMLElement>(`[data-task="${editor.task?.id}"]`) ?? true
          }
        >
          <Dialog.Title data-part="title">
            {editor.task === undefined ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <EditorForm key={editor.turn} tide={tide} editor={editor} look={look} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
