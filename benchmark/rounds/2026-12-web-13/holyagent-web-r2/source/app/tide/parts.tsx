"use client"

import { Toast } from "@base-ui/react/toast"
import { Toggle } from "@base-ui/react/toggle"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconActivity,
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconClipboardText,
  IconHome,
  IconPencil,
  IconPencilBolt,
  IconPlayerPauseFilled,
  IconPlayerPlay,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNext,
  IconPlus,
  IconRotate,
  IconTrash,
  IconUsers,
  type TablerIcon,
} from "@tabler/icons-react"
import { type ReactNode, useRef } from "react"

import type { CategoryId, Task } from "./data"
import { categoryName } from "./data"
import { countdown, duration, remaining, span } from "./time"
import { focusTask, type PlacingApi } from "./use-placing"
import type { Tide } from "./use-tide"

import styles from "./parts.module.css"

/** What every vision needs around it: its toasts and its tooltips. */
export function TideProvider({ children }: { readonly children: ReactNode }) {
  return (
    <Toast.Provider limit={1}>
      <Tooltip.Provider delay={400}>{children}</Tooltip.Provider>
    </Toast.Provider>
  )
}

/** Words for a screen reader only. */
export function Hidden({ children }: { readonly children: ReactNode }) {
  return <span className={styles.hidden}>{children}</span>
}

const CATEGORY_ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  deep: IconPencilBolt,
  meeting: IconUsers,
  admin: IconClipboardText,
  health: IconActivity,
  home: IconHome,
}

/** The icon of a category. The name stands beside it or in the label of what it is on. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}) {
  const Icon = CATEGORY_ICONS[category]
  return <Icon size={size} stroke={stroke} aria-hidden="true" />
}

/** The toast of a vision, in its own clothes. */
export function Toasts({
  classes,
}: {
  readonly classes: {
    readonly viewport: string | undefined
    readonly toast: string | undefined
    readonly undo: string | undefined
  }
}) {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className={`${styles.viewport} ${classes.viewport}`}>
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className={`${styles.toast} ${classes.toast}`}>
            <Toast.Content className={styles.toastContent}>
              <Toast.Title render={<p />} className={styles.toastTitle} />
              <Toast.Action className={classes.undo} />
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

/** A button that shows an icon and says what it does in a tooltip and to a screen reader. */
export function IconButton({
  label,
  detail,
  icon: Icon,
  onClick,
  className,
  tipClass,
  size = 18,
  stroke = 1.75,
  side = "top",
}: {
  readonly label: string
  /** What the action is on, for a screen reader: the tooltip leaves it out. */
  readonly detail?: string
  readonly icon: TablerIcon
  readonly onClick: () => void
  readonly className: string | undefined
  readonly tipClass: string | undefined
  readonly size?: number
  readonly stroke?: number
  readonly side?: "top" | "bottom" | "left" | "right"
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        data-no-drag=""
        className={className}
        aria-label={detail === undefined ? label : `${label}: ${detail}`}
        onClick={onClick}
      >
        <Icon size={size} stroke={stroke} aria-hidden="true" />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} side={side} className={styles.tip}>
          <Tooltip.Popup className={tipClass}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** The time left as digits that keep their places, so the number does not shiver as it counts. */
export function Digits({
  seconds,
  className,
}: {
  readonly seconds: number
  readonly className?: string | undefined
}) {
  const text = countdown(seconds)
  return (
    <span className={`${styles.digits} ${className ?? ""}`}>
      <Hidden>{text}</Hidden>
      <span aria-hidden="true" className={styles.digitRow}>
        {Array.from(text, (character, index) => (
          <span
            // The places of a countdown never move, so their position is their identity.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            className={character === ":" ? styles.colon : styles.digit}
          >
            {character}
          </span>
        ))}
      </span>
    </span>
  )
}

/** One thing a person can do with a task. */
export interface TaskAction {
  readonly id: "done" | "start" | "move" | "unschedule" | "edit" | "remove"
  readonly label: string
  readonly icon: TablerIcon
  readonly run: () => void
}

/** Everything a person can do with a task, in the order each vision shows it. */
export const taskActions = (
  task: Task,
  {
    tide,
    placing,
    edit,
    words,
  }: {
    readonly tide: Tide
    readonly placing: PlacingApi
    readonly edit: (task: Task) => void
    /** The vision's own words for putting a task on the day and taking it off. */
    readonly words: { readonly place: string; readonly unschedule: string }
  },
): ReadonlyArray<TaskAction> => [
  {
    id: "done",
    label: task.done ? "Reopen" : "Done",
    icon: task.done ? IconRotate : IconCheck,
    run: () => tide.toggleDone(task.id),
  },
  ...(task.done
    ? []
    : ([
        {
          id: "start",
          label: "Start focus",
          icon: IconPlayerPlay,
          run: () => tide.start(task.id),
        },
      ] satisfies ReadonlyArray<TaskAction>)),
  {
    id: "move",
    label: task.start === null ? words.place : "Move",
    icon: IconArrowsMove,
    run: () => placing.begin(task),
  },
  ...(task.start === null
    ? []
    : ([
        {
          id: "unschedule",
          label: words.unschedule,
          icon: IconArrowBackUp,
          run: () => tide.unschedule(task.id),
        },
      ] satisfies ReadonlyArray<TaskAction>)),
  { id: "edit", label: "Edit", icon: IconPencil, run: () => edit(task) },
  {
    id: "remove",
    label: "Remove",
    icon: IconTrash,
    run: () => {
      // The control goes with its task, so the keyboard moves to the task beside it.
      const list = task.start === null ? tide.waiting : tide.scheduled
      const index = list.findIndex(({ id }) => id === task.id)
      const beside = list[index + 1] ?? list[index - 1]
      tide.remove(task.id)
      if (beside !== undefined) focusTask(beside.id)
    },
  },
]

/** Start, pause, go on and stop: one button that keeps its place, and stop beside it. */
export function TimerControls({
  tide,
  task,
  classes,
  size = 20,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly classes: { readonly primary: string | undefined; readonly stop: string | undefined }
  readonly size?: number
}) {
  const primary = useRef<HTMLButtonElement>(null)
  const { timer } = tide
  const active = timer?.taskId === task.id
  const finished = remaining(task) <= 0 && !task.done
  const [label, Icon, run] = active
    ? timer.running
      ? (["Pause", IconPlayerPauseFilled, tide.pause] as const)
      : (["Resume", IconPlayerPlayFilled, tide.resume] as const)
    : finished
      ? (["Add 15 min", IconPlus, () => tide.extend(task.id)] as const)
      : task.done
        ? (["Reopen", IconRotate, () => tide.toggleDone(task.id)] as const)
        : (["Start focus", IconPlayerPlayFilled, () => tide.start(task.id)] as const)
  return (
    <>
      <button
        ref={primary}
        type="button"
        className={classes.primary}
        data-state={active ? "active" : "idle"}
        onClick={() => void run()}
      >
        <Icon size={size} aria-hidden="true" />
        {label}
      </button>
      {active ? (
        <button
          type="button"
          className={classes.stop}
          onClick={() => {
            tide.stop()
            primary.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={size} aria-hidden="true" />
          Stop
        </button>
      ) : finished ? (
        <button
          type="button"
          className={classes.stop}
          onClick={() => {
            tide.toggleDone(task.id)
            primary.current?.focus()
          }}
        >
          <IconCheck size={size} aria-hidden="true" />
          Mark done
        </button>
      ) : null}
    </>
  )
}

/** How fast the example clock runs while the timer does, so a session can be watched in seconds. */
export function SpeedToggle({
  tide,
  className,
}: {
  readonly tide: Tide
  readonly className: string | undefined
}) {
  return (
    <Toggle
      className={className}
      pressed={tide.speed === 60}
      onPressedChange={(fast) => tide.setSpeed(fast ? 60 : 1)}
    >
      <IconPlayerTrackNext size={16} stroke={1.75} aria-hidden="true" />
      Demo speed 60×
    </Toggle>
  )
}

/** What a screen reader hears of a task: its name, kind, time and state. */
export const describeTask = (task: Task) =>
  [
    categoryName(task.category),
    task.start === null ? duration(task.minutes) : span(task.start, task.minutes),
    task.done ? "done" : task.focused > 0 ? `${duration(remaining(task) / 60)} left` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(", ")

/** The controls that place a task without dragging: arrow keys, or its buttons. */
export function PlacingBar({
  api,
  classes,
  place,
}: {
  readonly api: PlacingApi
  readonly classes: {
    readonly bar: string | undefined
    readonly text: string | undefined
    readonly button: string | undefined
    readonly primary: string | undefined
  }
  readonly place: string
}) {
  const { placing } = api
  if (placing === null || placing.mode !== "keys" || placing.start === null) return null
  const { task, start, clash } = placing
  return (
    <fieldset aria-label={`Place ${task.title}`} className={`${styles.plain} ${classes.bar}`}>
      <output className={classes.text}>
        <strong>{task.title}</strong>
        <span>
          {clash === undefined
            ? span(start, task.minutes)
            : `${span(start, task.minutes)} overlaps ${clash.title}`}
        </span>
      </output>
      <button
        type="button"
        onKeyDown={api.onKeyDown}
        className={classes.button}
        onClick={() => api.shift(-15)}
      >
        Earlier
      </button>
      <button
        type="button"
        onKeyDown={api.onKeyDown}
        className={classes.button}
        onClick={() => api.shift(15)}
      >
        Later
      </button>
      <button
        type="button"
        onKeyDown={api.onKeyDown}
        className={classes.primary}
        // The bar replaces the control that opened it, so the keyboard goes on from here.
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        aria-disabled={clash !== undefined}
        onClick={api.confirm}
      >
        {place}
      </button>
      <button
        type="button"
        onKeyDown={api.onKeyDown}
        className={classes.button}
        onClick={api.cancel}
      >
        Cancel
      </button>
    </fieldset>
  )
}

/** The timer in one line, for a narrow screen where the timer itself is a view away. */
export function MiniTimer({
  tide,
  onOpen,
  classes,
}: {
  readonly tide: Tide
  readonly onOpen: () => void
  readonly classes: {
    readonly strip: string | undefined
    readonly open: string | undefined
    readonly primary: string | undefined
    readonly stop: string | undefined
  }
}) {
  const { timed } = tide
  if (timed === undefined) return null
  return (
    <section aria-label="Timer in short" className={classes.strip}>
      <button type="button" className={classes.open} onClick={onOpen}>
        <Digits seconds={remaining(timed)} />
        <span>{timed.title}</span>
      </button>
      <TimerControls tide={tide} task={timed} classes={classes} size={18} />
    </section>
  )
}

/** The item under the pointer while it is dragged. */
export function DragGhost({
  api,
  className,
  children,
  fit = true,
}: {
  readonly api: PlacingApi
  readonly className: string | undefined
  readonly children: ReactNode
  /** Whether it keeps the size of the item it was taken from. */
  readonly fit?: boolean
}) {
  const { ghost, ghostRef } = api
  if (ghost === null) return null
  return (
    <div
      ref={ghostRef}
      aria-hidden="true"
      className={`${styles.ghost} ${className}`}
      style={{
        transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)`,
        ...(fit ? { width: ghost.width, height: ghost.height } : {}),
      }}
    >
      {children}
    </div>
  )
}
