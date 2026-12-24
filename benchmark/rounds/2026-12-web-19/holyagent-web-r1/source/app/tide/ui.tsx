"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Menu } from "@base-ui/react/menu"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconBarbell,
  IconBook2,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconCircleCheck,
  IconCircleDashed,
  IconHome,
  IconInbox,
  IconMail,
  IconMinus,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconSparkles,
  IconTrash,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  type SubmitEvent,
  useRef,
  useState,
} from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_NAMES,
  clashAt,
  clock,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  spokenSpan,
  STEP,
  type Task,
} from "./model"
import { useMinute, useNow } from "./time"
import { readingOf, type Planner, timerTask } from "./use-planner"

import styles from "./ui.module.css"

export const CATEGORY_ICONS: Readonly<Record<Category, TablerIcon>> = {
  deep: IconSparkles,
  admin: IconMail,
  health: IconBarbell,
  home: IconHome,
  learning: IconBook2,
}

export const cx = (...names: ReadonlyArray<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ")

/** An icon with its name for screen readers and a tooltip for everyone else. */
export function IconButton({
  label,
  theme,
  side = "top",
  children,
  ...rest
}: {
  readonly label: string
  readonly theme: string | undefined
  readonly side?: "top" | "bottom" | "left" | "right"
  readonly children: ReactNode
} & Omit<ComponentProps<"button">, "aria-label">) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={350} aria-label={label} {...rest}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={8} className={styles.floating}>
          <Tooltip.Popup className={cx(theme, styles.tooltip)}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Everything the timer controls of a vision need for the task the timer is on. */
export const useTimer = (planner: Planner) => {
  const now = useNow()
  const minute = useMinute()
  const task = timerTask(planner, minute)
  if (task === undefined) return undefined
  const reading = readingOf(planner, task, now)
  const { state } = reading
  return {
    task,
    ...reading,
    label: state === "running" ? "Pause" : state === "paused" ? "Resume" : "Start focus",
    press: () => (state === "running" ? planner.pause() : planner.start(task.id)),
  }
}

/** The controls that place a task from the keyboard: a slider over the times of the day. */
export const placerProps = (planner: Planner, upDown: number = STEP) => {
  const { placing, placingTask: task } = planner
  if (placing === null || task === undefined) return undefined
  const clash = clashAt(planner.tasks, task.id, placing.start, task.minutes)
  const steps: Readonly<Record<string, number>> = {
    ArrowLeft: -STEP,
    ArrowRight: STEP,
    ArrowUp: -upDown,
    ArrowDown: upDown,
    PageUp: -60,
    PageDown: 60,
    Home: -DAY_END,
    End: DAY_END,
  }
  return {
    role: "slider",
    tabIndex: 0,
    "data-placer": "",
    "aria-label": `Start of ${task.title}. Arrow keys move it, Enter places it, Escape cancels`,
    "aria-valuemin": DAY_START,
    "aria-valuemax": DAY_END - task.minutes,
    "aria-valuenow": placing.start,
    "aria-valuetext":
      spokenSpan(placing.start, task.minutes) +
      (clash === undefined ? ", free" : `, taken by ${clash.title}`),
    onKeyDown: (event: KeyboardEvent) => {
      const step = steps[event.key]
      if (step !== undefined) planner.movePlacing(placing.start + step)
      else if (event.key === "Enter" || event.key === " ") planner.confirmPlacing()
      else if (event.key === "Escape") planner.cancelPlacing()
      else return
      event.preventDefault()
    },
  } as const
}

/** The task being placed, where it would land and what is in the way. */
export const placingOf = (planner: Planner) => {
  const { placing, placingTask: task } = planner
  if (placing === null || task === undefined) return undefined
  return {
    task,
    start: placing.start,
    clash: clashAt(planner.tasks, task.id, placing.start, task.minutes),
  }
}

/** The bar for a task being placed: earlier, later, place and cancel, for a finger or a mouse. */
export function PlacingBar({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
}) {
  const placing = placingOf(planner)
  if (placing === undefined) return null
  const { task, start, clash } = placing
  return (
    <section className={cx(styles.placing, className)} aria-label={`Place ${task.title}`}>
      <p>
        <strong>{task.title}</strong>
        <span>
          {clash === undefined ? spokenSpan(start, task.minutes) : `Taken by ${clash.title}`}
        </span>
      </p>
      <div>
        <button
          type="button"
          aria-label="15 minutes earlier"
          disabled={start <= DAY_START}
          onClick={() => planner.movePlacing(start - STEP)}
        >
          <IconMinus aria-hidden="true" size={18} />
        </button>
        <button
          type="button"
          aria-label="15 minutes later"
          disabled={start + task.minutes >= DAY_END}
          onClick={() => planner.movePlacing(start + STEP)}
        >
          <IconPlus aria-hidden="true" size={18} />
        </button>
        <button type="button" onClick={planner.cancelPlacing}>
          Cancel
        </button>
        <button
          type="button"
          data-main=""
          disabled={clash !== undefined}
          onClick={planner.confirmPlacing}
        >
          Place
        </button>
      </div>
    </section>
  )
}

/** The last thing that happened, for everyone to read and for screen readers to hear. */
export function Notice({
  planner,
  className,
}: {
  readonly planner: Planner
  readonly className?: string | undefined
}) {
  const { notice } = planner
  const [gone, setGone] = useState(0)
  const shown = notice !== null && notice.key !== gone
  return (
    <output className={cx(styles.status, className)}>
      {shown && (
        <span
          key={notice.key}
          data-part="notice"
          data-long={notice.undo === undefined ? undefined : ""}
          className={styles.notice}
          onAnimationEnd={(event) => {
            if (event.animationName.includes("leave")) setGone(notice.key)
          }}
        >
          <span>{notice.text}</span>
          {notice.undo !== undefined && (
            <button type="button" data-undo="" onClick={planner.undoRemove}>
              Undo
            </button>
          )}
        </span>
      )}
    </output>
  )
}

type Anchor = Element | { readonly getBoundingClientRect: () => DOMRect }

/** The task menu and the task form of a vision: what is open, and on which task. */
export const useTools = () => {
  const [menu, setMenu] = useState<{ readonly taskId: string; readonly anchor: Anchor }>()
  const [menuOpen, setMenuOpen] = useState(false)
  const [form, setForm] = useState({ taskId: null as string | null, key: 0 })
  const [formOpen, setFormOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)

  const openMenu = (taskId: string, anchor: Anchor) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setMenu({ taskId, anchor })
    setMenuOpen(true)
  }
  const openForm = (taskId: string | null) => {
    setForm(({ key }) => ({ taskId, key: key + 1 }))
    setFormOpen(true)
  }
  /** Opens the menu of a task at the pointer, for a secondary press on it. */
  const menuAt = (taskId: string) => (event: MouseEvent) => {
    event.preventDefault()
    const box = new DOMRect(event.clientX, event.clientY, 0, 0)
    openMenu(taskId, { getBoundingClientRect: () => box })
  }
  return {
    menu,
    menuOpen,
    setMenuOpen,
    form,
    formOpen,
    setFormOpen,
    opener,
    openMenu,
    openForm,
    menuAt,
  }
}

export type Tools = ReturnType<typeof useTools>

/** The button that opens a task's menu. */
export function MenuButton({
  tools,
  task,
  className,
  children,
}: {
  readonly tools: Tools
  readonly task: Task
  readonly className?: string | undefined
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      className={className}
      data-no-drag=""
      aria-haspopup="menu"
      aria-expanded={tools.menuOpen && tools.menu?.taskId === task.id}
      aria-label={`Actions for ${task.title}`}
      onClick={(event) => tools.openMenu(task.id, event.currentTarget)}
    >
      {children}
    </button>
  )
}

/** What a vision calls the two places a task can be in. */
export interface Words {
  readonly schedule: string
  readonly move: string
  readonly back: string
}

/** The menu and the form themselves, once per vision. */
export function ToolsLayer({
  planner,
  tools,
  theme,
  words,
  mark,
  onPlace,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly theme: string | undefined
  readonly words: Words
  /** The sign of a category in this vision, shown in the form beside its name. */
  readonly mark: (category: Category) => ReactNode
  /** Runs before a task is placed without a pointer, to bring the day into view. */
  readonly onPlace?: () => void
}) {
  const task = planner.find(tools.menu?.taskId)
  const titleInput = useRef<HTMLInputElement>(null)
  const isRunning = planner.running && planner.session?.taskId === task?.id
  return (
    <>
      <Menu.Root open={tools.menuOpen && task !== undefined} onOpenChange={tools.setMenuOpen}>
        <Menu.Portal>
          <Menu.Positioner
            className={styles.floating}
            anchor={tools.menu?.anchor ?? null}
            sideOffset={6}
            align="end"
            collisionPadding={8}
          >
            <Menu.Popup
              className={cx(theme, styles.menu)}
              aria-label={task === undefined ? "Actions" : `Actions for ${task.title}`}
              finalFocus={() =>
                planner.placing === null && tools.opener.current?.checkVisibility() === true
                  ? tools.opener.current
                  : false
              }
            >
              {task !== undefined && (
                <>
                  <Menu.Item
                    className={styles.item}
                    onClick={() => (isRunning ? planner.pause() : planner.start(task.id))}
                  >
                    {isRunning ? (
                      <IconPlayerPause aria-hidden="true" size={18} />
                    ) : (
                      <IconPlayerPlay aria-hidden="true" size={18} />
                    )}
                    {isRunning ? "Pause focus" : "Start focus"}
                  </Menu.Item>
                  <Menu.Item className={styles.item} onClick={() => planner.toggleDone(task.id)}>
                    {task.done ? (
                      <IconCircleDashed aria-hidden="true" size={18} />
                    ) : (
                      <IconCircleCheck aria-hidden="true" size={18} />
                    )}
                    {task.done ? "Mark as not done" : "Mark as done"}
                  </Menu.Item>
                  <Menu.Item
                    className={styles.item}
                    onClick={() => {
                      onPlace?.()
                      planner.beginPlacing(task.id)
                    }}
                  >
                    <IconCalendarPlus aria-hidden="true" size={18} />
                    {task.start === null ? words.schedule : words.move}
                  </Menu.Item>
                  {task.start !== null && (
                    <Menu.Item
                      className={styles.item}
                      onClick={() => {
                        planner.unschedule(task.id)
                        planner.focusOn(task.id)
                      }}
                    >
                      <IconInbox aria-hidden="true" size={18} />
                      {words.back}
                    </Menu.Item>
                  )}
                  <Menu.Item className={styles.item} onClick={() => tools.openForm(task.id)}>
                    <IconPencil aria-hidden="true" size={18} />
                    Edit
                  </Menu.Item>
                  <Menu.Item className={styles.item} onClick={() => planner.remove(task.id)}>
                    <IconTrash aria-hidden="true" size={18} />
                    Remove
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <Dialog.Root open={tools.formOpen} onOpenChange={tools.setFormOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className={cx(theme, styles.backdrop)} />
          <Dialog.Popup className={cx(theme, styles.dialog)} initialFocus={titleInput}>
            <TaskForm
              key={tools.form.key}
              planner={planner}
              task={planner.find(tools.form.taskId)}
              theme={theme}
              mark={mark}
              titleInput={titleInput}
              onClose={() => tools.setFormOpen(false)}
            />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

const STARTS = Array.from(
  { length: (DAY_END - DAY_START) / STEP },
  (_, index) => DAY_START + index * STEP,
)

function TaskForm({
  planner,
  task,
  theme,
  mark,
  titleInput,
  onClose,
}: {
  readonly planner: Planner
  readonly task: Task | undefined
  readonly theme: string | undefined
  readonly mark: (category: Category) => ReactNode
  readonly titleInput: RefObject<HTMLInputElement | null>
  readonly onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<Category>(task?.category ?? "deep")
  const [length, setLength] = useState<number | null>(task?.minutes ?? 30)
  const [start, setStart] = useState<number | null>(task?.start ?? null)
  const [tried, setTried] = useState(false)
  const startButton = useRef<HTMLButtonElement>(null)

  const minutes = Math.min(MAX_MINUTES, Math.max(STEP, Math.ceil((length ?? STEP) / STEP) * STEP))
  const fits = (at: number) =>
    at + minutes <= DAY_END && clashAt(planner.tasks, task?.id ?? null, at, minutes) === undefined
  const clash =
    start === null ? undefined : clashAt(planner.tasks, task?.id ?? null, start, minutes)
  const titleError = title.trim() === "" ? "Write what there is to do" : undefined
  const startError =
    start === null || fits(start)
      ? undefined
      : clash === undefined
        ? "The day ends before this task would"
        : `Overlaps ${clash.title}. Pick another start or a shorter time`

  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    setTried(true)
    if (titleError !== undefined) return titleInput.current?.focus()
    if (startError !== undefined) return startButton.current?.focus()
    const draft = { title: title.trim(), category, minutes, start }
    if (task === undefined) planner.add(draft)
    else planner.update(task.id, draft)
    onClose()
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <header>
        <Dialog.Title data-part="title">
          {task === undefined ? "New task" : "Edit task"}
        </Dialog.Title>
        <Dialog.Close className={styles.close} aria-label="Close">
          <IconX aria-hidden="true" size={20} />
        </Dialog.Close>
      </header>
      <Field.Root className={styles.field} invalid={tried && titleError !== undefined}>
        <Field.Label data-part="label">Task</Field.Label>
        <Field.Control
          ref={titleInput}
          data-part="input"
          autoComplete="off"
          maxLength={80}
          value={title}
          onValueChange={setTitle}
        />
        {tried && titleError !== undefined && (
          <Field.Error match className={styles.error}>
            {titleError}
          </Field.Error>
        )}
      </Field.Root>
      <fieldset className={styles.field}>
        <legend data-part="label" id="task-category">
          Category
        </legend>
        <RadioGroup
          className={styles.choices}
          aria-labelledby="task-category"
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map((name) => (
            // The radio inside is the control of this label.
            // oxlint-disable-next-line jsx-a11y/label-has-associated-control
            <label key={name} data-part="choice" data-category={name}>
              <Radio.Root value={name} className={styles.radio} />
              {mark(name)}
              <span>{CATEGORY_NAMES[name]}</span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <div className={styles.pair}>
        <Field.Root className={styles.field}>
          <Field.Label data-part="label">Length</Field.Label>
          <NumberField.Root
            value={length}
            onValueChange={setLength}
            min={STEP}
            max={MAX_MINUTES}
            step={STEP}
            largeStep={60}
            snapOnStep
            locale="en-GB"
            format={{ style: "unit", unit: "minute", unitDisplay: "short" }}
          >
            <NumberField.Group className={styles.stepper} data-part="input">
              <NumberField.Decrement aria-label="Shorter">
                <IconMinus aria-hidden="true" size={18} />
              </NumberField.Decrement>
              <NumberField.Input />
              <NumberField.Increment aria-label="Longer">
                <IconPlus aria-hidden="true" size={18} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>
        <Field.Root className={styles.field} invalid={startError !== undefined}>
          <Select.Root value={start} onValueChange={setStart}>
            <Select.Label data-part="label">Start</Select.Label>
            <Select.Trigger ref={startButton} className={styles.select} data-part="input">
              <Select.Value>
                {(value: number | null) => (value === null ? "Not scheduled" : clock(value))}
              </Select.Value>
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner
                className={styles.floating}
                sideOffset={6}
                alignItemWithTrigger={false}
              >
                <Select.Popup className={cx(theme, styles.options)}>
                  <Select.List>
                    <Select.Item value={null} className={styles.option}>
                      <Select.ItemText>Not scheduled</Select.ItemText>
                      <Select.ItemIndicator>
                        <IconCheck aria-hidden="true" size={16} />
                      </Select.ItemIndicator>
                    </Select.Item>
                    {STARTS.map((at) => (
                      <Select.Item
                        key={at}
                        value={at}
                        disabled={!fits(at)}
                        className={styles.option}
                      >
                        <Select.ItemText>{clock(at)}</Select.ItemText>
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
          {startError !== undefined && (
            <Field.Error match className={styles.error}>
              {startError}
            </Field.Error>
          )}
        </Field.Root>
      </div>
      <footer>
        {task !== undefined && (
          <button
            type="button"
            data-part="button"
            data-kind="remove"
            onClick={() => {
              onClose()
              planner.remove(task.id)
            }}
          >
            <IconTrash aria-hidden="true" size={18} />
            Remove
          </button>
        )}
        <Dialog.Close data-part="button">Cancel</Dialog.Close>
        <button type="submit" data-part="button" data-kind="main">
          {task === undefined ? "Add task" : "Save task"}
        </button>
      </footer>
    </form>
  )
}

/** The sign for undoing a removal, for visions that draw it. */
export const UndoIcon = IconArrowBackUp
