"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowLeft,
  IconArrowRight,
  IconArrowsMove,
  IconArrowUp,
  IconCheck,
  IconClockPlus,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRotateClockwise,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useSyncExternalStore } from "react"

import type { Task } from "../lib/example-data"
import { focusSoon } from "../lib/motion"
import { type Planner, type PlannerState, secondsLeft, useNow } from "../lib/planner"
import { duration, span } from "../lib/time"

import styles from "./parts.module.css"

// The parts every vision needs and none should have to get right twice. They carry behavior,
// semantics and structure; a vision gives them its look through the `--t-*` variables and the
// `data-part` attributes.

/** Text for screen readers only. */
export function Unseen({ children }: { readonly children: ReactNode }) {
  return <span className={styles.unseen}>{children}</span>
}

const never = () => () => undefined

/**
 * Shows its children in the browser only. A page is generated ahead of its visit, so anything that
 * reads the clock has to wait for the browser; until then the page shows `fallback`.
 */
export function InBrowser({
  children,
  fallback,
}: {
  readonly children: ReactNode
  readonly fallback: ReactNode
}) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  return ready ? children : fallback
}

interface PlannerProps {
  readonly planner: Planner
  readonly state: PlannerState
}

/** Reads out what just happened. */
export function Announcer({ state }: { readonly state: PlannerState }) {
  return (
    <output aria-live="polite" className={styles.unseen}>
      <span key={state.said.key}>{state.said.text}</span>
    </output>
  )
}

const NOTICE_MS = 7000

/** The latest message, with its undo. It stays open while a keyboard user is on it. */
export function NoticeStrip({ planner, state }: PlannerProps) {
  const { notice } = state
  const strip = useRef<HTMLDivElement>(null)
  const key = notice?.key
  useEffect(() => {
    if (key === undefined) return undefined
    const interval = setInterval(() => {
      const box = strip.current
      if (box?.matches(":hover") === true || box?.querySelector(":focus-visible")) return
      const held = box?.contains(document.activeElement) === true
      planner.closeNotice()
      if (held) focusSoon("[data-add]")
    }, NOTICE_MS)
    return () => clearInterval(interval)
  }, [key, planner])
  return (
    <div
      ref={strip}
      className={styles.notice}
      data-part="notice"
      data-open={notice?.open === true || undefined}
      data-refusal={notice?.refusal === true || undefined}
    >
      <p>{notice?.text}</p>
      {notice?.undo === true && (
        <button
          type="button"
          data-part="notice-action"
          onClick={() => {
            const id = planner.undoRemove()
            if (id !== null) focusSoon(`[data-task="${id}"]`, "[data-add]")
          }}
        >
          Undo
        </button>
      )}
      <button
        type="button"
        data-part="notice-close"
        aria-label="Close message"
        onClick={() => {
          planner.closeNotice()
          focusSoon("[data-add]")
        }}
      >
        <IconX aria-hidden="true" size={18} />
      </button>
    </div>
  )
}

/**
 * The bar that places a task without dragging. It takes the arrow keys, Enter and Escape, and its
 * buttons do the same for a pointer or a finger.
 */
export function PlacingBar({
  planner,
  state,
  axis = "y",
}: PlannerProps & { readonly axis?: "x" | "y" }) {
  const { placing } = state
  const task = state.tasks.find(({ id }) => id === placing?.id)
  const id = task?.id
  useEffect(() => {
    if (id !== undefined) focusSoon("[data-put]")
  }, [id])
  if (placing === null || task === undefined) return null

  const back = () => focusSoon(`[data-task="${task.id}"]`, "[data-add]")
  const cancel = () => {
    planner.cancelPlacing()
    back()
  }
  const steps: Readonly<Record<string, number>> = {
    ArrowUp: -15,
    ArrowLeft: -15,
    ArrowDown: 15,
    ArrowRight: 15,
    PageUp: -60,
    PageDown: 60,
  }
  const press = (event: KeyboardEvent) => {
    const step = steps[event.key]
    if (step !== undefined) {
      event.preventDefault()
      planner.stepPlacing(step)
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }
  return (
    // The keys work from any button of the bar, so the bar listens for all of them.
    <div
      role="toolbar"
      tabIndex={-1}
      aria-label={`Placing ${task.title}`}
      className={styles.placing}
      data-part="placing"
      onKeyDown={press}
    >
      <p>
        <strong>{task.title}</strong> <span>{span(placing.start, task.minutes)}</span>
      </p>
      <div className={styles.placingButtons}>
        <button type="button" data-part="quiet" onClick={() => planner.stepPlacing(-15)}>
          {axis === "y" ? (
            <IconArrowUp aria-hidden="true" size={18} />
          ) : (
            <IconArrowLeft aria-hidden="true" size={18} />
          )}
          Earlier
        </button>
        <button type="button" data-part="quiet" onClick={() => planner.stepPlacing(15)}>
          {axis === "y" ? (
            <IconArrowDown aria-hidden="true" size={18} />
          ) : (
            <IconArrowRight aria-hidden="true" size={18} />
          )}
          Later
        </button>
        <button type="button" data-part="quiet" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          data-put=""
          data-part="primary"
          onClick={() => {
            planner.putPlacing()
            back()
          }}
        >
          <IconCheck aria-hidden="true" size={18} />
          Put here
        </button>
      </div>
    </div>
  )
}

/** The handle that lifts a task by touch and, pressed, places it without dragging. */
export function Grip({
  planner,
  task,
  size = 18,
  children,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly size?: number
  readonly children?: ReactNode
}) {
  const verb = task.start === null ? "Schedule" : "Move"
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        data-grip=""
        data-part="grip"
        className={styles.grip}
        aria-label={`${verb} ${task.title}`}
        onClick={() => planner.beginPlacing(task.id)}
      >
        {children ?? <IconGripVertical aria-hidden="true" size={size} />}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className={styles.over}>
          <Tooltip.Popup className={styles.tip}>
            Drag to {verb.toLowerCase()}, or press to pick a time
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Marks a task done, from the row it is in. */
export function DoneBox({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  return (
    <Checkbox.Root
      checked={task.done}
      onCheckedChange={() => planner.toggleDone(task.id)}
      aria-label={`${task.title}: done`}
      className={styles.done}
      data-part="done"
      data-nodrag=""
    >
      <Checkbox.Indicator className={styles.tick} keepMounted>
        <IconCheck aria-hidden="true" size={14} stroke={3} />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

/** Everything that can be done with one task, as a row of buttons. */
export function TaskActions({
  planner,
  state,
  task,
  onEdit,
  back,
  withFocus = true,
  onAct,
}: PlannerProps & {
  readonly task: Task
  readonly onEdit: (id: string) => void
  /** What this vision calls the place where unscheduled tasks wait. */
  readonly back: string
  readonly withFocus?: boolean
  /** Called when any of the actions is pressed. */
  readonly onAct?: () => void
}) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const paused = state.timer.id === task.id && state.timer.since === null
  const act = (work: () => void) => () => {
    work()
    onAct?.()
  }
  return (
    <fieldset
      aria-label={`Actions for ${task.title}`}
      className={styles.actions}
      data-part="actions"
    >
      <button type="button" onClick={act(() => planner.toggleDone(task.id))}>
        {task.done ? (
          <IconRotateClockwise aria-hidden="true" size={18} />
        ) : (
          <IconCheck aria-hidden="true" size={18} />
        )}
        <span>{task.done ? "Reopen" : "Done"}</span>
      </button>
      {withFocus && (
        <button
          type="button"
          disabled={task.done}
          onClick={act(() => (running ? planner.pauseFocus() : planner.startFocus(task.id)))}
        >
          {running ? (
            <IconPlayerPauseFilled aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
          )}
          <span>{running ? "Pause" : paused ? "Resume" : "Focus"}</span>
        </button>
      )}
      <button type="button" onClick={act(() => planner.beginPlacing(task.id))}>
        <IconArrowsMove aria-hidden="true" size={18} />
        <span>{task.start === null ? "Schedule" : "Move"}</span>
      </button>
      {task.start !== null && (
        <button
          type="button"
          onClick={act(() => {
            planner.unschedule(task.id)
            focusSoon(`[data-task="${task.id}"]`, "[data-add]")
          })}
        >
          <IconArrowBackUp aria-hidden="true" size={18} />
          <span>{back}</span>
        </button>
      )}
      <button type="button" onClick={act(() => onEdit(task.id))}>
        <IconPencil aria-hidden="true" size={18} />
        <span>Edit</span>
      </button>
      <button
        type="button"
        onClick={act(() => {
          planner.remove(task.id)
          focusSoon("[data-part=notice-action]", "[data-add]")
        })}
      >
        <IconTrash aria-hidden="true" size={18} />
        <span>Remove</span>
      </button>
    </fieldset>
  )
}

/** Starts, pauses and stops the focus on a task; once its time is up it offers what comes next. */
export function FocusControls({ planner, state, task }: PlannerProps & { readonly task: Task }) {
  const now = useNow(250)
  const active = state.timer.id === task.id
  const running = active && state.timer.since !== null
  const spent = secondsLeft(task, state.timer, now) <= 0
  if (task.done)
    return (
      <div className={styles.controls} data-part="controls">
        <button
          type="button"
          data-part="primary"
          data-focus-main=""
          onClick={() => planner.toggleDone(task.id)}
        >
          <IconRotateClockwise aria-hidden="true" size={18} />
          Reopen task
        </button>
      </div>
    )
  if (spent && !running)
    return (
      <div className={styles.controls} data-part="controls">
        <button
          type="button"
          data-part="primary"
          data-focus-main=""
          onClick={() => planner.toggleDone(task.id)}
        >
          <IconCheck aria-hidden="true" size={18} />
          Mark done
        </button>
        <button type="button" data-part="secondary" onClick={() => planner.extend(task.id)}>
          <IconClockPlus aria-hidden="true" size={18} />
          Add 15 min
        </button>
      </div>
    )
  return (
    <div className={styles.controls} data-part="controls">
      <button
        type="button"
        data-part="primary"
        data-focus-main=""
        onClick={() => (running ? planner.pauseFocus() : planner.startFocus(task.id))}
      >
        {running ? (
          <IconPlayerPauseFilled aria-hidden="true" size={18} />
        ) : (
          <IconPlayerPlayFilled aria-hidden="true" size={18} />
        )}
        {running ? "Pause" : active ? "Resume" : "Start focus"}
      </button>
      <button
        type="button"
        data-part="secondary"
        disabled={!active}
        onClick={() => {
          planner.stopFocus()
          focusSoon("[data-focus-main]")
        }}
      >
        <IconPlayerStopFilled aria-hidden="true" size={18} />
        Stop
      </button>
    </div>
  )
}

/** The actions of the task just picked, over the foot of a narrow screen, so nothing moves for it. */
export function PickedStrip({
  onClose,
  ...rest
}: Parameters<typeof TaskActions>[0] & { readonly onClose: () => void }) {
  return (
    <div className={styles.strip} data-part="strip">
      <div className={styles.stripHead}>
        <p>
          <strong>{rest.task.title}</strong>
        </p>
        <button type="button" aria-label="Close actions" onClick={onClose}>
          <IconX aria-hidden="true" size={18} />
        </button>
      </div>
      <TaskActions {...rest} />
    </div>
  )
}

/** The words a screen reader gets after a task's title. */
export function TaskFacts({ task }: { readonly task: Task }) {
  return (
    <Unseen>
      , {duration(task.minutes)}
      {task.start === null ? "" : `, ${span(task.start, task.minutes)}`}
      {task.done ? ", done" : ""}
    </Unseen>
  )
}
