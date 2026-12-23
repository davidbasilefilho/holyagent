"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import { IconCheck, IconChevronDown, IconMinus, IconPlus, IconX } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react"

import { CATEGORIES, CATEGORY_NAMES, type Category, DAY_END, DAY_START, STEP } from "./data"
import { conflictMessage, findConflict } from "./plan"
import { clock, duration } from "./time"
import type { Planner } from "./use-planner"

import styles from "./tide.module.css"

type LengthControl = "presets" | "slider" | "stepper"

const PRESETS = [15, 30, 45, 60, 90, 120] as const
const LONGEST = 240
const WAITING = "waiting"

interface LengthProps {
  readonly control: LengthControl
  readonly minutes: number
  readonly onChange: (minutes: number) => void
}

/** The task's length: a row of common lengths, a slider or a stepper, as the vision prefers. */
function LengthField({ control, minutes, onChange }: LengthProps) {
  const id = useId()
  if (control === "presets") {
    const lengths = [...new Set<number>([...PRESETS, minutes])].toSorted((a, b) => a - b)
    return (
      <div className={styles.field}>
        <span id={id} data-part="label">
          Length
        </span>
        <RadioGroup
          aria-labelledby={id}
          value={minutes}
          onValueChange={onChange}
          className={styles.choices}
          data-part="lengths"
        >
          {lengths.map((length) => (
            <Radio.Root
              key={length}
              value={length}
              data-part="length"
              style={{ "--length": length }}
            >
              {duration(length)}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
    )
  }
  if (control === "slider")
    return (
      <Slider.Root
        value={minutes}
        onValueChange={onChange}
        min={STEP}
        max={LONGEST}
        step={STEP}
        className={styles.field}
      >
        <div className={styles.row}>
          <Slider.Label data-part="label">Length</Slider.Label>
          <Slider.Value data-part="value">{() => duration(minutes)}</Slider.Value>
        </div>
        <Slider.Control className={styles.slider}>
          <Slider.Track data-part="track" className={styles.track}>
            <Slider.Indicator data-part="filled" />
            <Slider.Thumb
              data-part="thumb"
              getAriaValueText={(_formatted, value) => duration(value)}
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    )
  return (
    <NumberField.Root
      id={id}
      value={minutes}
      onValueChange={(value) => onChange(value ?? STEP)}
      min={STEP}
      max={LONGEST}
      step={STEP}
      snapOnStep
      className={styles.field}
    >
      <label htmlFor={id} data-part="label">
        Length in minutes
      </label>
      <NumberField.Group className={styles.stepper} data-part="stepper">
        <NumberField.Decrement data-part="step" aria-label="15 minutes shorter">
          <IconMinus aria-hidden="true" size={18} />
        </NumberField.Decrement>
        <NumberField.Input data-part="input" />
        <NumberField.Increment data-part="step" aria-label="15 minutes longer">
          <IconPlus aria-hidden="true" size={18} />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  )
}

interface FormProps {
  readonly planner: Planner
  readonly length: LengthControl
  readonly mark: (category: Category) => ReactNode
  readonly theme: string
}

function EditorForm({ planner, length, mark, theme }: FormProps) {
  const { editor, tasks, save, select, closeEditor } = planner
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)
  const categoryId = useId()
  const startErrorId = useId()

  const conflict =
    start === null ? undefined : findConflict(tasks, task?.id ?? null, start, minutes)
  const titleProblem = title.trim() === "" ? "Give the task a name." : null
  const startProblem =
    start !== null && start + minutes > DAY_END
      ? "This runs past midnight. Start earlier or make it shorter."
      : conflict
        ? conflictMessage(conflict)
        : null

  const starts = Array.from(
    { length: (DAY_END - DAY_START) / STEP },
    (_, slot) => DAY_START + slot * STEP,
  ).filter(
    (slot) =>
      slot === start ||
      (slot + minutes <= DAY_END &&
        findConflict(tasks, task?.id ?? null, slot, minutes) === undefined),
  )
  const items = [
    { value: WAITING, label: "Not scheduled yet" },
    ...starts.map((slot) => ({ value: String(slot), label: clock(slot) })),
  ]

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (titleProblem !== null) titleRef.current?.focus()
    else if (startProblem !== null) startRef.current?.focus()
    else {
      select(save(task, { title: title.trim(), category, minutes, start }))
      closeEditor()
    }
  }

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      <Field.Root invalid={tried && titleProblem !== null} className={styles.field}>
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          ref={titleRef}
          data-part="input"
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
          placeholder="What needs doing?"
        />
        <Field.Error match={tried && titleProblem !== null} data-part="error">
          {titleProblem}
        </Field.Error>
      </Field.Root>

      <LengthField control={length} minutes={minutes} onChange={setMinutes} />

      <div className={styles.field}>
        <span id={categoryId} data-part="label">
          Category
        </span>
        <RadioGroup
          aria-labelledby={categoryId}
          value={category}
          onValueChange={setCategory}
          className={styles.choices}
          data-part="categories"
        >
          {CATEGORIES.map((name) => (
            <Radio.Root key={name} value={name} data-part="category" data-category={name}>
              {mark(name)}
              {CATEGORY_NAMES[name]}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.field}>
        <Select.Root
          items={items}
          value={start === null ? WAITING : String(start)}
          onValueChange={(value) => setStart(value === WAITING ? null : Number(value))}
        >
          <Select.Label data-part="label">Start</Select.Label>
          <Select.Trigger
            ref={startRef}
            data-part="input"
            className={styles.trigger}
            aria-invalid={startProblem !== null}
            {...(startProblem === null ? {} : { "aria-describedby": startErrorId })}
          >
            <Select.Value />
            <Select.Icon>
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className={`${theme} ${styles.positioner}`}
              sideOffset={6}
              alignItemWithTrigger={false}
            >
              <Select.Popup data-part="options" className={styles.options}>
                <Select.List>
                  {items.map(({ value, label }) => (
                    <Select.Item
                      key={value}
                      value={value}
                      data-part="option"
                      className={styles.option}
                    >
                      <Select.ItemText>{label}</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck aria-hidden="true" size={16} />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <output id={startErrorId} data-part="error">
          {startProblem}
        </output>
      </div>

      <div className={styles.formActions}>
        <Dialog.Close data-part="secondary">Cancel</Dialog.Close>
        <button type="submit" data-part="primary">
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}

/**
 * The dialog that adds or edits a task. `theme` carries the vision's tokens into the portal, and
 * `className` its look; the parts are addressed by their `data-part`.
 */
export function TaskEditor({
  className,
  ...props
}: FormProps & { readonly className: string | undefined }) {
  const { editor, closeEditor } = props.planner
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => {
        if (!open) closeEditor()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`${props.theme} ${styles.backdrop}`} data-part="backdrop" />
        <Dialog.Popup className={`${props.theme} ${styles.editor} ${className}`}>
          <div className={styles.row}>
            <Dialog.Title data-part="title">
              {editor.task ? "Edit task" : "Add a task"}
            </Dialog.Title>
            <Dialog.Close data-part="close" aria-label="Close">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <EditorForm key={editor.key} {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
