"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useRef, useState } from "react"

import { CATEGORIES, type Category, CATEGORY_NAME, MAX_MINUTES, STEP, type Task } from "./data"
import type { Draft } from "./planner"
import { clock, freeStarts, span } from "./time"
import type { Tide } from "./use-tide"

const DURATIONS = [15, 30, 45, 60, 90, 120] as const
const WAITING = "waiting"

export interface EditorClasses {
  readonly backdrop: string | undefined
  readonly popup: string | undefined
  readonly field: string | undefined
  readonly input: string | undefined
  readonly choices: string | undefined
  readonly choice: string | undefined
  readonly stepper: string | undefined
  readonly trigger: string | undefined
  readonly list: string | undefined
  readonly option: string | undefined
  readonly error: string | undefined
  readonly actions: string | undefined
  readonly secondary: string | undefined
  readonly primary: string | undefined
}

interface EditorProps {
  readonly tide: Tide
  readonly theme: string
  readonly classes: EditorClasses
  /** How a vision marks a category: a square, an icon, a shape. */
  readonly mark: (category: Category) => ReactNode
  /** Pick a length from a few, or step it by a quarter of an hour. */
  readonly length: "choices" | "stepper"
  /** Draws a length in a vision that shows it as a size. */
  readonly lengthMark?: (minutes: number) => ReactNode
}

/** The dialog that adds a task or edits one. */
export function TaskEditor({ tide, theme, classes, ...rest }: EditorProps) {
  const { editing } = tide
  const saved = useRef<string | null>(null)
  const first = useRef<HTMLInputElement>(null)
  const task = tide.find(editing?.id)
  // The words stay put while the closed dialog fades.
  const [title, setTitle] = useState("Add a task")
  const wanted = editing === null ? title : editing.id === null ? "Add a task" : "Edit task"
  if (wanted !== title) setTitle(wanted)

  return (
    <Dialog.Root
      open={editing !== null}
      onOpenChange={(open) => {
        if (!open) tide.closeEditor()
      }}
    >
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={classes.backdrop} />
        <Dialog.Popup
          className={classes.popup}
          initialFocus={first}
          finalFocus={() => {
            const id = saved.current
            saved.current = null
            return id === null
              ? true
              : (document.querySelector<HTMLElement>(`[data-task="${id}"]`) ?? true)
          }}
        >
          <Dialog.Title>{title}</Dialog.Title>
          <EditorForm
            tide={tide}
            theme={theme}
            classes={classes}
            task={task}
            first={first}
            onSave={(draft) => {
              saved.current = tide.save(draft)
            }}
            {...rest}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function EditorForm({
  tide,
  theme,
  classes,
  mark,
  length,
  lengthMark,
  task,
  first,
  onSave,
}: EditorProps & {
  readonly task: Task | undefined
  readonly first: React.RefObject<HTMLInputElement | null>
  readonly onSave: (draft: Draft) => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "writing")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task === undefined || task.start === null ? WAITING : String(task.start),
  )
  const [tried, setTried] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  const free = freeStarts(tide.tasks, { id: task?.id, minutes })
  const noTitle = title.trim() === ""
  const taken = start !== WAITING && !free.includes(Number(start))
  const lengths = DURATIONS.some((entry) => entry === task?.minutes)
    ? DURATIONS
    : [...DURATIONS, task?.minutes ?? 30]
        .toSorted((a, b) => a - b)
        .filter((entry, index, all) => all.indexOf(entry) === index)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (noTitle) first.current?.focus()
    else if (taken) trigger.current?.focus()
    else
      onSave({
        title: title.trim(),
        category,
        minutes,
        start: start === WAITING ? null : Number(start),
      })
  }

  const starts = [
    { value: WAITING, label: "Not yet, keep it waiting" },
    ...(taken ? [{ value: start, label: `${clock(Number(start))}, taken` }] : []),
    ...free.map((entry) => ({ value: String(entry), label: clock(entry) })),
  ]

  return (
    <form onSubmit={submit} noValidate>
      <Field.Root className={classes.field} invalid={tried && noTitle}>
        <Field.Label>Name</Field.Label>
        <Field.Control
          ref={first}
          className={classes.input}
          value={title}
          onValueChange={setTitle}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
          required
        />
        <Field.Error className={classes.error} match={tried && noTitle}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={classes.field}>
        <span id="editor-category">Category</span>
        <RadioGroup
          className={classes.choices}
          aria-labelledby="editor-category"
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map((entry) => (
            <Radio.Root key={entry} value={entry} className={classes.choice} data-category={entry}>
              {mark(entry)}
              {CATEGORY_NAME[entry]}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      {length === "choices" ? (
        <div className={classes.field}>
          <span id="editor-length">Length</span>
          <RadioGroup
            className={classes.choices}
            aria-labelledby="editor-length"
            value={minutes}
            onValueChange={setMinutes}
          >
            {lengths.map((entry) => (
              <Radio.Root key={entry} value={entry} className={classes.choice} data-length={entry}>
                {lengthMark?.(entry)}
                {span(entry)}
              </Radio.Root>
            ))}
          </RadioGroup>
        </div>
      ) : (
        <Field.Root className={classes.field}>
          <Field.Label>Length</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => {
              if (value !== null) setMinutes(Math.max(STEP, Math.round(value / STEP) * STEP))
            }}
            min={STEP}
            max={MAX_MINUTES}
            step={STEP}
            smallStep={STEP}
            snapOnStep
            locale="en-GB"
            format={{ style: "unit", unit: "minute", unitDisplay: "short" }}
          >
            <NumberField.Group className={classes.stepper}>
              <NumberField.Decrement aria-label="Shorter">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input />
              <NumberField.Increment aria-label="Longer">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>
      )}

      <Field.Root className={classes.field} invalid={tried && taken}>
        <Field.Label nativeLabel={false} render={<div />}>
          Start
        </Field.Label>
        <Select.Root
          items={starts}
          value={start}
          onValueChange={(value) => setStart(value ?? WAITING)}
        >
          <Select.Trigger ref={trigger} className={classes.trigger}>
            <Select.Value />
            <Select.Icon>
              <IconChevronDown size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal className={theme}>
            <Select.Positioner sideOffset={4} alignItemWithTrigger={false} style={{ zIndex: 80 }}>
              <Select.Popup className={classes.list}>
                {starts.map((entry) => (
                  <Select.Item key={entry.value} value={entry.value} className={classes.option}>
                    <Select.ItemText>{entry.label}</Select.ItemText>
                    <Select.ItemIndicator>
                      <IconCheck size={16} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <Field.Error className={classes.error} match={tried && taken}>
          It does not fit there with this length. Pick a free time.
        </Field.Error>
      </Field.Root>

      <div className={classes.actions}>
        <Dialog.Close className={classes.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={classes.primary}>
          {task === undefined ? "Add task" : "Save changes"}
        </button>
      </div>
    </form>
  )
}
