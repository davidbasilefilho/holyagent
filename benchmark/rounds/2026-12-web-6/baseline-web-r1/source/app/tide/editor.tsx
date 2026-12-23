"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useRef, useState } from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_LABEL,
  DAY_END,
  DAY_START,
  STEP,
  type Task,
} from "./data"
import { clock, reasonAgainst } from "./plan"
import type { Draft, Tide } from "./use-tide"

import shared from "./parts.module.css"

const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / STEP },
  (_, index) => DAY_START + index * STEP,
)

const LONGEST = 240

const toGrid = (minutes: number | null) =>
  Math.min(LONGEST, Math.max(STEP, Math.round((minutes ?? STEP) / STEP) * STEP))

/** What the editor is open for: a new task, or changes to one there is. */
export type Editing = { readonly task: Task | null } | null

interface EditorProps {
  readonly tide: Tide
  readonly editing: Editing
  readonly onClose: () => void
  /** Carries the vision's look into the dialog, which is drawn outside the vision's own element. */
  readonly className: string
  /** How this vision marks a category. */
  readonly mark: (category: Category) => ReactNode
  /** What a task without a start is called here: "In the inbox", "On the shelf". */
  readonly waiting: string
  readonly onSaved?: (id: string) => void
}

/** The dialog that adds a task or changes one. Each vision gives it its own look. */
export function Editor({ editing, onClose, className, onSaved, ...rest }: EditorProps) {
  // Keeps showing what it was open for while it closes.
  const [shown, setShown] = useState<{ readonly task: Task | null }>({ task: null })
  if (editing !== null && editing !== shown) setShown(editing)
  const savedId = useRef<string | null>(null)

  /** Gives the focus to the task that was just written, wherever it now stands. */
  const returnFocus = () => {
    const id = savedId.current ?? shown.task?.id
    savedId.current = null
    const place = id === undefined ? null : document.querySelector(`[data-task="${id}"]`)
    const button = place?.matches("button") === true ? place : place?.querySelector("button")
    return button instanceof HTMLElement ? button : true
  }

  return (
    <Dialog.Root open={editing !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${shared.backdrop} ${className}`} data-part="backdrop" />
        <Dialog.Popup
          className={`${shared.dialog} ${className}`}
          data-part="dialog"
          finalFocus={returnFocus}
        >
          <Dialog.Title data-part="dialog-title">
            {shown.task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <Form
            key={shown.task?.id ?? "new"}
            task={shown.task}
            onClose={onClose}
            className={className}
            {...rest}
            onSaved={(id) => {
              savedId.current = id
              onSaved?.(id)
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Form({
  tide,
  task,
  onClose,
  className,
  mark,
  waiting,
  onSaved,
}: Omit<EditorProps, "editing"> & { readonly task: Task | null }) {
  const [title, setTitle] = useState(task?.title ?? "")
  // What is being typed, which may be off the quarter-hour grid until it is finished.
  const [typed, setTyped] = useState<number | null>(task?.minutes ?? 30)
  const minutes = toGrid(typed)
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)

  const missing = title.trim() === ""
  const clash = start === null ? null : reasonAgainst(tide.tasks, task?.id, start, minutes)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (missing || clash !== null) return
    const draft: Draft = { title: title.trim(), category, minutes, start }
    let id = task?.id
    if (id === undefined) id = tide.add(draft)
    else tide.edit(id, draft)
    onSaved?.(id)
    onClose()
  }

  const items = [
    { value: null, label: waiting },
    ...STARTS.map((value) => ({ value, label: clock(value) })),
  ]

  return (
    <form className={shared.form} onSubmit={submit} noValidate>
      <Field.Root className={shared.field} invalid={tried && missing}>
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          data-part="input"
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          placeholder="Water the plants"
        />
        <Field.Error data-part="error" match={tried && missing}>
          Give the task a name
        </Field.Error>
      </Field.Root>

      <div className={shared.pair}>
        <Field.Root className={shared.field}>
          <Field.Label data-part="label">Minutes</Field.Label>
          <NumberField.Root
            value={typed}
            onValueChange={setTyped}
            onValueCommitted={(value) => setTyped(toGrid(value))}
            min={STEP}
            max={LONGEST}
            step={STEP}
            smallStep={STEP}
            style={{ width: "100%" }}
          >
            <NumberField.Group className={shared.stepper} data-part="stepper">
              <NumberField.Decrement aria-label="15 minutes less">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input />
              <NumberField.Increment aria-label="15 minutes more">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={shared.field} invalid={clash !== null}>
          <Select.Root
            items={items}
            value={start}
            onValueChange={(value: number | null) => setStart(value)}
          >
            <Select.Label data-part="label">Starts</Select.Label>
            <Select.Trigger className={shared.select} data-part="input">
              <Select.Value />
              <Select.Icon>
                <IconSelector size={16} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={`${shared.positioner} ${className}`}
                data-part="positioner"
                alignItemWithTrigger={false}
                sideOffset={4}
              >
                <Select.Popup className={shared.options} data-part="options">
                  <Select.List>
                    {items.map((item) => (
                      <Select.Item
                        key={item.label}
                        value={item.value}
                        className={shared.option}
                        data-part="option"
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      </div>
      <p role="alert" data-part="error" data-clash="">
        {clash}
      </p>

      <Fieldset.Root
        className={shared.field}
        render={
          <RadioGroup value={category} onValueChange={(value) => setCategory(value as Category)} />
        }
      >
        <Fieldset.Legend data-part="label">Category</Fieldset.Legend>
        <div className={shared.choices}>
          {CATEGORIES.map((option) => (
            <Radio.Root key={option} value={option} className={shared.choice} data-part="choice">
              {mark(option)}
              <span>{CATEGORY_LABEL[option]}</span>
            </Radio.Root>
          ))}
        </div>
      </Fieldset.Root>

      <div className={shared.end}>
        <button type="button" data-part="cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" data-part="save">
          {task === null ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}
