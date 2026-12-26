"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import {
  IconAlertCircle,
  IconCheck,
  IconMinus,
  IconPlus,
  IconSelector,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, type FormEvent, type ReactNode, useId, useRef, useState } from "react"

import {
  CATEGORY_IDS,
  CATEGORY_NAMES,
  type CategoryId,
  type Draft,
  MAX_MINUTES,
  SLOT,
  type Task,
} from "./data"
import type { Tide } from "./store"
import { clashAt, clock, freeStarts, length, span } from "./time"

import styles from "./editor.module.css"

/** The editor's state: closed, open for a new task, or open on an existing one. */
export const useEditor = () => {
  const [state, setState] = useState<{ readonly open: boolean; readonly task: Task | null }>({
    open: false,
    task: null,
  })
  return {
    ...state,
    addTask: () => setState({ open: true, task: null }),
    editTask: (task: Task) => setState({ open: true, task }),
    setOpen: (open: boolean) => setState((current) => ({ ...current, open })),
  }
}

/** How a vision asks for a task's length: a counter, a slide or a row of sizes. */
type LengthControl = "counter" | "slide" | "sizes"

interface EditorProps {
  readonly tide: Tide
  readonly editor: ReturnType<typeof useEditor>
  /** The vision's class for the dialog: sets the editor's variables and its own details. */
  readonly theme: string | undefined
  readonly lengthAs: LengthControl
  /** The mark a vision gives a category: an icon, a square or a shape. */
  readonly mark: (category: CategoryId) => ReactNode
}

const SIZES = [15, 30, 45, 60, 90, 120] as const
const UNSCHEDULED = "none"

const LengthField = ({
  as,
  minutes,
  onChange,
}: {
  readonly as: LengthControl
  readonly minutes: number
  readonly onChange: (minutes: number) => void
}) => {
  const id = useId()
  if (as === "slide")
    return (
      <Slider.Root
        className={styles.field}
        value={minutes}
        min={SLOT}
        max={MAX_MINUTES}
        step={SLOT}
        largeStep={60}
        onValueChange={onChange}
      >
        <span className={styles.lengthHead}>
          <Slider.Label className={styles.label}>Length</Slider.Label>
          <output className={styles.lengthValue}>{length(minutes)}</output>
        </span>
        <Slider.Control className={styles.slider}>
          <Slider.Track className={styles.track}>
            <Slider.Indicator className={styles.indicator} />
            <Slider.Thumb className={styles.thumb} getAriaValueText={(_, value) => length(value)} />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    )
  if (as === "counter")
    return (
      <NumberField.Root
        className={styles.field}
        id={id}
        value={minutes}
        min={SLOT}
        max={MAX_MINUTES}
        step={SLOT}
        largeStep={60}
        snapOnStep
        onValueChange={(value) => onChange(value ?? SLOT)}
        onValueCommitted={(value) =>
          onChange(Math.max(SLOT, Math.round((value ?? SLOT) / SLOT) * SLOT))
        }
      >
        <label className={styles.label} htmlFor={id}>
          Length in minutes
        </label>
        <NumberField.Group className={styles.counter}>
          <NumberField.Decrement className={styles.counterButton} aria-label="15 minutes shorter">
            <IconMinus aria-hidden="true" size={18} />
          </NumberField.Decrement>
          <NumberField.Input className={styles.counterInput} />
          <NumberField.Increment className={styles.counterButton} aria-label="15 minutes longer">
            <IconPlus aria-hidden="true" size={18} />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
    )
  const sizes = SIZES.some((size) => size === minutes)
    ? [...SIZES]
    : [...SIZES, minutes].toSorted((a, b) => a - b)
  return (
    <div className={styles.field}>
      <span className={styles.label} id={id}>
        Size
      </span>
      <RadioGroup
        className={styles.sizes}
        aria-labelledby={id}
        value={minutes}
        onValueChange={onChange}
      >
        {sizes.map((size) => (
          <label key={size} className={styles.size}>
            <Radio.Root value={size} className={styles.sizeRadio}>
              <span
                className={styles.pebble}
                style={{ "--size": `${14 + Math.sqrt(size) * 2.4}px` } as CSSProperties}
              />
            </Radio.Root>
            {length(size)}
          </label>
        ))}
      </RadioGroup>
    </div>
  )
}

const EditorForm = ({ tide, editor, lengthAs, mark }: Omit<EditorProps, "theme">) => {
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 45)
  const [start, setStart] = useState(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)
  const categoryId = useId()

  const clash = start === null ? null : clashAt(tide.tasks, start, minutes, task?.id)
  const starts = freeStarts(tide.tasks, minutes, task?.id)
  const late = start !== null && clash === null && !starts.includes(start)
  const untitled = title.trim() === ""

  const save = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (untitled) return titleInput.current?.focus()
    if (clash !== null || late) return startButton.current?.focus()
    const draft: Draft = { title: title.trim(), category, minutes, start }
    if (task === null) tide.add(draft)
    else tide.edit(task.id, draft)
    editor.setOpen(false)
  }

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      <Field.Root className={styles.field} invalid={tried && untitled}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={titleInput}
          className={styles.input}
          value={title}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
          onValueChange={setTitle}
        />
        {tried && untitled && (
          <Field.Error match className={styles.error}>
            <IconAlertCircle aria-hidden="true" size={16} /> Give the task a name to save it.
          </Field.Error>
        )}
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id={categoryId}>
          Category
        </span>
        <RadioGroup
          className={styles.categories}
          aria-labelledby={categoryId}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORY_IDS.map((id) => (
            <label key={id} className={styles.category}>
              <Radio.Root value={id} className={styles.categoryRadio} />
              <span className={styles.mark}>{mark(id)}</span>
              {CATEGORY_NAMES[id]}
            </label>
          ))}
        </RadioGroup>
      </div>

      <LengthField as={lengthAs} minutes={minutes} onChange={setMinutes} />

      <Field.Root className={styles.field} invalid={clash !== null || late}>
        <Select.Root
          value={start === null ? UNSCHEDULED : String(start)}
          onValueChange={(value) =>
            setStart(value === null || value === UNSCHEDULED ? null : Number(value))
          }
        >
          <Select.Label className={styles.label}>Starts</Select.Label>
          <Select.Trigger ref={startButton} className={styles.select}>
            <Select.Value>
              {(value: string) => (value === UNSCHEDULED ? "Not scheduled" : clock(Number(value)))}
            </Select.Value>
            <Select.Icon className={styles.selectIcon}>
              <IconSelector aria-hidden="true" size={18} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Positioner
            className={styles.positioner}
            sideOffset={6}
            alignItemWithTrigger={false}
          >
            <Select.Popup className={styles.options}>
              <Select.Item value={UNSCHEDULED} className={styles.option}>
                <Select.ItemText>Not scheduled</Select.ItemText>
                <Select.ItemIndicator>
                  <IconCheck aria-hidden="true" size={16} />
                </Select.ItemIndicator>
              </Select.Item>
              {starts.map((entry) => (
                <Select.Item key={entry} value={String(entry)} className={styles.option}>
                  <Select.ItemText>{clock(entry)}</Select.ItemText>
                  <Select.ItemIndicator>
                    <IconCheck aria-hidden="true" size={16} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Popup>
          </Select.Positioner>
        </Select.Root>
        {(clash !== null || late) && (
          <Field.Error match className={styles.error}>
            <IconAlertCircle aria-hidden="true" size={16} />
            {clash === null
              ? " This runs past the end of the day. Pick an earlier time."
              : ` “${clash.title}” is there ${span(clash.start ?? 0, clash.minutes)}. Pick another time.`}
          </Field.Error>
        )}
      </Field.Root>

      <div className={styles.actions}>
        <button type="submit" className={styles.save}>
          {task === null ? "Add task" : "Save changes"}
        </button>
        <Dialog.Close className={styles.cancel}>Cancel</Dialog.Close>
      </div>
    </form>
  )
}

/** The dialog that adds or edits a task. Its behaviour is shared, its looks are each vision's own. */
export const TaskEditor = ({ theme, ...props }: EditorProps) => (
  <Dialog.Root open={props.editor.open} onOpenChange={props.editor.setOpen}>
    <Dialog.Portal className={theme}>
      <Dialog.Backdrop className={styles.backdrop} data-part="backdrop" />
      <Dialog.Popup className={styles.popup} data-part="popup">
        <div className={styles.head}>
          <Dialog.Title className={styles.title}>
            {props.editor.task === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <Dialog.Close className={styles.close} aria-label="Close">
            <IconX aria-hidden="true" size={20} />
          </Dialog.Close>
        </div>
        <EditorForm {...props} />
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
)
