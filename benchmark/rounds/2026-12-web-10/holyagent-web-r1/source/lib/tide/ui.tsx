"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Field } from "@base-ui/react/field"
import { Menu } from "@base-ui/react/menu"
import { NumberField } from "@base-ui/react/number-field"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select } from "@base-ui/react/select"
import { Slider } from "@base-ui/react/slider"
import { Switch } from "@base-ui/react/switch"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  type Icon,
  IconArrowBackUp,
  IconBook2,
  IconBrush,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClockEdit,
  IconMinus,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRun,
  IconShoppingBag,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type SyntheticEvent,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import {
  CATEGORIES,
  type CategoryId,
  clashOf,
  clock,
  DAY_END,
  DAY_MINUTES,
  DAY_START,
  firstFree,
  leftOf,
  LENGTHS,
  span,
  STEP,
  type Task,
  timer,
} from "./model"
import { visible } from "./use-drag"
import { clashText, focusSoon, type Planner, toasts } from "./use-planner"

import base from "./ui.module.css"

/** The class names a vision gives the shared parts, from its own CSS module. */
export type Styles = Readonly<Record<string, string | undefined>>

const cx = (...names: ReadonlyArray<string | false | undefined>) => names.filter(Boolean).join(" ")

const PlannerContext = createContext<{
  readonly planner: Planner
  readonly styles: Styles
  readonly mark: (category: CategoryId) => ReactNode
} | null>(null)

/** The planner of the vision around it, with the vision's styles and category marks. */
export const useTide = () => {
  const value = useContext(PlannerContext)
  if (value === null) throw new Error("useTide needs a Tide around it")
  return value
}

const CATEGORY_ICONS: Readonly<Record<CategoryId, Icon>> = {
  craft: IconBrush,
  people: IconUsers,
  errands: IconShoppingBag,
  body: IconRun,
  study: IconBook2,
}

/** The icon that stands for a category in every vision that uses icons. */
export function CategoryIcon({
  id,
  size = 18,
}: {
  readonly id: CategoryId
  readonly size?: number
}) {
  const Mark = CATEGORY_ICONS[id]
  return <Mark aria-hidden="true" size={size} stroke={1.75} />
}

/** A button with the vision's own look, for whatever is not the main action. */
export function TextButton({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "className"> & { readonly className?: string | undefined }) {
  const { styles } = useTide()
  return <Button className={cx(base.button, styles.button, className)} {...props} />
}

/** A button that shows only an icon, with its name as a tooltip. */
export function IconButton({
  label,
  icon: Mark,
  onClick,
  className,
}: {
  readonly label: string
  readonly icon: Icon
  readonly onClick: () => void
  readonly className?: string | undefined
}) {
  const { styles } = useTide()
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className={cx(base.iconButton, styles.iconButton, className)}
        aria-label={label}
        onClick={onClick}
      >
        <Mark aria-hidden="true" size={20} stroke={1.75} />
      </Tooltip.Trigger>
      <Tooltip.Portal className={styles.theme}>
        <Tooltip.Positioner sideOffset={8} className={base.layer}>
          <Tooltip.Popup className={cx(base.tooltip, styles.tooltip)}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

interface TaskAction {
  readonly name: string
  readonly icon: Icon
  readonly run: () => void
}

/** What can be done with a task as it is now, in the order every vision offers it. */
export const useTaskActions = () => {
  const { planner } = useTide()
  return (task: Task): Readonly<Record<string, TaskAction | undefined>> => ({
    start:
      task.done || leftOf(task) === 0 || (planner.running?.id === task.id && !planner.paused)
        ? undefined
        : {
            name: planner.running?.id === task.id ? "Resume focus" : "Start focus",
            icon: IconPlayerPlay,
            run: () => planner.startFocus(task),
          },
    done: task.done
      ? { name: "Reopen", icon: IconArrowBackUp, run: () => planner.setDone(task, false) }
      : { name: "Mark done", icon: IconCheck, run: () => planner.setDone(task, true) },
    place:
      task.start === null
        ? { name: "Schedule", icon: IconCalendarPlus, run: () => planner.beginPlacing(task) }
        : { name: "Move", icon: IconClockEdit, run: () => planner.beginPlacing(task) },
    back:
      task.start === null
        ? undefined
        : {
            name: "Unschedule",
            icon: IconArrowBackUp,
            run: () => {
              planner.schedule(task, null)
              focusSoon(`[data-focus="${task.id}"]`, "[data-new-task]")
            },
          },
    edit: { name: "Edit", icon: IconPencil, run: () => planner.openEdit(task) },
    remove: { name: "Remove", icon: IconTrash, run: () => planner.remove(task) },
  })
}

/** The actions of a task behind one button, for lists too tight to show them all. */
export function TaskMenu({ task, icon: Mark }: { readonly task: Task; readonly icon: Icon }) {
  const { styles } = useTide()
  const actions = useTaskActions()(task)
  return (
    <Menu.Root>
      <Menu.Trigger
        className={cx(base.iconButton, styles.iconButton)}
        aria-label={`Actions for ${task.title}`}
      >
        <Mark aria-hidden="true" size={20} stroke={1.75} />
      </Menu.Trigger>
      <Menu.Portal className={styles.theme}>
        <Menu.Positioner sideOffset={4} align="end" className={base.layer}>
          <Menu.Popup className={cx(base.popup, styles.popup)}>
            {["start", "done", "place", "back", "edit", "remove"].map((key) => {
              const action = actions[key]
              if (action === undefined) return null
              return (
                <Menu.Item
                  key={key}
                  className={cx(base.option, styles.option)}
                  onClick={action.run}
                >
                  <action.icon aria-hidden="true" size={18} stroke={1.75} />
                  {action.name}
                </Menu.Item>
              )
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** What the timer of a vision is about: the selected task, else the one that runs. */
export const useFocusTask = () => {
  const { planner } = useTide()
  const { running, paused, selected } = planner
  const task = selected ?? running
  const on = task !== undefined && running?.id === task.id
  const state =
    task === undefined
      ? "empty"
      : task.done
        ? "done"
        : leftOf(task) === 0
          ? "over"
          : on
            ? paused
              ? "paused"
              : "running"
            : "ready"
  return { task, state, elsewhere: on ? undefined : running } as const
}

/** Start, pause and stop for the task the timer is about. The first button keeps its place. */
export function FocusControls({ className }: { readonly className?: string | undefined }) {
  const { planner, styles } = useTide()
  const { task, state } = useFocusTask()
  if (task === undefined) return null
  const main = {
    ready: { name: "Start focus", icon: IconPlayerPlay, run: () => planner.startFocus(task) },
    running: { name: "Pause", icon: IconPlayerPause, run: planner.pauseFocus },
    paused: { name: "Resume", icon: IconPlayerPlay, run: () => planner.startFocus(task) },
    over: { name: "Mark done", icon: IconCheck, run: () => planner.setDone(task, true) },
    done: { name: "Reopen", icon: IconArrowBackUp, run: () => planner.setDone(task, false) },
    empty: undefined,
  }[state]
  if (main === undefined) return null
  return (
    <div className={className} data-state={state}>
      <Button
        className={cx(base.button, styles.primary)}
        onClick={main.run}
        data-focus-main=""
        data-state={state}
      >
        <main.icon aria-hidden="true" size={20} stroke={1.75} />
        {main.name}
      </Button>
      {state === "running" || state === "paused" ? (
        <Button
          className={cx(base.button, styles.button)}
          onClick={() => {
            planner.stopFocus()
            focusSoon("[data-focus-main]")
          }}
        >
          <IconPlayerStop aria-hidden="true" size={20} stroke={1.75} />
          Stop
        </Button>
      ) : null}
    </div>
  )
}

/** The way back to the running task while another one is selected. */
export function RunningElsewhere() {
  const { planner, styles } = useTide()
  const { elsewhere } = useFocusTask()
  if (elsewhere === undefined) return null
  return (
    <Button
      className={cx(base.button, styles.button, styles.elsewhere)}
      onClick={() => planner.select(elsewhere.id)}
    >
      <span className={base.clip}>{elsewhere.title}</span>
      <span>{timer(leftOf(elsewhere))}</span>
    </Button>
  )
}

/** Digits that keep their place while they change, read out as one text. */
export function Digits({ text }: { readonly text: string }) {
  return (
    <>
      <span className={base.hidden}>{text}</span>
      <span aria-hidden="true" className={base.digits}>
        {Array.from(text, (digit, index) => (
          <span key={index} className={digit === ":" ? base.colon : base.digit}>
            {digit}
          </span>
        ))}
      </span>
    </>
  )
}

/** Text for screen readers only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={base.hidden}>{children}</span>
}

/** The switch that lets the example clock run a minute each second, to see the timer at work. */
export function FastClock() {
  const { planner, styles } = useTide()
  return (
    // The switch inside the label is a control Base UI renders, which the rule does not see.
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control
    <label className={cx(base.fast, styles.fast)}>
      <Switch.Root
        className={cx(base.switch, styles.switch)}
        checked={planner.fast}
        onCheckedChange={planner.setFast}
      >
        <Switch.Thumb className={cx(base.switchThumb, styles.switchThumb)} />
      </Switch.Root>
      Sample clock at 60×
    </label>
  )
}

const WAITING = "waiting"

const START_ITEMS: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
  { value: WAITING, label: "No time yet" },
  ...Array.from({ length: DAY_MINUTES / STEP }, (_, index) => {
    const start = DAY_START + index * STEP
    return { value: String(start), label: clock(start) }
  }),
]

function TaskForm({ task }: { readonly task: Task | undefined }) {
  const { planner, styles, mark } = useTide()
  const [title, setTitle] = useState(task?.title ?? "")
  const [category, setCategory] = useState<CategoryId>(task?.category ?? "craft")
  const [minutes, setMinutes] = useState(task?.minutes ?? 30)
  const [start, setStart] = useState(
    task === undefined || task.start === null ? WAITING : String(task.start),
  )
  const [tried, setTried] = useState(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const at = start === WAITING ? null : Number(start)
  const id = task?.id ?? null
  const clash = at === null ? undefined : clashOf(planner.tasks, id, at, minutes)
  const free = clash === undefined ? null : firstFree(planner.tasks, id, minutes, at ?? DAY_START)
  const titleError = title.trim() === "" ? "Give the task a name." : null
  const startError =
    at === null
      ? null
      : at + minutes > DAY_END
        ? "This runs past midnight. Pick an earlier start or a shorter length."
        : clash === undefined
          ? null
          : `${clashText(clash)}. ${free === null ? "No free slot is long enough." : `The next free start is ${clock(free)}.`}`

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    setTried(true)
    if (titleError !== null) {
      titleInput.current?.focus()
      return
    }
    if (startError !== null) {
      startButton.current?.focus()
      return
    }
    const draft = { title: title.trim(), category, minutes, start: at }
    const saved = task === undefined ? planner.add(draft) : task.id
    if (task !== undefined) planner.edit(task.id, draft)
    planner.closeDialog()
    focusSoon(`[data-focus="${saved}"]`, "[data-new-task]")
  }

  return (
    <form className={cx(base.form, styles.form)} onSubmit={submit} noValidate>
      <Field.Root className={cx(base.field, styles.field)} invalid={tried && titleError !== null}>
        <Field.Label className={styles.fieldLabel}>Name</Field.Label>
        <Field.Control
          ref={titleInput}
          className={cx(base.input, styles.input)}
          value={title}
          onValueChange={setTitle}
          placeholder="What needs doing?"
          autoComplete="off"
          maxLength={80}
        />
        <Field.Error match={tried && titleError !== null} className={cx(base.error, styles.error)}>
          {titleError}
        </Field.Error>
      </Field.Root>
      <div className={cx(base.field, styles.field)}>
        <span className={styles.fieldLabel} id="category-label">
          Category
        </span>
        <RadioGroup
          aria-labelledby="category-label"
          className={cx(base.radios, styles.radios)}
          value={category}
          onValueChange={setCategory}
        >
          {CATEGORIES.map(({ id: value, name }) => (
            <Radio.Root
              key={value}
              value={value}
              className={cx(base.radio, styles.radio)}
              data-category={value}
              aria-label={name}
            >
              {mark(value)}
              {name}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
      <div className={cx(base.pair, styles.pair)}>
        <Field.Root className={cx(base.field, styles.field)}>
          <Field.Label className={styles.fieldLabel}>Minutes</Field.Label>
          <NumberField.Root
            value={minutes}
            onValueChange={(value) => {
              if (value !== null)
                setMinutes(
                  Math.min(LENGTHS.max, Math.max(LENGTHS.min, Math.round(value / STEP) * STEP)),
                )
            }}
            min={LENGTHS.min}
            max={LENGTHS.max}
            step={STEP}
            smallStep={STEP}
            largeStep={60}
          >
            <NumberField.Group className={cx(base.stepper, styles.stepper)}>
              <NumberField.Decrement
                className={cx(base.step, styles.step)}
                aria-label="A quarter of an hour less"
              >
                <IconMinus aria-hidden="true" size={18} />
              </NumberField.Decrement>
              <NumberField.Input className={cx(base.stepInput, styles.stepInput)} />
              <NumberField.Increment
                className={cx(base.step, styles.step)}
                aria-label="A quarter of an hour more"
              >
                <IconPlus aria-hidden="true" size={18} />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </Field.Root>
        <Field.Root className={cx(base.field, styles.field)} invalid={startError !== null}>
          <Select.Root
            items={START_ITEMS}
            value={start}
            onValueChange={(value) => setStart(value ?? WAITING)}
          >
            <Select.Label className={styles.fieldLabel}>Starts</Select.Label>
            <Select.Trigger ref={startButton} className={cx(base.select, styles.select)}>
              <Select.Value />
              <IconChevronDown aria-hidden="true" size={18} />
            </Select.Trigger>
            <Select.Portal className={styles.theme}>
              <Select.Positioner
                className={base.layer}
                sideOffset={4}
                alignItemWithTrigger={false}
                align="start"
              >
                <Select.Popup className={cx(base.popup, styles.popup)}>
                  <Select.List className={base.options}>
                    {START_ITEMS.map(({ value, label }) => (
                      <Select.Item
                        key={value}
                        value={value}
                        className={cx(base.option, styles.option)}
                        disabled={
                          value !== WAITING &&
                          (Number(value) + minutes > DAY_END ||
                            clashOf(planner.tasks, id, Number(value), minutes) !== undefined)
                        }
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
        </Field.Root>
      </div>
      <output className={cx(base.error, styles.error)} data-empty={startError === null}>
        {startError}
      </output>
      <div className={cx(base.actions, styles.dialogActions)}>
        <Dialog.Close className={cx(base.button, styles.button)}>Cancel</Dialog.Close>
        <Button type="submit" className={cx(base.button, styles.primary)}>
          {task === undefined ? "Add task" : "Save task"}
        </Button>
      </div>
    </form>
  )
}

function TaskDialog() {
  const { planner, styles } = useTide()
  const { open, taskId, count } = planner.dialog
  const [tasksSeen, setTasksSeen] = useState<{ count: number; task: Task | undefined }>()
  if (open && tasksSeen?.count !== count) setTasksSeen({ count, task: planner.find(taskId) })
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) planner.closeDialog()
      }}
    >
      <Dialog.Portal className={styles.theme}>
        <Dialog.Backdrop className={cx(base.backdrop, styles.backdrop)} />
        <Dialog.Popup
          className={cx(base.dialog, styles.dialog)}
          initialFocus={() => visible("[data-task-dialog] input")}
          data-task-dialog=""
        >
          <Dialog.Title className={cx(base.dialogTitle, styles.dialogTitle)}>
            {taskId === null ? "New task" : "Edit task"}
          </Dialog.Title>
          <TaskForm key={count} task={tasksSeen?.task} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The keyboard way to schedule or move a task: a slider over the day, and the slot it would take. */
function PlacingBar() {
  const { planner, styles } = useTide()
  const { placing, preview, cancelPlacing } = planner
  const [last, setLast] = useState<{ readonly task: Task; readonly start: number } | null>(null)
  if (placing !== null && (last?.task !== placing.task || last.start !== placing.start))
    setLast({ task: placing.task, start: placing.start })
  const open = placing !== null
  const cancel = useEffectEvent(cancelPlacing)
  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel()
    }
    window.addEventListener("keydown", close)
    return () => window.removeEventListener("keydown", close)
  }, [open])
  const shown = placing ?? last
  if (shown === null) return null
  const { task, start } = shown
  const slot = { start, minutes: task.minutes }
  const clash = placing === null ? undefined : preview?.clash
  const latest = DAY_END - task.minutes
  const move = (by: number) =>
    planner.movePlacing(Math.min(latest, Math.max(DAY_START, start + by)))
  return (
    <section
      aria-label={`Schedule ${task.title}`}
      className={cx(base.placing, styles.placing)}
      data-placing=""
      data-open={open}
      inert={!open}
    >
      <p className={styles.placingTitle}>{task.title}</p>
      <output
        className={cx(base.block, styles.placingText)}
        aria-live="off"
        data-clash={clash !== undefined}
      >
        {clash === undefined ? span(slot) : `${clock(start)}: ${clashText(clash)}`}
      </output>
      <div className={base.placingRow}>
        <IconButton label="Earlier" icon={IconChevronLeft} onClick={() => move(-STEP)} />
        <Slider.Root
          className={base.slider}
          value={start}
          onValueChange={(value) => planner.movePlacing(value)}
          min={DAY_START}
          max={latest}
          step={STEP}
          largeStep={60}
          thumbAlignment="edge"
        >
          <Slider.Control className={base.sliderControl}>
            <Slider.Track className={cx(base.track, styles.track)}>
              <Slider.Thumb
                className={cx(base.thumb, styles.thumb)}
                aria-label={`Start of ${task.title}`}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return
                  event.preventDefault()
                  planner.confirmPlacing()
                }}
                getAriaValueText={(_, value) => {
                  const taken = clashOf(planner.tasks, task.id, value, task.minutes)
                  return `${span({ ...slot, start: value })}, ${taken === undefined ? "free" : clashText(taken)}`
                }}
              />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
        <IconButton label="Later" icon={IconChevronRight} onClick={() => move(STEP)} />
      </div>
      <div className={base.actions}>
        <Button className={cx(base.button, styles.button)} onClick={cancelPlacing}>
          Cancel
        </Button>
        <Button className={cx(base.button, styles.primary)} onClick={planner.confirmPlacing}>
          Place here
        </Button>
      </div>
    </section>
  )
}

function ToastList() {
  const { styles } = useTide()
  const { toasts: list } = Toast.useToastManager()
  return list.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={cx(base.toast, styles.toast)}>
      <Toast.Content className={base.toastContent}>
        <div>
          <Toast.Title className={styles.toastTitle} render={<p />} />
          <Toast.Description className={styles.toastText} />
        </div>
        <Toast.Action className={cx(base.button, styles.button)} />
        <Toast.Close
          className={cx(base.iconButton, styles.iconButton)}
          aria-label="Dismiss the message"
        >
          <IconX aria-hidden="true" size={18} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

/** The root of a vision: its planner, and the dialog, messages and controls that lie over it. */
export function Tide({
  planner,
  styles,
  className,
  mark,
  ghost,
  children,
}: {
  readonly planner: Planner
  readonly styles: Styles
  readonly className: string
  /** What a category looks like beside its name. */
  readonly mark: (category: CategoryId) => ReactNode
  /** What follows the pointer while a task is dragged. */
  readonly ghost: (task: Task) => ReactNode
  readonly children: ReactNode
}) {
  const { drag } = planner
  return (
    <PlannerContext value={{ planner, styles, mark }}>
      <Tooltip.Provider delay={400}>
        <Toast.Provider toastManager={toasts} limit={2} timeout={6000}>
          <div className={cx(styles.theme, className)}>
            {children}
            <PlacingBar />
            {drag === null ? null : (
              <div
                ref={planner.ghost}
                className={base.ghost}
                style={{ transform: `translate3d(${drag.x}px, ${drag.y}px, 0)` }}
                aria-hidden="true"
              >
                {ghost(drag.task)}
              </div>
            )}
            <output className={base.hidden}>{planner.announcement}</output>
          </div>
          <TaskDialog />
          <Toast.Portal className={styles.theme}>
            <Toast.Viewport className={cx(base.toasts, styles.toasts)}>
              <ToastList />
            </Toast.Viewport>
          </Toast.Portal>
        </Toast.Provider>
      </Tooltip.Provider>
    </PlannerContext>
  )
}
