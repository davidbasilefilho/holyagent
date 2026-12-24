"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Switch } from "@base-ui/react/switch"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconCheck,
  IconChevronDown,
  IconMinus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentType,
  createContext,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SubmitEvent,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"

import { CATEGORIES, type Category, CATEGORY_NAMES, MAX_DURATION, STEP, type Task } from "./data"
import {
  conflictAt,
  controlOf,
  freeStarts,
  type Planner,
  placingWords,
  type TaskDraft,
} from "./planner"
import { clock, countdown, length, span, useNow } from "./time"

import styles from "./kit.module.css"

/** Joins class names, leaving out the ones that do not apply. */
export const cx = (...names: ReadonlyArray<string | false | undefined>) =>
  names.filter(Boolean).join(" ")

/** The class that holds a vision's tokens, for the overlays that render outside the page. */
const Theme = createContext("")

/**
 * The frame of a vision: its tokens, its messages and the present day. The day needs the visitor's
 * clock, so the built page holds only the title until the browser takes over.
 */
export function Stage({
  theme,
  day: Day,
}: {
  readonly theme: string
  readonly day: ComponentType<{ readonly today: Date }>
}) {
  const today = useNow()
  return (
    <Theme value={theme}>
      <Toast.Provider limit={1}>
        <Tooltip.Provider delay={400}>
          <div className={cx(theme, styles.stage)}>
            {today === null ? (
              <main aria-busy="true">
                <h1 className={styles.hidden}>Tide</h1>
              </main>
            ) : (
              <Day today={today} />
            )}
          </div>
          <Toast.Portal className={theme}>
            <Toast.Viewport className={styles.toasts}>
              <Messages />
            </Toast.Viewport>
          </Toast.Portal>
        </Tooltip.Provider>
      </Toast.Provider>
    </Theme>
  )
}

function Messages() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles.toast} data-part="toast">
      <Toast.Content className={styles.toastContent}>
        <Toast.Title className={styles.toastTitle} render={<p />} />
        <Toast.Action className={cx(styles.button, styles.quiet)} data-part="button" />
        <Toast.Close className={styles.iconButton} aria-label="Dismiss" data-part="icon-button">
          <IconX size={16} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={styles.hidden}>{children}</span>
}

/** Tells a screen reader which slot is being chosen, as it changes. */
export function Announcer({ planner }: { readonly planner: Planner }) {
  return <output className={styles.hidden}>{placingWords(planner)}</output>
}

/** A control with its name in a tooltip, for buttons that show only an icon. */
export function Tip({
  label,
  side = "top",
  children,
}: {
  readonly label: string
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly children: ReactElement
}) {
  const theme = useContext(Theme)
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal className={theme}>
        <Tooltip.Positioner side={side} sideOffset={8} className={styles.positioner}>
          <Tooltip.Popup className={styles.tooltip} data-part="tooltip">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The class that holds a vision's tokens, for a vision's own overlays. */
export const useTheme = () => useContext(Theme)

/** A timer's figures, each in a cell of one width so nothing shifts as they change. */
export function Digits({
  seconds,
  className,
}: {
  readonly seconds: number
  readonly className?: string | undefined
}) {
  const text = countdown(seconds)
  const whole = Math.ceil(seconds)
  return (
    <span className={cx(styles.digits, className)}>
      <span className={styles.hidden}>{`${length(Math.floor(whole / 60))} ${whole % 60} s`}</span>
      {text.split("").map((character, index) => (
        <span
          // A figure keeps its cell while it changes, so its place is its identity.
          // oxlint-disable-next-line react/no-array-index-key
          key={text.length - index}
          aria-hidden="true"
          className={character === ":" ? styles.colon : styles.digit}
        >
          {character}
        </span>
      ))}
    </span>
  )
}

/** Starts, pauses, resumes and stops the focus timer on a task. */
export function FocusControls({
  planner,
  task,
  primary,
  quiet,
  size = 18,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly primary: string | undefined
  readonly quiet: string | undefined
  readonly size?: number
}) {
  const main = useRef<HTMLButtonElement>(null)
  const status = planner.timer?.id === task.id ? planner.timer.status : "idle"
  const icon = { size, "aria-hidden": true } as const
  const idle = task.done ? "Focus again" : task.focused > 0 ? "Continue focus" : "Start focus"
  const { act, label, Icon } = {
    idle: { act: () => void planner.start(task.id), label: idle, Icon: IconPlayerPlay },
    running: { act: planner.pause, label: "Pause", Icon: IconPlayerPause },
    paused: { act: planner.resume, label: "Resume", Icon: IconPlayerPlay },
    up: { act: () => planner.toggleDone(task.id), label: "Mark done", Icon: IconCheck },
  }[status]
  return (
    <>
      <button ref={main} type="button" className={primary} onClick={act}>
        <Icon {...icon} /> {label}
      </button>
      {status === "up" && (
        <button type="button" className={quiet} onClick={() => planner.extend(task.id)}>
          <IconPlus {...icon} /> Add 15 min
        </button>
      )}
      {status !== "idle" && (
        <button
          type="button"
          className={quiet}
          onClick={() => {
            planner.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStop {...icon} /> Stop
        </button>
      )}
    </>
  )
}

/** Runs the timer sixty times as fast, so a whole session can be watched in a minute. */
export function SpeedSwitch({ planner }: { readonly planner: Planner }) {
  return (
    // The switch renders a hidden checkbox, which the label wraps.
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control
    <label className={styles.speed} data-part="speed">
      <Switch.Root
        checked={planner.fast}
        onCheckedChange={planner.setFast}
        className={styles.switch}
        data-part="switch"
      >
        <Switch.Thumb className={styles.thumb} data-part="thumb" />
      </Switch.Root>
      Preview at 60× speed
    </label>
  )
}

const ARROWS: Readonly<Record<string, number>> = {
  ArrowUp: -STEP,
  ArrowLeft: -STEP,
  ArrowDown: STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

/**
 * The bar that chooses a slot without dragging, by keyboard or by taps. It takes the focus when it
 * opens and gives it back to the task when it closes.
 */
export function PlaceBar({
  planner,
  className,
  keys = ARROWS,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
  /** How many minutes each key moves the slot. */
  readonly keys?: Readonly<Record<string, number>>
}) {
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => confirm.current?.focus({ preventScroll: true }), [])
  if (planner.placing === null) return null
  const { task, start } = planner.placing
  const press = (event: KeyboardEvent) => {
    const minutes = keys[event.key]
    if (event.key === "Escape") planner.cancelPlacing()
    else if (minutes === undefined) return
    else planner.nudge(minutes)
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    // The keys work wherever the focus is among the bar's buttons, which do the same by press.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset
      aria-label={`Place ${task.title}`}
      className={cx(styles.placeBar, className)}
      data-part="place-bar"
      onKeyDown={press}
    >
      <p className={styles.placeText}>
        <strong>{task.title}</strong>
        <span>{span(start, task.duration)}</span>
      </p>
      <div className={styles.placeButtons}>
        <button
          type="button"
          className={cx(styles.button, styles.quiet)}
          data-part="button"
          onClick={() => planner.nudge(-STEP)}
        >
          Earlier
        </button>
        <button
          type="button"
          className={cx(styles.button, styles.quiet)}
          data-part="button"
          onClick={() => planner.nudge(STEP)}
        >
          Later
        </button>
        <button
          ref={confirm}
          type="button"
          className={cx(styles.button, styles.primary)}
          data-part="button-primary"
          onClick={planner.confirmPlacing}
        >
          Place
        </button>
        <Tip label="Cancel">
          <button
            type="button"
            className={styles.iconButton}
            data-part="icon-button"
            aria-label="Cancel"
            onClick={planner.cancelPlacing}
          >
            <IconX size={18} aria-hidden="true" />
          </button>
        </Tip>
      </div>
    </fieldset>
  )
}

interface Editor {
  readonly open: boolean
  /** The task being edited, or undefined for a new one. */
  readonly id: string | undefined
  /** Counts the openings, so each one starts with a fresh form. */
  readonly session: number
}

/** Opens and closes the form that adds or edits a task. */
export const useEditor = () => {
  const [editor, setEditor] = useState<Editor>({ open: false, id: undefined, session: 0 })
  const show = (id: string | undefined) =>
    setEditor(({ session }) => ({ open: true, id, session: session + 1 }))
  return {
    ...editor,
    add: () => show(undefined),
    edit: (id: string) => show(id),
    close: () => setEditor((current) => ({ ...current, open: false })),
  }
}

interface FormProps {
  readonly planner: Planner
  readonly editor: ReturnType<typeof useEditor>
  /** How the vision marks a category: a square, an icon or a shape. */
  readonly mark: (category: Category) => ReactNode
  /** Draws the task as it would look, beside its form. */
  readonly preview?: (draft: TaskDraft) => ReactNode
}

/** The dialog that adds or edits a task. */
export function TaskDialog(props: FormProps) {
  const theme = useContext(Theme)
  const { editor } = props
  const title = useRef<HTMLInputElement>(null)
  const saved = useRef<string | null>(null)
  // A saved task may have moved away from the button that opened its form, so the focus follows it.
  const back = () => {
    const id = saved.current
    saved.current = null
    return (id !== null && controlOf(id)) || true
  }
  return (
    <Dialog.Root open={editor.open} onOpenChange={(open) => !open && editor.close()}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles.backdrop} data-part="backdrop" />
        <Dialog.Popup
          className={styles.dialog}
          data-part="dialog"
          initialFocus={title}
          finalFocus={back}
        >
          <Dialog.Title className={styles.dialogTitle} data-part="dialog-title">
            {editor.id === undefined ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm
            key={editor.session}
            {...props}
            title={title}
            onSaved={(id) => {
              saved.current = id
            }}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const WAIT = "wait"
const NEW = "new"

function TaskForm({
  planner,
  editor,
  mark,
  preview,
  title,
  onSaved,
}: FormProps & {
  readonly title: React.RefObject<HTMLInputElement | null>
  readonly onSaved: (id: string) => void
}) {
  const theme = useContext(Theme)
  const task = planner.tasks.find(({ id }) => id === editor.id)
  const [draft, setDraft] = useState<TaskDraft>(
    () => task ?? { title: "", category: "deep", duration: 30, start: null },
  )
  const [checked, setChecked] = useState(false)
  const change = (part: Partial<TaskDraft>) => setDraft((current) => ({ ...current, ...part }))

  const id = task?.id ?? NEW
  const starts = freeStarts(planner.tasks, id, draft.duration)
  const blocker =
    draft.start === null ? undefined : conflictAt(planner.tasks, id, draft.start, draft.duration)
  const late = draft.start !== null && blocker === undefined && !starts.includes(draft.start)
  const untitled = draft.title.trim() === ""
  const items = [
    { value: WAIT, label: "Not scheduled yet" },
    ...[...new Set([...starts, ...(draft.start === null ? [] : [draft.start])])]
      .toSorted((one, other) => one - other)
      .map((start) => ({ value: String(start), label: clock(start) })),
  ]

  const save = (event: SubmitEvent) => {
    event.preventDefault()
    setChecked(true)
    if (untitled) title.current?.focus()
    if (untitled || blocker !== undefined || late) return
    const clean: TaskDraft = {
      title: draft.title.trim(),
      category: draft.category,
      duration: draft.duration,
      start: draft.start,
    }
    if (task === undefined) {
      const added = planner.add(clean)
      planner.select(added.id)
      onSaved(added.id)
    } else {
      planner.update(task.id, clean)
      onSaved(task.id)
    }
    editor.close()
  }

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      {preview?.(draft)}
      <Field.Root className={styles.field} invalid={checked && untitled}>
        <Field.Label className={styles.label}>Task</Field.Label>
        <Field.Control
          ref={title}
          className={styles.input}
          data-part="input"
          value={draft.title}
          onValueChange={(value) => change({ title: value })}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error className={styles.error} match={checked && untitled}>
          Give the task a name.
        </Field.Error>
      </Field.Root>

      <div className={styles.field}>
        <span className={styles.label} id="category-label">
          Category
        </span>
        <RadioGroup
          aria-labelledby="category-label"
          className={styles.choices}
          value={draft.category}
          onValueChange={(category) => change({ category })}
        >
          {CATEGORIES.map((category) => (
            // The radio renders a hidden input, which the label wraps.
            // oxlint-disable-next-line jsx-a11y/label-has-associated-control
            <label key={category} className={styles.choice} data-part="choice">
              <Radio.Root value={category} className={styles.radio} />
              {mark(category)}
              {CATEGORY_NAMES[category]}
            </label>
          ))}
        </RadioGroup>
      </div>

      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <NumberField.Root
            value={draft.duration}
            min={STEP}
            max={MAX_DURATION}
            step={STEP}
            onValueChange={(value) => value !== null && change({ duration: value })}
            onValueCommitted={(value) =>
              change({ duration: Math.max(STEP, Math.round((value ?? STEP) / STEP) * STEP) })
            }
            className={styles.field}
          >
            <Field.Label className={styles.label}>Minutes</Field.Label>
            <NumberField.Group className={styles.stepper} data-part="input">
              <NumberField.Decrement className={styles.step} aria-label="15 minutes less">
                <IconMinus size={16} aria-hidden="true" />
              </NumberField.Decrement>
              <NumberField.Input className={styles.number} />
              <NumberField.Increment className={styles.step} aria-label="15 minutes more">
                <IconPlus size={16} aria-hidden="true" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>

        <Field.Root className={styles.field} invalid={blocker !== undefined || late}>
          <Select.Root
            items={items}
            value={draft.start === null ? WAIT : String(draft.start)}
            onValueChange={(value) => change({ start: value === WAIT ? null : Number(value) })}
          >
            <Select.Label className={styles.label}>Starts</Select.Label>
            <Select.Trigger className={styles.select} data-part="input">
              <Select.Value />
              <Select.Icon className={styles.selectIcon}>
                <IconChevronDown size={16} aria-hidden="true" />
              </Select.Icon>
            </Select.Trigger>
            <Select.Portal className={theme}>
              <Select.Positioner
                className={styles.positioner}
                sideOffset={4}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={styles.menu} data-part="menu">
                  <Select.List className={styles.options}>
                    {items.map(({ value, label }) => (
                      <Select.Item key={value} value={value} className={styles.option}>
                        <Select.ItemText>{label}</Select.ItemText>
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
      <output className={styles.error}>
        {blocker !== undefined && `Overlaps “${blocker.title}”. Pick a free start.`}
        {late && "Runs past midnight. Pick an earlier start."}
      </output>

      <div className={styles.actions}>
        <Dialog.Close className={cx(styles.button, styles.quiet)} data-part="button">
          Cancel
        </Dialog.Close>
        <button
          type="submit"
          className={cx(styles.button, styles.primary)}
          data-part="button-primary"
        >
          {task === undefined ? "Add task" : "Save task"}
        </button>
      </div>
    </form>
  )
}
