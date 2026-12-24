"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type ReactNode, useId, useRef, useState } from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  SLOT,
  type Task,
} from "./data"
import { clockTime, cx } from "./format"
import type { Styles } from "./parts"
import { clashAt, type Planner } from "./planner"

import base from "./base.module.css"

const MAX_MINUTES = 240
const LATER = "later"

/** Whether the task form is open, and for which task: none means a new one. */
export const useEditor = () => {
  const [editor, setEditor] = useState<{ open: boolean; id: string | null; turn: number }>({
    open: false,
    id: null,
    turn: 0,
  })
  return {
    ...editor,
    add: () => setEditor(({ turn }) => ({ open: true, id: null, turn: turn + 1 })),
    edit: (id: string) => setEditor(({ turn }) => ({ open: true, id, turn: turn + 1 })),
    close: () => setEditor((current) => ({ ...current, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

interface FormProps {
  readonly planner: Planner
  readonly tasks: ReadonlyArray<Task>
  readonly task: Task | undefined
  readonly styles: Styles
  readonly mark: (category: Category) => ReactNode
  readonly onClose: () => void
}

const TaskForm = ({ planner, tasks, task, styles, mark, onClose }: FormProps) => {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState<string>(task?.start?.toString() ?? LATER)
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const startTrigger = useRef<HTMLButtonElement>(null)
  const kindLabel = useId()
  const startError = useId()

  const id = task?.id ?? null
  const length = Math.min(MAX_MINUTES, Math.max(SLOT, Math.round((minutes ?? SLOT) / SLOT) * SLOT))
  const at = start === LATER ? null : Number(start)
  const clash = at === null ? null : clashAt(tasks, id, at, length)
  const problem =
    at !== null && at + length > DAY_END
      ? "That runs past midnight. Pick an earlier start."
      : clash === null
        ? null
        : `${clash.title} is there. Pick another time.`
  const nameless = title.trim() === ""
  const times = Array.from({ length: (DAY_END - DAY_START) / SLOT }, (_, i) => DAY_START + i * SLOT)
  const items = [
    { value: LATER, label: "Not scheduled" },
    ...times.map((time) => ({ value: String(time), label: clockTime(time) })),
  ]

  const save = () => {
    setTried(true)
    if (nameless) return titleInput.current?.focus()
    if (problem !== null) return startTrigger.current?.focus()
    const draft = { title: title.trim(), category, minutes: length, start: at }
    if (id === null) planner.add(draft)
    else planner.edit(id, draft)
    onClose()
  }

  return (
    <form
      noValidate
      className={cx(base.form, styles["form"])}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Field.Root className={base.field} invalid={tried && nameless}>
        <Field.Label className={styles["fieldLabel"]}>Task</Field.Label>
        <Field.Control
          ref={titleInput}
          autoComplete="off"
          className={cx(base.input, styles["input"])}
          placeholder="What needs doing"
          value={title}
          onValueChange={setTitle}
        />
        <Field.Error match={tried && nameless} className={cx(base.error, styles["error"])}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={base.field}>
        <span id={kindLabel} className={styles["fieldLabel"]}>
          Kind
        </span>
        <RadioGroup
          aria-labelledby={kindLabel}
          className={cx(base.choices, styles["choices"])}
          value={category}
          onValueChange={(value: Category) => setCategory(value)}
        >
          {CATEGORIES.map((entry) => (
            // The radio covers its label, so the whole chip takes the press and shows the focus.
            <label
              key={entry}
              className={cx(base.choice, styles["choice"])}
              data-kind={entry}
              data-checked={category === entry ? "" : undefined}
            >
              {mark(entry)}
              {CATEGORY_NAMES[entry]}
              <Radio.Root value={entry} />
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={base.pair}>
        <Field.Root className={base.field}>
          <Field.Label className={styles["fieldLabel"]}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={setMinutes}
            onValueCommitted={() => setMinutes(length)}
            min={SLOT}
            max={MAX_MINUTES}
            step={SLOT}
            snapOnStep
          >
            <NumberField.Group className={cx(base.stepper, styles["stepper"])}>
              <NumberField.Decrement aria-label="15 minutes less">
                <IconMinus size={18} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input />
              <NumberField.Increment aria-label="15 minutes more">
                <IconPlus size={18} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <div className={base.field}>
          <Select.Root
            items={items}
            value={start}
            onValueChange={(value) => setStart(value ?? LATER)}
          >
            <Select.Label className={styles["fieldLabel"]}>Start</Select.Label>
            <Select.Trigger
              ref={startTrigger}
              className={cx(base.select, styles["select"])}
              aria-invalid={tried && problem !== null}
              aria-describedby={tried && problem !== null ? startError : undefined}
            >
              <Select.Value />
              <Select.Icon>
                <IconSelector size={18} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner className={base.layer} sideOffset={4} alignItemWithTrigger={false}>
                <Select.Popup className={cx(base.popup, styles["popup"])}>
                  <Select.List>
                    {items.map(({ value, label }) => {
                      const time = value === LATER ? null : Number(value)
                      const free =
                        time === null ||
                        (time + length <= DAY_END && clashAt(tasks, id, time, length) === null)
                      return (
                        <Select.Item
                          key={value}
                          value={value}
                          disabled={!free}
                          className={cx(base.option, styles["option"])}
                        >
                          <Select.ItemText>{label}</Select.ItemText>
                          {!free && <span>No room</span>}
                        </Select.Item>
                      )
                    })}
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
        {tried && problem !== null && (
          <p
            id={startError}
            role="alert"
            className={cx(base.error, styles["error"])}
            style={{ gridColumn: "1 / -1" }}
          >
            {problem}
          </p>
        )}
      </div>

      <div className={cx(base.actions, styles["dialogActions"])}>
        <Dialog.Close className={cx(base.button, styles["button"])}>Cancel</Dialog.Close>
        <button type="submit" className={cx(base.button, styles["button"], styles["primary"])}>
          {id === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** The form that adds or edits a task, dressed by the vision that shows it. */
export const TaskDialog = ({
  planner,
  tasks,
  editor,
  styles,
  mark,
}: {
  readonly planner: Planner
  readonly tasks: ReadonlyArray<Task>
  readonly editor: Editor
  readonly styles: Styles
  /** The mark a vision gives a kind of task: an icon, a square, a shape. */
  readonly mark: (category: Category) => ReactNode
}) => (
  <Dialog.Root
    open={editor.open}
    onOpenChange={(open) => {
      if (!open) editor.close()
    }}
  >
    <Dialog.Portal>
      <Dialog.Backdrop className={cx(base.backdrop, styles["backdrop"])} />
      <Dialog.Popup className={cx(base.dialog, styles["dialog"])}>
        <Dialog.Title className={styles["dialogTitle"]}>
          {editor.id === null ? "New task" : "Edit task"}
        </Dialog.Title>
        <TaskForm
          key={editor.turn}
          planner={planner}
          tasks={tasks}
          task={tasks.find((task) => task.id === editor.id)}
          styles={styles}
          mark={mark}
          onClose={editor.close}
        />
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
)
