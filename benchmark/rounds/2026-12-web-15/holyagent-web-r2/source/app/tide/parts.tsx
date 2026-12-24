"use client"

import { Toast } from "@base-ui/react/toast"
import { Toggle } from "@base-ui/react/toggle"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  type Icon,
  IconArrowBackUp,
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClockPlus,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNextFilled,
  IconRotate,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import {
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  useEffect,
  useRef,
} from "react"

import { DAY_END, DAY_START, SLOT, type Task } from "./data"
import { cx, spanOf } from "./format"
import { focusSoon, taskSelector } from "./hooks"
import { byStart, type Planner, type PlannerState, remainingOf, waitingOf } from "./planner"

import base from "./base.module.css"

/** The class names of a vision's own stylesheet, by the part they dress. */
export type Styles = Readonly<Record<string, string | undefined>>

/** The selector of the button that starts and pauses the timer. */
export const TIMER_BUTTON = "[data-timer-button]"

const MessageList = ({
  planner,
  styles,
}: {
  readonly planner: Planner
  readonly styles: Styles
}) => {
  const { toasts, add, close } = Toast.useToastManager()
  useEffect(
    () =>
      planner.onNotice(({ text, undo }) => {
        close()
        add({
          title: text,
          timeout: undo === undefined ? 4500 : 9000,
          ...(undo === undefined ? {} : { data: { undo } }),
        })
      }),
    [planner, add, close],
  )
  return toasts.map((toast) => {
    const undo = (toast.data as { undo?: () => void } | undefined)?.undo
    return (
      <Toast.Root key={toast.id} toast={toast} className={cx(base.toast, styles["toast"])}>
        <Toast.Title render={<p />} />
        {undo !== undefined && (
          <button
            type="button"
            className={cx(base.undo, styles["undo"])}
            onClick={() => {
              undo()
              focusSoon("[data-task]")
            }}
          >
            <IconArrowBackUp size={18} aria-hidden="true" />
            Undo
          </button>
        )}
      </Toast.Root>
    )
  })
}

/** Says what just happened, one message at a time, aloud and on screen, with Undo after a removal. */
export const Messages = (props: { readonly planner: Planner; readonly styles: Styles }) => (
  <Toast.Provider limit={1}>
    <Toast.Portal>
      <Toast.Viewport className={cx(base.toasts, props.styles["toasts"])}>
        <MessageList {...props} />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
)

/** A button that is only an icon: its name is its label and shows as a tooltip. */
export const IconButton = ({
  name,
  styles,
  children,
  ...props
}: Omit<ComponentProps<"button">, "ref"> & {
  readonly name: string
  readonly styles: Styles
  readonly children: ReactElement
}) => (
  <Tooltip.Root>
    <Tooltip.Trigger
      {...props}
      type="button"
      aria-label={name}
      delay={400}
      className={cx(styles["iconButton"], props.className)}
    >
      {children}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Positioner sideOffset={8} className={base.layer}>
        <Tooltip.Popup className={cx(base.tooltip, styles["tooltip"])}>{name}</Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>
  </Tooltip.Root>
)

export interface TaskAction {
  readonly name: string
  readonly icon: Icon
  readonly run: () => void
}

interface ActionOptions {
  readonly edit: (id: string) => void
  /** What the vision calls the place where unscheduled tasks wait. */
  readonly shelf: string
  /** Brings the part an action continues in into view, where the parts take turns on screen. */
  readonly show?: (part: "timeline" | "timer") => void
}

/** Everything a person can do with a task besides opening it, in one order for every vision. */
export const actionsOf = (
  planner: Planner,
  state: PlannerState,
  task: Task,
  { edit, shelf, show }: ActionOptions,
): ReadonlyArray<TaskAction> => [
  {
    name: task.done ? "Reopen" : "Mark done",
    icon: task.done ? IconRotate : IconCheck,
    run: () => planner.toggleDone(task.id),
  },
  ...(state.timer?.taskId === task.id
    ? []
    : [
        {
          name: "Start focus",
          icon: IconPlayerPlayFilled,
          run: () => {
            planner.startFocus(task.id)
            show?.("timer")
            focusSoon(TIMER_BUTTON, taskSelector(task.id))
          },
        },
      ]),
  {
    name: task.start === null ? "Schedule" : "Move",
    icon: IconCalendarPlus,
    run: () => {
      show?.("timeline")
      planner.beginPlacing(task.id)
    },
  },
  ...(task.start === null
    ? []
    : [
        {
          name: `Back to ${shelf}`,
          icon: IconInbox,
          run: () => {
            planner.unschedule(task.id)
            focusSoon(taskSelector(task.id))
          },
        },
      ]),
  { name: "Edit", icon: IconPencil, run: () => edit(task.id) },
  {
    name: "Remove",
    icon: IconTrash,
    run: () => {
      const list: ReadonlyArray<Task> =
        task.start === null ? waitingOf(state.tasks) : byStart(state.tasks)
      const index = list.indexOf(task)
      const next = list[index + 1] ?? list[index - 1]
      planner.remove(task.id)
      focusSoon(...(next === undefined ? [] : [taskSelector(next.id)]), "[data-task]")
    },
  },
]

/** The buttons of the focus timer: start, pause, stop, done, and running the clock ahead. */
export const TimerControls = ({
  planner,
  state,
  task,
  styles,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly task: Task
  readonly styles: Styles
}) => {
  const active = state.timer?.taskId === task.id
  const running = active && state.timer?.running === true
  const spent = remainingOf(task) === 0
  const [name, MainIcon] = running
    ? (["Pause", IconPlayerPauseFilled] as const)
    : spent
      ? (["Add 15 min", IconClockPlus] as const)
      : active
        ? (["Resume", IconPlayerPlayFilled] as const)
        : (["Start focus", IconPlayerPlayFilled] as const)
  return (
    <fieldset className={cx(base.controls, styles["controls"])} aria-label="Focus timer">
      <button
        type="button"
        data-timer-button=""
        className={cx(base.button, styles["button"], styles["primary"])}
        onClick={() => (running ? planner.pause() : planner.startFocus(task.id))}
      >
        <MainIcon size={18} aria-hidden="true" />
        {name}
      </button>
      <button
        type="button"
        className={cx(base.button, styles["button"])}
        disabled={!active}
        onClick={() => {
          planner.stop()
          focusSoon(TIMER_BUTTON)
        }}
      >
        <IconPlayerStopFilled size={18} aria-hidden="true" />
        Stop
      </button>
      <button
        type="button"
        className={cx(base.button, styles["button"])}
        onClick={() => planner.toggleDone(task.id)}
      >
        {task.done ? (
          <IconRotate size={18} aria-hidden="true" />
        ) : (
          <IconCheck size={18} aria-hidden="true" />
        )}
        {task.done ? "Reopen" : "Done"}
      </button>
      <Tooltip.Root>
        <Tooltip.Trigger
          delay={400}
          render={
            <Toggle
              pressed={state.fast}
              onPressedChange={() => planner.toggleFast()}
              className={cx(base.button, styles["button"], styles["fast"])}
            />
          }
        >
          <IconPlayerTrackNextFilled size={18} aria-hidden="true" />
          Fast-forward
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner sideOffset={8} className={base.layer}>
            <Tooltip.Popup className={cx(base.tooltip, styles["tooltip"])}>
              Runs the day a minute every second
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </fieldset>
  )
}

export const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: SLOT,
  ArrowDown: SLOT,
  ArrowLeft: -SLOT,
  ArrowUp: -SLOT,
  PageDown: 60,
  PageUp: -60,
}

/**
 * The way to put a task on the timeline without dragging: a slider that holds the time, steered by
 * the arrow keys, or by the buttons beside it. The timeline shows the place as it moves.
 */
export const Placing = ({
  planner,
  state,
  styles,
  steps = STEPS,
  onPlaced,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly styles: Styles
  /** How far each key moves the task in minutes, for a timeline of another shape. */
  readonly steps?: Readonly<Record<string, number>>
  /** Runs once the task has its place, for a vision that shows it in another part. */
  readonly onPlaced?: () => void
}) => {
  const slider = useRef<HTMLInputElement>(null)
  const opener = useRef<Element>(null)
  const { preview } = state
  const task = state.tasks.find((entry) => entry.id === preview?.id)
  const id = state.placing ? task?.id : undefined
  useEffect(() => {
    if (id === undefined) return
    opener.current = document.activeElement
    slider.current?.focus({ preventScroll: true })
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      planner.clearPreview()
      focusSoon(taskSelector(id), opener.current, TIMER_BUTTON)
    }
    addEventListener("keydown", cancel)
    return () => removeEventListener("keydown", cancel)
  }, [id, planner])
  if (!state.placing || preview === null || task === undefined) return null

  const place = () => {
    if (!planner.place()) return
    onPlaced?.()
    focusSoon(taskSelector(task.id), opener.current, TIMER_BUTTON)
  }
  const steer = (event: ReactKeyboardEvent) => {
    const step = steps[event.key]
    if (step !== undefined) planner.nudge(step)
    else if (event.key === "Enter") place()
    else return
    event.preventDefault()
  }
  const span = spanOf(preview.start, task.minutes)
  const status = preview.clash === null ? "Free" : `Taken by ${preview.clash.title}`
  return (
    <fieldset aria-label={`Place ${task.title}`} className={cx(base.placing, styles["placing"])}>
      <div
        className={cx(base.placingValue, styles["placingValue"])}
        data-clash={preview.clash === null ? undefined : ""}
      >
        <strong>{span}</strong>
        <span>{status}</span>
        <input
          ref={slider}
          type="range"
          min={DAY_START}
          max={DAY_END - task.minutes}
          step={SLOT}
          value={preview.start}
          aria-label={`Start of ${task.title}`}
          aria-valuetext={`${span}. ${status}`}
          className={base.range}
          onChange={(event) => planner.setPreview(task.id, Number(event.target.value))}
          onKeyDown={steer}
        />
      </div>
      <button
        type="button"
        className={cx(base.button, styles["button"])}
        onClick={() => planner.nudge(-SLOT)}
      >
        <IconChevronLeft size={18} aria-hidden="true" />
        Earlier
      </button>
      <button
        type="button"
        className={cx(base.button, styles["button"])}
        onClick={() => planner.nudge(SLOT)}
      >
        Later
        <IconChevronRight size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={cx(base.button, styles["button"], styles["primary"])}
        onClick={place}
      >
        <IconCheck size={18} aria-hidden="true" />
        Place here
      </button>
      <button
        type="button"
        className={cx(base.button, styles["button"])}
        onClick={() => {
          planner.clearPreview()
          focusSoon(taskSelector(task.id), opener.current, TIMER_BUTTON)
        }}
      >
        <IconX size={18} aria-hidden="true" />
        Cancel
      </button>
    </fieldset>
  )
}
