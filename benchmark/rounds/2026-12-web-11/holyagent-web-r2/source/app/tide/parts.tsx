"use client"

// The unstyled parts every vision needs: the task dialog, the bar that places a task without
// dragging, the message with its undo and the spoken status. Each vision dresses them itself
// through their `data-part` names.

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Form } from "@base-ui/react/form"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  type Icon,
  IconFeather,
  IconFileText,
  IconHeartbeat,
  IconHome,
  IconMinus,
  IconPlus,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"

import { CATEGORIES, type CategoryId, DAY_END, DAY_START, MAX_LENGTH, STEP } from "./data"
import type { Editor, Planner } from "./planner"
import { blockedText, blockerOf, snap } from "./store"
import { clock, span } from "./time"

export type Mark = (category: CategoryId) => ReactNode

const ICONS: Readonly<Record<CategoryId, Icon>> = {
  deep: IconFeather,
  admin: IconFileText,
  people: IconUsers,
  health: IconHeartbeat,
  home: IconHome,
}

/** The icon of a category, always beside its name or a task that says it in words. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}) {
  const Glyph = ICONS[category]
  return <Glyph size={size} stroke={stroke} aria-hidden="true" />
}

/** True when the person asked for less motion; read when a change is about to move something. */
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

export const smooth = (): ScrollBehavior => (reducedMotion() ? "instant" : "smooth")

const minutesOf = (value: string) => {
  const [hour, minute] = value.split(":")
  return snap(Number(hour) * 60 + Number(minute))
}

function TaskForm({
  planner,
  editor,
  mark,
}: {
  readonly planner: Planner
  readonly editor: Editor
  readonly mark: Mark
}) {
  const { task } = editor
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "deep")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [time, setTime] = useState(editor.start === null ? "" : clock(editor.start))
  const [tried, setTried] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLInputElement>(null)

  const start = time === "" ? null : minutesOf(time)
  const blocker =
    start === null ? undefined : blockerOf(planner.tasks, task?.id ?? null, start, minutes)
  const titleError = title.trim() === "" ? "Give the task a name." : undefined
  const timeError =
    start === null
      ? undefined
      : start < DAY_START || start + minutes > DAY_END
        ? `The day runs from ${clock(DAY_START)} to ${clock(DAY_END)}. Pick a time it fits in.`
        : blocker === undefined
          ? undefined
          : `${blockedText(blocker)}. Pick another time.`

  const submit = () => {
    setTried(true)
    if (titleError !== undefined) return titleRef.current?.focus()
    if (timeError !== undefined) return timeRef.current?.focus()
    const draft = { title: title.trim(), category, minutes, start }
    if (task === null) planner.add(draft)
    else planner.edit(task.id, draft)
    planner.closeEditor()
  }

  return (
    <Form
      data-part="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Field.Root data-part="field" invalid={tried && titleError !== undefined}>
        <Field.Label data-part="label">Name</Field.Label>
        <Field.Control
          ref={titleRef}
          data-part="input"
          autoComplete="off"
          maxLength={80}
          value={title}
          onValueChange={setTitle}
        />
        <Field.Error data-part="error" match={tried && titleError !== undefined}>
          {titleError}
        </Field.Error>
      </Field.Root>
      <div data-part="field">
        <span data-part="label" id="task-category">
          Category
        </span>
        <RadioGroup
          data-part="choices"
          aria-labelledby="task-category"
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map((item) => (
            <Radio.Root key={item.id} value={item.id} aria-label={item.name} data-part="choice">
              {mark(item.id)}
              {item.name}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
      <div data-part="pair">
        <NumberField.Root
          data-part="field"
          value={minutes}
          min={STEP}
          max={MAX_LENGTH}
          step={STEP}
          snapOnStep
          onValueChange={(value) => setMinutes(Math.max(STEP, snap(value ?? STEP)))}
          id="task-length"
        >
          <label data-part="label" htmlFor="task-length">
            Length in minutes
          </label>
          <NumberField.Group data-part="stepper">
            <NumberField.Decrement data-part="step" aria-label="15 minutes shorter">
              <IconMinus size={16} aria-hidden="true" />
            </NumberField.Decrement>
            <NumberField.Input data-part="input" />
            <NumberField.Increment data-part="step" aria-label="15 minutes longer">
              <IconPlus size={16} aria-hidden="true" />
            </NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <Field.Root data-part="field" invalid={tried && timeError !== undefined}>
          <Field.Label data-part="label">Starts at</Field.Label>
          <Field.Control
            ref={timeRef}
            data-part="input"
            type="time"
            step={STEP * 60}
            value={time}
            onValueChange={setTime}
          />
          <Field.Error data-part="error" match={tried && timeError !== undefined}>
            {timeError}
          </Field.Error>
          <Field.Description data-part="hint">Empty keeps it waiting.</Field.Description>
        </Field.Root>
      </div>
      <div data-part="actions">
        <Dialog.Close data-part="quiet">Cancel</Dialog.Close>
        <button type="submit" data-part="primary">
          {task === null ? "Add task" : "Save task"}
        </button>
      </div>
    </Form>
  )
}

/** The dialog that adds or edits a task. `theme` is the class that carries a vision's look. */
export function TaskDialog({
  planner,
  theme,
  mark,
}: {
  readonly planner: Planner
  readonly theme: string
  readonly mark: Mark
}) {
  const { editor } = planner
  return (
    <Dialog.Root
      open={editor.open}
      onOpenChange={(open) => (open ? undefined : planner.closeEditor())}
    >
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop data-part="backdrop" />
        <Dialog.Popup data-part="dialog">
          <div data-part="dialog-head">
            <Dialog.Title data-part="dialog-title">
              {editor.task === null ? "New task" : "Edit task"}
            </Dialog.Title>
          </div>
          <TaskForm key={editor.key} planner={planner} editor={editor} mark={mark} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The controls that move a task along the day before it is set down, for keys and for taps. */
export function PlacingBar({ planner }: { readonly planner: Planner }) {
  const { placing, placingTask: task, placingBlocker: blocker } = planner
  const confirm = useRef<HTMLButtonElement>(null)
  const id = placing?.id

  useEffect(() => {
    if (id !== undefined) confirm.current?.focus()
  }, [id])

  if (placing === null || task === undefined) return null
  const onKeyDown = (event: KeyboardEvent) => {
    const direction =
      event.key === "ArrowUp" || event.key === "ArrowLeft"
        ? -1
        : event.key === "ArrowDown" || event.key === "ArrowRight"
          ? 1
          : undefined
    if (direction !== undefined) planner.stepPlacing(direction)
    else if (event.key === "Escape") planner.cancelPlacing()
    else return
    event.preventDefault()
  }
  // The arrow keys work on whichever of the buttons has the focus.
  const keys = { type: "button", onKeyDown } as const
  return (
    <fieldset data-part="placing">
      <legend className="sr-only">Place {task.title}</legend>
      <p data-part="placing-text">
        <strong>{task.title}</strong>
        <span data-blocked={blocker !== undefined || undefined}>
          {blocker === undefined ? span(placing.start, task.minutes) : blockedText(blocker)}
        </span>
      </p>
      <div data-part="placing-actions">
        <button {...keys} data-part="quiet" onClick={() => planner.stepPlacing(-1)}>
          Earlier
        </button>
        <button {...keys} data-part="quiet" onClick={() => planner.stepPlacing(1)}>
          Later
        </button>
        <button {...keys} data-part="quiet" onClick={planner.cancelPlacing}>
          Cancel
        </button>
        <button {...keys} data-part="primary" ref={confirm} onClick={planner.confirmPlacing}>
          Set down
        </button>
      </div>
    </fieldset>
  )
}

const NOTICE_MS = 7000

/** The last message, which leaves on its own, and the spoken status beside it. */
export function Messages({ planner }: { readonly planner: Planner }) {
  const { notice, dismiss } = planner
  // The text stays while the message fades out.
  const [last, setLast] = useState(notice)
  if (notice !== null && notice !== last) setLast(notice)
  const id = notice?.id

  const box = useRef<HTMLOutputElement>(null)
  const leave = useRef(dismiss)
  useEffect(() => {
    leave.current = dismiss
  })
  useEffect(() => {
    if (id === undefined) return
    const timer = setInterval(() => {
      if (box.current?.matches(":hover, :focus-within") !== true) leave.current()
    }, NOTICE_MS)
    return () => clearInterval(timer)
  }, [id])

  return (
    <>
      <output className="sr-only">{planner.spoken}</output>
      <output data-part="notice" data-open={notice !== null || undefined} ref={box}>
        {last === null ? null : (
          <div data-part="notice-body" key={last.id}>
            <span>{last.text}</span>
            {last.undo ? (
              <button type="button" data-part="notice-action" onClick={planner.undo}>
                Undo
              </button>
            ) : null}
            <button
              type="button"
              data-part="notice-action"
              aria-label="Dismiss message"
              onClick={dismiss}
            >
              <IconX size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </output>
    </>
  )
}

/** A button that shows only an icon, with its name on hover and focus. */
export function IconButton({
  label,
  theme,
  children,
  ...props
}: ComponentProps<"button"> & { readonly label: string; readonly theme: string }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={350} type="button" data-part="icon" aria-label={label} {...props}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal className={theme}>
        <Tooltip.Positioner sideOffset={8} data-part="tip-place">
          <Tooltip.Popup data-part="tip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The arrow keys of a scheduled task: they move it to the next free quarter of an hour. */
export const nudgeKeys =
  (planner: Planner, task: Parameters<Planner["nudge"]>[0]) => (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const back = event.key === "ArrowUp" || event.key === "ArrowLeft"
    const forward = event.key === "ArrowDown" || event.key === "ArrowRight"
    if (!back && !forward) return
    event.preventDefault()
    planner.nudge(task, back ? -1 : 1)
  }

/** Says once what the arrow keys do; a task points at it with `aria-describedby`. */
export function NudgeHint() {
  return (
    <span id="nudge-hint" hidden>
      Arrow keys move it by a quarter of an hour.
    </span>
  )
}
