"use client"

import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties, PointerEvent, ReactNode, Ref } from "react"

import { DAY_END, DAY_START, type Session, SLOT, type Task } from "../../lib/data"
import type { Target } from "../../lib/placement"
import { progressOf, type Scheduled } from "../../lib/planner"

import styles from "./nocturne.module.css"

/** The ring in the units of its drawing, 640 across. */
const CENTRE = 320
const RADIUS = 256
const LABELS = 301
const SWEEP = 340
/** Where the day starts, in degrees clockwise from the top: the night is a gap at the bottom. */
const DAWN = 190

/** Degrees clockwise from the top at which a minute of the day sits on the unturned ring. */
export const angleOf = (minutes: number) =>
  DAWN + ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP

/** The minute of the day at an angle of the unturned ring; the night belongs to its nearer end. */
export const minuteAt = (angle: number) => {
  const turned = (((angle - DAWN) % 360) + 360) % 360
  const day = turned <= SWEEP ? turned : turned > (SWEEP + 360) / 2 ? 0 : SWEEP
  return DAY_START + (day / SWEEP) * (DAY_END - DAY_START)
}

const point = (angle: number, radius: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  // Rounded, so the page the server writes and the one the browser draws agree to the digit.
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    x: round(CENTRE + radius * Math.cos(radians)),
    y: round(CENTRE + radius * Math.sin(radians)),
  }
}

const arc = (from: number, to: number, radius: number) => {
  const start = point(from, radius)
  const end = point(to, radius)
  return `M${start.x},${start.y} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x},${end.y}`
}

/** The arc of a stretch of the day, with a hair of space at both ends. */
const stretch = (start: number, duration: number) =>
  arc(angleOf(start) + 0.5, angleOf(start + duration) - 0.5, RADIUS)

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)
const QUARTERS = Array.from(
  { length: (DAY_END - DAY_START) / SLOT + 1 },
  (_, index) => DAY_START + index * SLOT,
)

interface Props {
  readonly face: Ref<HTMLDivElement>
  readonly turn: number
  readonly now: number
  readonly running: boolean
  readonly tasks: ReadonlyArray<Scheduled>
  readonly sessions: ReadonlyArray<Session>
  readonly chosen: string | null
  readonly target: Target | null
  readonly held: Task | undefined
  readonly onGrab: (event: PointerEvent<Element>, task: Task) => void
  readonly onChoose: (id: string) => void
  readonly children: ReactNode
}

/** The clock face: the day as a ring that turns, with the readout still in its middle. */
export function Dial({
  face,
  turn,
  now,
  running,
  tasks,
  sessions,
  chosen,
  target,
  held,
  onGrab,
  onChoose,
  children,
}: Props) {
  const upright = (angle: number, radius: number): CSSProperties => {
    const { x, y } = point(angle, radius)
    return { left: `${x / 6.4}%`, top: `${y / 6.4}%`, rotate: `${-turn}deg` }
  }
  const nowAngle = angleOf(now)
  return (
    <div className={styles["face"]} ref={face}>
      {/* The agenda beside the ring lists the same tasks for the keyboard and a screen reader. */}
      <div className={styles["dial"]} style={{ rotate: `${turn}deg` }} aria-hidden="true">
        <svg viewBox="0 0 640 640">
          <path className={styles["track"]} d={arc(DAWN, DAWN + SWEEP, RADIUS)} />
          {QUARTERS.map((minutes) => {
            const angle = angleOf(minutes)
            const from = point(angle, 284)
            const to = point(angle, minutes % 60 === 0 ? 291 : 287)
            return (
              <line
                key={minutes}
                className={styles["tick"]}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
              />
            )
          })}
          {tasks.map((task, index) => (
            <g
              key={`${task.id}-${task.start}-${task.duration}`}
              className={styles["arc"]}
              data-category={task.category}
              data-done={task.done || undefined}
              data-chosen={task.id === chosen || undefined}
              data-lifted={task.id === target?.id || undefined}
              style={{ "--i": index } as CSSProperties}
              onPointerDown={(event) => onGrab(event, task)}
              onClick={() => onChoose(task.id)}
            >
              <path pathLength={1} d={stretch(task.start, task.duration)} />
              <path
                className={styles["glow"]}
                pathLength={1}
                style={{ strokeDasharray: `${progressOf(task)} 2` }}
                visibility={task.focused === 0 ? "hidden" : undefined}
                d={stretch(task.start, task.duration)}
              />
            </g>
          ))}
          {sessions
            .filter((session) => session.to > session.from)
            .map((session) => (
              <path
                key={`${session.taskId}-${session.from}`}
                className={styles["trail"]}
                d={arc(angleOf(session.from / 60), angleOf(session.to / 60), 224)}
              />
            ))}
          {held !== undefined && target !== null && target.start !== null && (
            <path
              className={styles["landing"]}
              data-blocked={target.blocked === undefined ? undefined : ""}
              d={stretch(target.start, held.duration)}
            />
          )}
        </svg>
        <div className={styles["hand"]} style={{ rotate: `${nowAngle}deg` }}>
          <i data-running={running || undefined} />
        </div>
        {HOURS.map((minutes) => (
          <span key={minutes} className={styles["hour"]} style={upright(angleOf(minutes), LABELS)}>
            {minutes / 60}
          </span>
        ))}
        {tasks.map((task, index) => (
          <span
            key={task.id}
            className={styles["badge"]}
            data-category={task.category}
            style={upright(angleOf(task.start + task.duration / 2), RADIUS)}
          >
            {task.done ? <IconCheck size={16} stroke={2.6} /> : index + 1}
          </span>
        ))}
      </div>
      <div className={styles["readout"]}>{children}</div>
    </div>
  )
}
