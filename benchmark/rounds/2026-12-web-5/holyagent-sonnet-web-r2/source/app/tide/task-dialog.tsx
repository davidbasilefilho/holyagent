"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Fieldset } from "@base-ui/react/fieldset"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector, IconX } from "@tabler/icons-react"
import { type ReactNode, type SyntheticEvent, useState } from "react"

import { CATEGORIES, CATEGORY_IDS, type CategoryId, DAY_END, SLOT, type Task } from "./data"
import type { Look } from "./parts"
import { blockerAt, type Draft, freeFrom, STARTS } from "./planner"
import { clock, span } from "./time"
import { focusTask, type Planner } from "./use-planner"

/** What the dialog is open for: a new task, or one that is changed. */
export type Editing = { readonly task: Task | null } | null

interface FormProps {
  readonly planner: Planner
  readonly task: Task | null
  readonly look: Look
  readonly mark: (category: CategoryId) => ReactNode
  readonly onDone: () => void
}

const WAITING = "waiting"
const MAX_LENGTH = 240

const START_ITEMS = [
  { value: WAITING, label: "Not yet" },
  ...STARTS.map((start) => ({ value: String(start), label: clock(start) })),
]

function TaskForm({ planner, task, look, mark, onDone }: FormProps) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 45)
  const [start, setStart] = useState(task?.start ?? null)
  const [tried, setTried] = useState(false)

  const id = task?.id ?? null
  const blocker = start === null ? undefined : blockerAt(planner.tasks, id, start, duration)
  const free =
    start === null || blocker === undefined ? null : freeFrom(planner.tasks, id, start, duration, 1)
  const startError =
    start === null
      ? undefined
      : start + duration > DAY_END
        ? `That ends after ${clock(DAY_END)}, when the day closes.`
        : blocker === undefined || blocker.start === null
          ? undefined
          : `“${blocker.title}” is on ${span(blocker.start, blocker.duration)}.${free === null ? "" : ` The next free start is ${clock(free)}.`}`
  const titleError = tried && title.trim() === "" ? "Give the task a name." : undefined

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTried(true)
    const form = event.currentTarget
    if (title.trim() === "" || startError !== undefined) {
      const name = title.trim() === "" ? "title" : "start"
      form.querySelector<HTMLElement>(`[data-field=${name}]`)?.focus()
      return
    }
    const draft: Draft = { title: title.trim(), category, duration, start }
    if (task === null) focusTask(planner.add(draft))
    else planner.edit(task, draft)
    onDone()
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field.Root className={look.field} invalid={titleError !== undefined}>
        <Field.Label className={look.label}>Task</Field.Label>
        <Field.Control
          className={look.input}
          data-field="title"
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={look.error} match={titleError !== undefined}>
          {titleError}
        </Field.Error>
      </Field.Root>

      <Fieldset.Root
        className={look.field}
        render={<RadioGroup value={category} onValueChange={setCategory} />}
      >
        <Fieldset.Legend className={look.label}>Category</Fieldset.Legend>
        <div className={look.choices}>
          {CATEGORY_IDS.map((option) => (
            <Field.Root key={option} render={<span />}>
              <Field.Label className={look.choice} data-chosen={option === category || undefined}>
                <Radio.Root value={option} />
                {mark(option)}
                {CATEGORIES[option]}
              </Field.Label>
            </Field.Root>
          ))}
        </div>
      </Fieldset.Root>

      <div className={look.pair}>
        <Field.Root className={look.field}>
          <NumberField.Root
            value={duration}
            onValueChange={(value) =>
              setDuration(
                Math.min(MAX_LENGTH, Math.max(SLOT, Math.round((value ?? SLOT) / SLOT) * SLOT)),
              )
            }
            min={SLOT}
            max={MAX_LENGTH}
            step={SLOT}
          >
            <Field.Label className={look.label}>Minutes</Field.Label>
            <NumberField.Group className={look.stepper}>
              <NumberField.Decrement className={look.step} aria-label="15 minutes less">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={look.number} />
              <NumberField.Increment className={look.step} aria-label="15 minutes more">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={look.field} invalid={startError !== undefined}>
          <Select.Root
            items={START_ITEMS}
            value={start === null ? WAITING : String(start)}
            onValueChange={(value) =>
              setStart(value === null || value === WAITING ? null : Number(value))
            }
          >
            <Select.Label className={look.label}>On the timeline</Select.Label>
            <Select.Trigger className={look.select} data-field="start">
              <Select.Value />
              <Select.Icon>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner sideOffset={6} alignItemWithTrigger={false} style={{ zIndex: 80 }}>
                <Select.Popup className={look.list}>
                  <Select.List>
                    {START_ITEMS.map((item) => (
                      <Select.Item key={item.value} value={item.value} className={look.option}>
                        <Select.ItemText>{item.label}</Select.ItemText>
                        <Select.ItemIndicator>
                          <IconCheck size={16} aria-hidden="true" />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      </div>
      <output className={look.error}>{startError ?? ""}</output>

      <div className={look.actions}>
        <Dialog.Close className={look.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={look.primary}>
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** The dialog that adds a task or changes one. */
export function TaskDialog({
  planner,
  editing,
  look,
  mark,
  onClose,
}: {
  readonly planner: Planner
  readonly editing: Editing
  readonly look: Look
  readonly mark: (category: CategoryId) => ReactNode
  readonly onClose: () => void
}) {
  // The last form stays drawn while the dialog fades out.
  const [shown, setShown] = useState<Editing>(null)
  if (editing !== null && editing !== shown) setShown(editing)
  const task = shown?.task ?? null
  return (
    <Dialog.Root open={editing !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={look.backdrop} />
        <Dialog.Popup className={look.popup}>
          <Dialog.Title className={look.title}>
            {task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Close className={look.close} aria-label="Close">
            <IconX size={20} aria-hidden="true" />
          </Dialog.Close>
          <TaskForm planner={planner} task={task} look={look} mark={mark} onDone={onClose} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
