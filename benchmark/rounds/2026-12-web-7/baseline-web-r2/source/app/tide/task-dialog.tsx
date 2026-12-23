"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { IconCheck, IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react"

import { CATEGORIES, type Category, type Task } from "./data"
import type { TaskDraft } from "./state"
import type { Styles } from "./styles"
import { clock, DAY_END, DAY_START, duration, SLOT } from "./time"
import { focusTask, type Tide } from "./use-tide"

const LENGTHS = [15, 30, 45, 60, 90, 120]
const WAITING = "waiting"

interface EditorState {
  readonly open: boolean
  /** The task being edited, or null for a new one. */
  readonly task: Task | null
  /** Grows with each opening, so the form starts afresh. */
  readonly turn: number
}

/** Opens and closes the dialog a task is written in. */
export const useEditor = () => {
  const [state, setState] = useState<EditorState>({ open: false, task: null, turn: 0 })
  return {
    ...state,
    add: () => setState(({ turn }) => ({ open: true, task: null, turn: turn + 1 })),
    edit: (task: Task) => setState(({ turn }) => ({ open: true, task, turn: turn + 1 })),
    close: () => setState((current) => ({ ...current, open: false })),
  }
}

export type Editor = ReturnType<typeof useEditor>

export interface TaskDialogProps {
  readonly tide: Tide
  readonly editor: Editor
  readonly styles: Styles
  /** The class that carries the vision's fonts and colours, since the dialog is drawn outside it. */
  readonly theme: string
  readonly renderCategory: (category: Category) => ReactNode
  /** Whether the length is typed and stepped, or picked from a few. */
  readonly length: "stepper" | "choices"
  /** What the list of waiting tasks is called here, such as `In the inbox`. */
  readonly waitingLabel: string
}

/** The form for a new task, or for changing one. Each vision gives it its own look. */
export function TaskDialog(props: TaskDialogProps) {
  const { editor, styles, theme } = props
  const nameRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => (open ? undefined : editor.close())}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup className={styles["dialog"]} initialFocus={nameRef}>
          <Dialog.Title className={styles["dialogTitle"]}>
            {editor.task ? "Edit task" : "Add a task"}
          </Dialog.Title>
          <TaskForm key={editor.turn} {...props} nameRef={nameRef} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TaskForm({
  tide,
  editor,
  styles,
  theme,
  renderCategory,
  length,
  waitingLabel,
  nameRef,
}: TaskDialogProps & { readonly nameRef: React.RefObject<HTMLInputElement | null> }) {
  const { task } = editor
  const id = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)

  const blocker = start === null ? undefined : tide.overlap(task?.id ?? null, start, minutes)
  const late = start !== null && start + minutes > DAY_END
  const nameless = title.trim() === ""
  const startProblem = late
    ? "That would run past midnight. Choose an earlier start."
    : blocker
      ? `That would overlap “${blocker.title}”. Choose another start.`
      : undefined

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (nameless) {
      nameRef.current?.focus()
      return
    }
    if (startProblem) return
    const draft: TaskDraft = { title: title.trim(), category, minutes, start }
    editor.close()
    if (task) tide.edit(task.id, draft)
    else focusTask(tide.add(draft))
  }

  const lengths = LENGTHS.includes(minutes)
    ? LENGTHS
    : [...LENGTHS, minutes].toSorted((a, b) => a - b)
  const starts = Array.from(
    { length: (DAY_END - DAY_START) / SLOT },
    (_, i) => DAY_START + i * SLOT,
  )
  const items = [
    { value: WAITING, label: waitingLabel },
    ...starts.map((value) => ({ value: String(value), label: clock(value) })),
  ]

  return (
    <form className={styles["form"]} onSubmit={submit} noValidate>
      <Field.Root className={styles["field"]} invalid={tried && nameless}>
        <Field.Label className={styles["fieldLabel"]}>Name</Field.Label>
        <Field.Control
          ref={nameRef}
          className={styles["input"]}
          value={title}
          maxLength={60}
          autoComplete="off"
          onValueChange={setTitle}
        />
        <Field.Error className={styles["fieldError"]} match={tried && nameless}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={styles["field"]}>
        <span className={styles["fieldLabel"]} id={`${id}-category`}>
          Category
        </span>
        <RadioGroup
          className={styles["choices"]}
          aria-labelledby={`${id}-category`}
          value={category}
          onValueChange={(value) => setCategory(value as Category)}
        >
          {CATEGORIES.map((item) => (
            <Radio.Root
              key={item.id}
              value={item.id}
              className={styles["choice"]}
              data-category={item.id}
              aria-labelledby={`${id}-${item.id}`}
            >
              {renderCategory(item.id)}
              <span id={`${id}-${item.id}`}>{item.name}</span>
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>

      {length === "choices" ? (
        <div className={styles["field"]}>
          <span className={styles["fieldLabel"]} id={`${id}-length`}>
            How long
          </span>
          <RadioGroup
            className={styles["choices"]}
            aria-labelledby={`${id}-length`}
            value={minutes}
            onValueChange={(value) => setMinutes(Number(value))}
          >
            {lengths.map((value) => (
              <Radio.Root
                key={value}
                value={value}
                className={styles["choice"]}
                aria-labelledby={`${id}-${value}`}
              >
                <span id={`${id}-${value}`}>{duration(value)}</span>
              </Radio.Root>
            ))}
          </RadioGroup>
        </div>
      ) : (
        <NumberField.Root
          className={styles["field"]}
          id={`${id}-minutes`}
          value={minutes}
          min={SLOT}
          max={240}
          step={SLOT}
          snapOnStep
          locale="en-GB"
          onValueChange={(value) => setMinutes(value ?? SLOT)}
          onValueCommitted={(value) =>
            setMinutes(Math.max(SLOT, Math.round((value ?? SLOT) / SLOT) * SLOT))
          }
        >
          <label className={styles["fieldLabel"]} htmlFor={`${id}-minutes`}>
            Minutes
          </label>
          <NumberField.Group className={styles["stepper"]}>
            <NumberField.Decrement className={styles["step"]} aria-label="15 minutes less">
              <IconMinus size={16} aria-hidden="true" />
            </NumberField.Decrement>
            <NumberField.Input className={styles["stepperInput"]} />
            <NumberField.Increment className={styles["step"]} aria-label="15 minutes more">
              <IconPlus size={16} aria-hidden="true" />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
      )}

      <Select.Root
        items={items}
        value={start === null ? WAITING : String(start)}
        onValueChange={(value) =>
          setStart(value === WAITING || value === null ? null : Number(value))
        }
      >
        <div className={styles["field"]}>
          <Select.Label className={styles["fieldLabel"]}>Starts</Select.Label>
          <Select.Trigger
            className={styles["select"]}
            aria-describedby={startProblem ? `${id}-start` : undefined}
          >
            <Select.Value />
            <Select.Icon>
              <IconSelector size={16} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <p className={styles["fieldError"]} id={`${id}-start`} role="alert">
            {startProblem}
          </p>
        </div>
        <Select.Portal className={theme}>
          <Select.Positioner
            className={styles["selectPositioner"]}
            sideOffset={4}
            alignItemWithTrigger={false}
          >
            <Select.Popup className={styles["selectPopup"]}>
              <Select.List className={styles["selectList"]}>
                {items.map(({ value, label }) => {
                  const taken =
                    value !== WAITING &&
                    (tide.overlap(task?.id ?? null, Number(value), minutes) !== undefined ||
                      Number(value) + minutes > DAY_END)
                  return (
                    <Select.Item
                      key={value}
                      value={value}
                      disabled={taken}
                      className={styles["selectItem"]}
                    >
                      <Select.ItemText>{label}</Select.ItemText>
                      {taken ? <span className={styles["taken"]}>taken</span> : null}
                      <Select.ItemIndicator>
                        <IconCheck size={16} aria-hidden="true" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  )
                })}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <div className={styles["dialogActions"]}>
        <Dialog.Close className={styles["secondary"]}>Cancel</Dialog.Close>
        <button type="submit" className={styles["primary"]}>
          {task ? "Save changes" : "Add task"}
        </button>
      </div>
    </form>
  )
}
