import { IconSailboat } from "@tabler/icons-react"
import type { CSSProperties, PointerEvent } from "react"

import { CATEGORY_NAMES, DAY_END, DAY_START, HOURS, type Session, type Task } from "../../tide/data"
import { clockTime, duration, spanOf } from "../../tide/format"
import type { TaskAction } from "../../tide/parts"
import {
  byStart,
  type Planner,
  type PlannerState,
  progressOf,
  remainingOf,
} from "../../tide/planner"
import { WithActions } from "../../tide/with-actions"
import { Pebble, shapeOf, sizeOf } from "./pebble"

import base from "../../tide/base.module.css"
import styles from "./pebbles.module.css"

const HOUR = 60
const LENGTH = (DAY_END - DAY_START) / HOUR

/** Hours since the day began, the measure the whole stream is drawn in. */
const hoursOf = (minutes: number) => (minutes - DAY_START) / HOUR

/** How far across the stream its middle runs at an hour, in percent of the width. */
const middleOf = (hours: number) =>
  Math.round((33 + 7 * Math.sin((hours / LENGTH) * Math.PI * 6 + 0.6)) * 100) / 100

const course = (from: number, to: number) => {
  const steps = Math.max(1, Math.ceil((to - from) * 8))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const hours = from + ((to - from) * index) / steps
    return `${index === 0 ? "M" : "L"} ${middleOf(hours)} ${Math.round(hours * 1000) / 1000}`
  }).join(" ")
}

const RIVER = course(-0.5, LENGTH + 0.5)

/** Moves name cards down just enough that none covers the one above. The result is in hours. */
const cardShifts = (tasks: ReadonlyArray<Task>) => {
  const shifts = new Map<string, number>()
  let free = -1
  for (const task of byStart(tasks)) {
    const height = task.minutes >= 60 ? 0.86 : 0.6
    const middle = hoursOf(task.start + task.minutes / 2)
    const top = Math.max(middle - height / 2, free)
    shifts.set(task.id, Math.round((top + height / 2 - middle) * 100) / 100)
    free = top + height
  }
  return shifts
}

/** The day as a stream that winds down the page, with each pebble resting at its hour. */
export const Stream = ({
  planner,
  state,
  actions,
  begin,
  draggedId,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly actions: (task: Task) => ReadonlyArray<TaskAction>
  readonly begin: (event: PointerEvent<HTMLElement>, task: Task) => void
  readonly draggedId: string | undefined
}) => {
  const { preview, clock, sessions } = state
  const held = state.tasks.find((task) => task.id === preview?.id)
  const shifts = cardShifts(state.tasks)
  const now = hoursOf(clock)
  const rest = (start: number, minutes: number) => {
    const middle = hoursOf(start + minutes / 2)
    return {
      "--at": middle,
      "--x": `${middleOf(middle)}%`,
      "--d": `${sizeOf(minutes)}px`,
    } as CSSProperties
  }
  const wet = (session: Session) =>
    course(hoursOf(session.from), hoursOf(Math.max(session.to, session.from + 1)))
  return (
    <>
      <svg
        className={styles.river}
        viewBox={`0 0 100 ${LENGTH}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className={styles.bank} d={RIVER} />
        <path className={styles.bed} d={RIVER} />
        {sessions.map((session) => (
          <path key={`${session.taskId}-${session.from}`} className={styles.wet} d={wet(session)} />
        ))}
        <path className={styles.ripple} d={RIVER} />
      </svg>
      <div aria-hidden="true">
        {HOURS.map((hour) => (
          <span
            key={hour}
            className={styles.hour}
            style={{ "--at": hour - DAY_START / HOUR } as CSSProperties}
          >
            {clockTime(hour * HOUR)}
          </span>
        ))}
      </div>
      <p
        className={styles.now}
        style={{ "--at": now, "--x": `${middleOf(now)}%` } as CSSProperties}
      >
        <span>
          <span className={base.hidden}>Now </span>
          {clockTime(clock)}
        </span>
        <IconSailboat size={26} stroke={2} aria-hidden="true" />
      </p>
      <ol>
        {byStart(state.tasks).map((task) => {
          const live = state.timer?.taskId === task.id
          return (
            <li
              key={task.id}
              data-flip={task.id}
              data-lifted={draggedId === task.id ? "" : undefined}
              data-done={task.done ? "" : undefined}
              data-live={live ? "" : undefined}
              data-long={task.minutes >= 60 ? "" : undefined}
              className={styles.resting}
              style={rest(task.start, task.minutes)}
              onPointerDown={(event) => begin(event, task)}
            >
              <WithActions
                task={task}
                actions={actions(task)}
                styles={styles}
                className={styles.item}
                onOpen={() => planner.select(task.id)}
              >
                <Pebble
                  id={task.id}
                  category={task.category}
                  minutes={task.minutes}
                  done={task.done}
                />
                <span
                  className={styles.card}
                  style={{ "--shift": shifts.get(task.id) ?? 0 } as CSSProperties}
                >
                  <span className={styles.name}>{task.title}</span>
                  <span className={styles.meta}>
                    {live
                      ? `In the jar, ${duration(Math.ceil(remainingOf(task) / 60))} left`
                      : spanOf(task.start, task.minutes)}
                    <span className={base.hidden}>
                      , {CATEGORY_NAMES[task.category]}
                      {task.done ? ", done" : ""}
                    </span>
                  </span>
                  {task.focused > 0 && !task.done && (
                    <span className={styles.drops} aria-hidden="true">
                      <span style={{ scale: `${progressOf(task)} 1` }} />
                    </span>
                  )}
                </span>
              </WithActions>
            </li>
          )
        })}
      </ol>
      {preview !== null && held !== undefined && (
        <div
          data-preview=""
          data-clash={preview.clash === null ? undefined : ""}
          className={styles.landing}
          style={rest(preview.start, held.minutes)}
          aria-hidden="true"
        >
          <span className={styles.hollow} style={{ borderRadius: shapeOf(held.id) }} />
          <span className={styles.card}>
            <span className={styles.name}>{spanOf(preview.start, held.minutes)}</span>
            {preview.clash !== null && (
              <span className={styles.meta}>Taken by {preview.clash.title}</span>
            )}
          </span>
        </div>
      )}
    </>
  )
}
