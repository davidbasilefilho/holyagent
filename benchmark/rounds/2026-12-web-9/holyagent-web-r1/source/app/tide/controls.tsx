"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconMinus, IconPlus, IconSelector } from "@tabler/icons-react"
import {
  type ComponentPropsWithRef,
  type ReactElement,
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react"

import { CATEGORY_IDS, CATEGORY_NAMES, type CategoryId, MAX_MINUTES, SLOT, type Task } from "./data"
import type { Placing } from "./placing"
import { conflictAt, type Draft, freeStarts, focusSoon, isFree, type Planner } from "./planner"
import { clockTime, duration } from "./time"

/**
 * The behavior every vision shares behind its own look: the task form, the bar for placing a task
 * without a pointer, the notices and a tooltip. Each takes its class names from the vision.
 */

export interface FormStyles {
  readonly backdrop?: string
  readonly dialog?: string
  readonly title?: string
  readonly form?: string
  readonly field?: string
  readonly label?: string
  readonly input?: string
  readonly error?: string
  readonly choices?: string
  readonly choice?: string
  readonly stepper?: string
  readonly select?: string
  readonly options?: string
  readonly option?: string
  readonly actions?: string
  readonly primary?: string
  readonly secondary?: string
}

export type FormRequest = { readonly task: Task | null }

interface TaskDialogProps {
  readonly planner: Planner
  /** The task to edit, a null task for a new one, or null while the dialog is closed. */
  readonly request: FormRequest | null
  readonly onClose: () => void
  /** The vision's theme, for the parts that render outside of its page. */
  readonly theme: string
  readonly styles: FormStyles
  readonly mark: (category: CategoryId) => ReactNode
  readonly preview?: (draft: Draft) => ReactNode
}

export function TaskDialog({
  planner,
  request,
  onClose,
  theme,
  styles,
  mark,
  preview,
}: TaskDialogProps) {
  // The last request stays on screen while the dialog closes.
  const [kept, setKept] = useState<FormRequest | null>(request)
  const [opened, setOpened] = useState(0)
  if (request !== null && request !== kept) {
    setKept(request)
    setOpened(opened + 1)
  }
  const first = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.backdrop}`} />
        <Dialog.Popup className={`${theme} ${styles.dialog}`} initialFocus={first}>
          <Dialog.Title className={styles.title}>
            {kept?.task === null || kept === null ? "Add a task" : "Edit task"}
          </Dialog.Title>
          <TaskForm
            key={opened}
            planner={planner}
            task={kept?.task ?? null}
            onClose={onClose}
            theme={theme}
            styles={styles}
            mark={mark}
            preview={preview}
            first={first}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const WAITING = "waiting"

function TaskForm({
  planner,
  task,
  onClose,
  theme,
  styles,
  mark,
  preview,
  first,
}: Omit<TaskDialogProps, "request"> & {
  readonly task: Task | null
  readonly first: React.RefObject<HTMLInputElement | null>
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "work")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const kind = useId()

  const length = Math.min(MAX_MINUTES, Math.max(SLOT, Math.round(minutes / SLOT) * SLOT))
  const clash =
    start !== null && !isFree(planner.tasks, start, length, task?.id)
      ? conflictAt(planner.tasks, start, length, task?.id)
      : undefined
  const startError =
    start === null || isFree(planner.tasks, start, length, task?.id)
      ? undefined
      : clash === undefined
        ? `${duration(length)} from ${clockTime(start)} runs past midnight. Pick an earlier start.`
        : `${duration(length)} from ${clockTime(start)} runs into ${clash.title}. Pick another start or a shorter length.`
  const titleError =
    tried && title.trim() === "" ? "Give the task a name, such as Call the bank." : undefined

  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    setTried(true)
    if (title.trim() === "") return first.current?.focus()
    if (startError !== undefined) return focusSoon("[data-start-field]")
    const draft = { title: title.trim(), category, minutes: length, start }
    if (task === null) {
      const id = planner.add(draft)
      focusSoon(`[data-task="${CSS.escape(id)}"]`)
    } else planner.edit(task.id, draft)
    onClose()
  }

  const free = freeStarts(planner.tasks, length, task?.id)
  const starts =
    start === null || free.includes(start) ? free : [...free, start].toSorted((a, b) => a - b)
  const items = [
    { value: WAITING, label: "Not scheduled" },
    ...starts.map((value) => ({ value: String(value), label: clockTime(value) })),
  ]

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {preview?.({ title, category, minutes: length, start })}
      <Field.Root className={styles.field} invalid={titleError !== undefined} data-part="title">
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={first}
          className={styles.input}
          value={title}
          onValueChange={setTitle}
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles.error} match={titleError !== undefined}>
          {titleError}
        </Field.Error>
      </Field.Root>
      <div className={styles.field} data-part="category">
        <span className={styles.label} id={kind}>
          Category
        </span>
        <RadioGroup
          className={styles.choices}
          aria-labelledby={kind}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORY_IDS.map((id) => (
            <label key={id} className={styles.choice} data-category={id}>
              <Radio.Root value={id} />
              {mark(id)}
              {CATEGORY_NAMES[id]}
            </label>
          ))}
        </RadioGroup>
      </div>
      <Field.Root className={styles.field} data-part="minutes">
        <Field.Label className={styles.label}>Minutes</Field.Label>
        <NumberField.Root
          value={minutes}
          onValueChange={(value) => setMinutes(value ?? SLOT)}
          min={SLOT}
          max={MAX_MINUTES}
          step={SLOT}
          smallStep={SLOT}
          snapOnStep
        >
          <NumberField.Group className={styles.stepper}>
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
      <div className={styles.field} data-part="start">
        <Select.Root
          items={items}
          value={start === null ? WAITING : String(start)}
          onValueChange={(value) =>
            setStart(value === WAITING || value === null ? null : Number(value))
          }
        >
          <Select.Label className={styles.label}>Start</Select.Label>
          <Select.Trigger className={styles.select} data-start-field="">
            <Select.Value />
            <Select.Icon>
              <IconSelector size={18} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              className={theme}
              style={{ zIndex: 60 }}
              sideOffset={6}
              alignItemWithTrigger={false}
            >
              <Select.Popup className={styles.options}>
                <Select.List>
                  {items.map((item) => (
                    <Select.Item key={item.value} value={item.value} className={styles.option}>
                      <Select.ItemText>{item.label}</Select.ItemText>
                    </Select.Item>
                  ))}
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
        <p className={styles.error} role="alert" hidden={startError === undefined}>
          {startError}
        </p>
      </div>
      <div className={styles.actions}>
        <Dialog.Close className={styles.secondary}>Cancel</Dialog.Close>
        <button type="submit" className={styles.primary}>
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}

/** The bar shown while a task is held over the day without a pointer. */
export function PlacingBar({
  placing,
  className,
  axis,
  icons,
}: {
  readonly placing: Placing
  readonly className?: string
  /** Which way time runs, so the arrows on the buttons match it. */
  readonly axis: string
  readonly icons: readonly [earlier: ReactNode, later: ReactNode]
}) {
  const { held } = placing
  const shown = held !== null
  const onKey = useEffectEvent((event: KeyboardEvent) => placing.onKeyDown(event))
  useEffect(() => {
    if (!shown) return
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [shown])

  if (held === null) return null
  return (
    <fieldset
      className={className}
      aria-label={`Place ${held.task.title}`}
      data-placing=""
      data-blocked={held.conflict === undefined ? undefined : ""}
    >
      <p>
        <strong>{held.task.title}</strong>
        <output>{held.text}</output>
      </p>
      <div>
        <button type="button" onClick={() => placing.move(-1)} aria-label="Earlier">
          {icons[0]}
        </button>
        <button type="button" onClick={() => placing.move(1)} aria-label="Later">
          {icons[1]}
        </button>
        <button
          type="button"
          onClick={placing.confirm}
          data-placing-confirm=""
          aria-label={`Place at ${clockTime(held.start)}. Arrow keys ${axis} move it, Escape cancels`}
        >
          Place at {clockTime(held.start)}
        </button>
        <button type="button" onClick={placing.cancel}>
          Cancel
        </button>
      </div>
    </fieldset>
  )
}

/** Announces what just happened, with the way back after a removal. */
export function NoticeRegion({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className?: string
}) {
  const { notice } = planner
  const [last, setLast] = useState(notice)
  if (notice !== null && notice !== last) setLast(notice)
  return (
    <div className={className} data-shown={notice === null ? undefined : ""}>
      <output>{(notice ?? last)?.text}</output>
      {notice?.undo === true && (
        <button
          type="button"
          onClick={() => {
            const id = planner.removedId
            planner.undo()
            if (id !== undefined) focusSoon(`[data-task="${CSS.escape(id)}"]`)
          }}
        >
          Undo
        </button>
      )}
    </div>
  )
}

/** An icon button's name on hover and focus. */
export function Tip({
  label,
  className,
  children,
}: {
  readonly label: string
  readonly className?: string
  readonly children: ReactElement<ComponentPropsWithRef<"button">>
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} delay={350} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} style={{ zIndex: 70 }}>
          <Tooltip.Popup className={className}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Runs a scroll into view whenever the held start changes, so the preview is always on screen. */
export const useFollow = (value: number | null, follow: (value: number) => void) => {
  const latest = useRef(follow)
  useEffect(() => {
    latest.current = follow
  })
  useEffect(() => {
    if (value !== null) latest.current(value)
  }, [value])
}
