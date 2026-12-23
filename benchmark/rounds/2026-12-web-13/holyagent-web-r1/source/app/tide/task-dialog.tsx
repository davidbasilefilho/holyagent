"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { Form } from "@base-ui/react/form"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type Category, CATEGORY_NAME, type Task } from "./data"
import { useRoot } from "./stage"
import type { Tide } from "./store"
import { length, STEP } from "./time"

/** The longest a task may be, in minutes. */
export const LONGEST = 240

interface Editing {
  readonly open: boolean
  readonly task: Task | null
  readonly session: number
}

/** Which task the form is open for, if any. */
export const useEditor = () => {
  const [editing, setEditing] = useState<Editing>({ open: false, task: null, session: 0 })
  const show = (task: Task | null) =>
    setEditing(({ session }) => ({ open: true, task, session: session + 1 }))
  return {
    editing,
    add: () => show(null),
    edit: (task: Task) => show(task),
    close: () => setEditing((current) => ({ ...current, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

/** A vision's own way of choosing a length. */
export type LengthInput = (props: {
  readonly minutes: number
  readonly category: Category
  readonly onChange: (minutes: number) => void
}) => ReactNode

/** A stepper that goes up and down by quarter hours. */
export const LengthStepper: LengthInput = ({ minutes, onChange }) => (
  <NumberField.Root
    className="stepper"
    value={minutes}
    min={STEP}
    max={LONGEST}
    step={STEP}
    snapOnStep
    onValueChange={(value) => onChange(value ?? STEP)}
    onValueCommitted={(value) =>
      onChange(Math.max(STEP, Math.round((value ?? STEP) / STEP) * STEP))
    }
  >
    <NumberField.Group className="stepper-group">
      <NumberField.Decrement className="stepper-button" aria-label="15 minutes shorter">
        <IconMinus size={18} aria-hidden="true" />
      </NumberField.Decrement>
      <NumberField.Input className="stepper-input" aria-label="Length in minutes" />
      <NumberField.Increment className="stepper-button" aria-label="15 minutes longer">
        <IconPlus size={18} aria-hidden="true" />
      </NumberField.Increment>
    </NumberField.Group>
    <span className="stepper-words">{length(minutes)}</span>
  </NumberField.Root>
)

function TaskForm({
  task,
  tide,
  mark,
  Length,
  onSaved,
}: {
  readonly task: Task | null
  readonly tide: Tide
  readonly mark: (category: Category) => ReactNode
  readonly Length: LengthInput
  readonly onSaved: (id: string) => void
}) {
  const [category, setCategory] = useState<Category>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  return (
    <Form
      className="task-form"
      onFormSubmit={(values) => {
        const draft = { title: String(values["title"]).trim(), category, minutes }
        if (task) {
          tide.update(task.id, draft)
          onSaved(task.id)
        } else onSaved(tide.add(draft))
      }}
    >
      <Field.Root
        name="title"
        className="field"
        validate={(value) =>
          typeof value !== "string" || value.trim() === "" ? "Give the task a name first." : null
        }
      >
        <Field.Label className="field-label">Task</Field.Label>
        <Field.Control
          className="field-input"
          defaultValue={task?.title ?? ""}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
          data-first=""
        />
        <Field.Error className="field-error" />
      </Field.Root>
      <Fieldset.Root className="field">
        <Fieldset.Legend className="field-label">Category</Fieldset.Legend>
        <RadioGroup
          className="kinds"
          aria-label="Category"
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
        >
          {CATEGORIES.map((kind) => (
            <label key={kind} className="kind" data-kind={kind}>
              <Radio.Root value={kind} className="kind-radio" />
              {mark(kind)}
              <span>{CATEGORY_NAME[kind]}</span>
            </label>
          ))}
        </RadioGroup>
      </Fieldset.Root>
      <Fieldset.Root className="field">
        <Fieldset.Legend className="field-label">Length</Fieldset.Legend>
        <Length minutes={minutes} category={category} onChange={setMinutes} />
      </Fieldset.Root>
      <div className="form-actions">
        <Dialog.Close className="button">Cancel</Dialog.Close>
        <button type="submit" className="button primary">
          {task ? "Save task" : "Add task"}
        </button>
      </div>
    </Form>
  )
}

/** The form that adds or edits a task, dressed by the vision it opens in. */
export function TaskDialog({
  editor,
  tide,
  mark,
  Length = LengthStepper,
  onSaved,
}: {
  readonly editor: Editor
  readonly tide: Tide
  /** The vision's sign for a category. */
  readonly mark: (category: Category) => ReactNode
  readonly Length?: LengthInput
  readonly onSaved?: (id: string) => void
}) {
  const root = useRoot()
  const popup = useRef<HTMLDivElement>(null)
  const { open, task, session } = editor.editing
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && editor.close()}>
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup
          ref={popup}
          className="dialog"
          initialFocus={() => popup.current?.querySelector<HTMLElement>("[data-first]") ?? true}
        >
          <div className="dialog-head">
            <Dialog.Title className="dialog-title">{task ? "Edit task" : "New task"}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <TaskForm
            key={session}
            task={task}
            tide={tide}
            mark={mark}
            Length={Length}
            onSaved={(id) => {
              editor.close()
              onSaved?.(id)
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
