"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP, type Task } from "./data"
import { conflictAt, type Tide } from "./store"
import { clockTime, length } from "./time"

import styles from "./task-form.module.css"

/** What the form is open for. It stays set while the dialog closes, so the content does not jump. */
export interface Editing {
  readonly open: boolean
  /** The task to edit, or null to add one. */
  readonly task: Task | null
  /** Counts the openings, so each one starts from fresh fields. */
  readonly round: number
}

export const useEditor = () => {
  const [editing, setEditing] = useState<Editing>({ open: false, task: null, round: 0 })
  const open = (task: Task | null) =>
    setEditing((before) => ({ open: true, task, round: before.round + 1 }))
  return {
    editing,
    add: () => open(null),
    edit: (task: Task) => open(task),
    close: () => setEditing((before) => ({ ...before, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface TaskDialogProps {
  readonly tide: Tide
  readonly editor: Editor
  /** The vision's root: the dialog renders inside it and takes its type and colors from there. */
  readonly container: HTMLElement | null
  /** The vision's own styles for the form, set on the dialog and on the menu of start times. */
  readonly theme?: string | undefined
  /** How the vision marks a category. */
  readonly mark: (category: CategoryId) => ReactNode
  /** Pick a length from fixed steps, or slide to it. */
  readonly lengths: "steps" | "slider"
  readonly backdrop?: string | undefined
  /** What the vision calls a task without a time, as in "On the shelf". */
  readonly unscheduled: string
  /** Shown beside the length, such as a pebble of that size. */
  readonly preview?: (minutes: number, category: CategoryId) => ReactNode
}

/** Adds a task or edits one: its name, category, length and start. */
export function TaskDialog(props: TaskDialogProps) {
  const { editor, container, theme, backdrop } = props
  const { editing } = editor
  return (
    <Dialog.Root open={editing.open} onOpenChange={(open) => (open ? undefined : editor.close())}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={`${styles["backdrop"]} ${backdrop ?? ""}`} />
        <Dialog.Viewport className={styles["viewport"] ?? ""}>
          <Dialog.Popup className={`${styles["popup"]} ${theme ?? ""}`} data-part="popup">
            <header className={styles["header"]}>
              <Dialog.Title className={styles["title"] ?? ""} data-part="title">
                {editing.task === null ? "New task" : "Edit task"}
              </Dialog.Title>
              <Dialog.Close className={styles["close"] ?? ""} aria-label="Close">
                <IconX aria-hidden="true" size={20} />
              </Dialog.Close>
            </header>
            <TaskFieldsForm key={editing.round} {...props} />
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const LENGTHS = [15, 30, 45, 60, 75, 90, 120] as const
const LONGEST = 180
const UNSCHEDULED = "none"

function TaskFieldsForm({
  tide,
  editor,
  container,
  theme,
  mark,
  lengths,
  unscheduled,
  preview,
}: TaskDialogProps) {
  const { task } = editor.editing
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [duration, setDuration] = useState(task?.duration ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const titleField = useRef<HTMLInputElement>(null)
  const startField = useRef<HTMLButtonElement>(null)
  const categoryLabel = useId()
  const lengthLabel = useId()

  const id = task?.id ?? null
  const blocked =
    start === null
      ? null
      : start + duration > DAY_END
        ? "The day ends before that"
        : (conflictAt(tide.tasks, id, start, duration)?.title ?? null)
  const starts = Array.from(
    { length: (DAY_END - DAY_START) / STEP },
    (_, index) => DAY_START + index * STEP,
  ).filter(
    (minute) =>
      minute === start ||
      (minute + duration <= DAY_END && conflictAt(tide.tasks, id, minute, duration) === undefined),
  )
  const items = [
    { value: UNSCHEDULED, label: unscheduled },
    ...starts.map((minute) => ({ value: String(minute), label: clockTime(minute) })),
  ]
  const untitled = tried && title.trim() === ""

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (title.trim() === "") return titleField.current?.focus()
    if (blocked !== null) return startField.current?.focus()
    const fields = { title: title.trim(), category, duration, start }
    if (task === null) tide.add(fields)
    else tide.edit(task.id, fields)
    editor.close()
  }

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"] ?? ""} invalid={untitled}>
        <Field.Label className={styles["label"] ?? ""}>Task</Field.Label>
        <Field.Control
          ref={titleField}
          className={styles["input"] ?? ""}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles["error"] ?? ""} match={untitled}>
          Give the task a name
        </Field.Error>
      </Field.Root>

      <div className={styles["field"]}>
        <span className={styles["label"]} id={categoryLabel}>
          Category
        </span>
        <RadioGroup
          className={styles["choices"] ?? ""}
          aria-labelledby={categoryLabel}
          value={category}
          onValueChange={(value) => setCategory(value)}
        >
          {CATEGORIES.map((entry) => (
            <Radio.Root
              key={entry.id}
              value={entry.id}
              className={styles["choice"] ?? ""}
              aria-label={entry.name}
            >
              {mark(entry.id)}
              {entry.name}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      {lengths === "steps" ? (
        <div className={styles["field"]}>
          <span className={styles["label"]} id={lengthLabel}>
            Length in minutes
          </span>
          <RadioGroup
            className={styles["steps"] ?? ""}
            aria-labelledby={lengthLabel}
            value={duration}
            onValueChange={(value) => setDuration(value)}
          >
            {LENGTHS.map((minutes) => (
              <Radio.Root
                key={minutes}
                value={minutes}
                className={styles["choice"] ?? ""}
                aria-label={`${minutes}`}
              >
                {minutes}
              </Radio.Root>
            ))}
          </RadioGroup>
        </div>
      ) : (
        <Slider.Root
          className={styles["field"] ?? ""}
          value={duration}
          onValueChange={(value) => setDuration(value)}
          min={STEP}
          max={LONGEST}
          step={STEP}
        >
          <div className={styles["between"]}>
            <Slider.Label className={styles["label"] ?? ""}>Length</Slider.Label>
            <span className={styles["value"]}>{length(duration)}</span>
          </div>
          <div className={styles["slide"]}>
            <Slider.Control className={styles["control"] ?? ""}>
              <Slider.Track className={styles["track"] ?? ""}>
                <Slider.Indicator className={styles["indicator"] ?? ""} />
                <Slider.Thumb
                  className={styles["thumb"] ?? ""}
                  getAriaValueText={(_, value) => length(value)}
                />
              </Slider.Track>
            </Slider.Control>
            {preview?.(duration, category)}
          </div>
        </Slider.Root>
      )}

      <div className={styles["field"]}>
        <Select.Root
          items={items}
          value={start === null ? UNSCHEDULED : String(start)}
          onValueChange={(value) =>
            setStart(value === null || value === UNSCHEDULED ? null : Number(value))
          }
        >
          <Select.Label className={styles["label"] ?? ""}>Starts at</Select.Label>
          <Select.Trigger
            ref={startField}
            className={styles["trigger"] ?? ""}
            aria-invalid={blocked !== null}
          >
            <Select.Value />
            <Select.Icon className={styles["chevron"] ?? ""}>
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal container={container}>
            <Select.Positioner
              className={styles["positioner"] ?? ""}
              sideOffset={6}
              alignItemWithTrigger={false}
            >
              <Select.Popup className={`${styles["menu"]} ${theme ?? ""}`} data-part="menu">
                <Select.List className={styles["list"] ?? ""}>
                  {items.map((item) => (
                    <Select.Item
                      key={item.value}
                      value={item.value}
                      className={styles["item"] ?? ""}
                    >
                      <Select.ItemText>{item.label}</Select.ItemText>
                      <Select.ItemIndicator className={styles["check"] ?? ""}>
                        <IconCheck aria-hidden="true" size={16} />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        {blocked === null || start === null ? null : (
          <p className={styles["error"]} role="alert">
            {`${clockTime(start)} is too tight for ${length(duration)}: ${blocked}. Pick another start or a shorter length.`}
          </p>
        )}
      </div>

      <footer className={styles["footer"]}>
        <Dialog.Close className={styles["quiet"] ?? ""} data-part="quiet">
          Cancel
        </Dialog.Close>
        <button type="submit" className={styles["save"]} data-part="save">
          {task === null ? "Add task" : "Save task"}
        </button>
      </footer>
    </form>
  )
}
