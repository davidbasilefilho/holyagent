"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type ReactNode, type SubmitEvent, useRef, useState } from "react"

import {
  CATEGORIES,
  type CategoryId,
  clashWith,
  clock,
  freeStarts,
  MAX_MINUTES,
  SLOT,
  span,
  type Task,
} from "./model"
import { focusTask, rememberOrigin } from "./motion"
import type { Editor } from "./store"
import { useRoot, useTide, useTideStore } from "./tide"

import parts from "./parts.module.css"

const WAITS = "waits"
const LONGEST_TITLE = 80

const isCategory = (value: unknown): value is CategoryId =>
  CATEGORIES.some((category) => category.id === value)

const wholeSlots = (minutes: number | null) =>
  Math.min(MAX_MINUTES, Math.max(SLOT, Math.round((minutes ?? 30) / SLOT) * SLOT))

function TaskForm({
  task,
  mark,
  titleRef,
}: {
  readonly task: Task | undefined
  readonly mark: (category: CategoryId) => ReactNode
  readonly titleRef: React.RefObject<HTMLInputElement | null>
}) {
  const tide = useTideStore()
  const root = useRoot()
  const tasks = useTide((state) => state.tasks)
  const startRef = useRef<HTMLButtonElement>(null)
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)

  const id = task?.id ?? null
  const length = wholeSlots(minutes)
  const clash = start === null ? undefined : clashWith(tasks, id, start, length)
  const missing = title.trim() === ""
  const free = freeStarts(tasks, id, length)
  const starts =
    start === null || free.includes(start) ? free : [...free, start].toSorted((a, b) => a - b)
  const items = [
    { value: WAITS, label: "Not planned yet" },
    ...starts.map((time) => ({ value: String(time), label: clock(time) })),
  ]

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    if (missing) return titleRef.current?.focus()
    if (clash !== undefined) return startRef.current?.focus()
    const draft = { title: title.trim(), category, minutes: length, start }
    if (task === undefined) {
      const added = tide.add(draft)
      return focusTask(added.id)
    }
    rememberOrigin(task.id)
    tide.edit(task.id, draft)
  }

  return (
    <form className={parts["form"]} onSubmit={submit} noValidate>
      <Field.Root className={parts["field"]} invalid={tried && missing}>
        <Field.Label className={parts["label"]}>Task</Field.Label>
        <Field.Control
          ref={titleRef}
          className={parts["input"]}
          data-part="input"
          value={title}
          onValueChange={setTitle}
          maxLength={LONGEST_TITLE}
          placeholder="What needs doing"
          autoComplete="off"
        />
        <Field.Error className={parts["error"]} match={tried && missing}>
          Give the task a name
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={parts["field"]}
        render={
          <RadioGroup
            value={category}
            onValueChange={(value) => isCategory(value) && setCategory(value)}
          />
        }
      >
        <Fieldset.Legend className={parts["label"]}>Category</Fieldset.Legend>
        <div className={parts["choices"]}>
          {CATEGORIES.map((choice) => (
            <Field.Root key={choice.id} render={<span />}>
              <Field.Label className={parts["choice"]} data-part="choice">
                <Radio.Root value={choice.id} className={parts["radio"]} />
                {mark(choice.id)}
                {choice.name}
              </Field.Label>
            </Field.Root>
          ))}
        </div>
      </Fieldset.Root>

      <div className={parts["pair"]}>
        <Field.Root className={parts["field"]}>
          <Field.Label className={parts["label"]}>Length in minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => setMinutes(value ?? SLOT)}
            onValueCommitted={(value) => setMinutes(wholeSlots(value))}
            min={SLOT}
            max={MAX_MINUTES}
            step={SLOT}
            snapOnStep
          >
            <NumberField.Group className={parts["number"]} data-part="input">
              <NumberField.Decrement className={parts["step"]} aria-label="Shorter">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={parts["numberInput"]} />
              <NumberField.Increment className={parts["step"]} aria-label="Longer">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={parts["field"]} invalid={clash !== undefined}>
          <Select.Root
            items={items}
            value={start === null ? WAITS : String(start)}
            onValueChange={(value) =>
              setStart(value === null || value === WAITS ? null : Number(value))
            }
          >
            <Select.Label className={parts["label"]}>Starts at</Select.Label>
            <Select.Trigger ref={startRef} className={parts["select"]} data-part="input">
              <Select.Value />
              <Select.Icon className={parts["selectIcon"]}>
                <IconChevronDown size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal container={root}>
              <Select.Positioner
                className={parts["selectPlace"]}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={parts["selectPopup"]} data-part="menu">
                  <Select.List className={parts["selectList"]}>
                    {items.map((item) => (
                      <Select.Item
                        key={item.value}
                        value={item.value}
                        className={parts["selectItem"]}
                      >
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <Select.ItemIndicator className={parts["selectCheck"]}>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
          <Field.Error className={parts["error"]} match={clash !== undefined}>
            {clash === undefined || start === null
              ? ""
              : `Overlaps ${clash.title}, ${span(clash.start, clash.minutes)}. Pick another time.`}
          </Field.Error>
        </Field.Root>
      </div>

      <div className={parts["formActions"]}>
        <Dialog.Close className={parts["secondary"]} data-part="secondary">
          Cancel
        </Dialog.Close>
        <button type="submit" className={parts["primary"]} data-part="primary">
          {task === undefined ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** The form for a new task or a change to one. It keeps its content while it closes. */
export function TaskDialog({ mark }: { readonly mark: (category: CategoryId) => ReactNode }) {
  const tide = useTideStore()
  const root = useRoot()
  const editor = useTide((state) => state.editor)
  const tasks = useTide((state) => state.tasks)
  const titleRef = useRef<HTMLInputElement>(null)
  const [shown, setShown] = useState<Editor | null>(null)
  if (editor !== null && editor !== shown) setShown(editor)
  const task = tasks.find((other) => other.id === shown?.taskId)

  return (
    <Dialog.Root open={editor !== null} onOpenChange={(open) => !open && tide.closeEditor()}>
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className={parts["backdrop"]} data-part="backdrop" />
        <Dialog.Viewport className={parts["dialogPlace"]}>
          <Dialog.Popup className={parts["dialog"]} data-part="dialog" initialFocus={titleRef}>
            <Dialog.Title className={parts["dialogTitle"]} data-part="dialog-title">
              {shown?.taskId == null ? "New task" : "Edit task"}
            </Dialog.Title>
            <TaskForm key={shown?.taskId ?? "new"} task={task} mark={mark} titleRef={titleRef} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
