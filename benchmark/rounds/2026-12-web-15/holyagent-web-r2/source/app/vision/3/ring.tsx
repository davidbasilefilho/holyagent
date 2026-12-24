import { type CSSProperties, type PointerEvent, type RefObject, useState } from "react"

import { HOURS, type Task } from "../../tide/data"
import { clockTime, duration, timer } from "../../tide/format"
import { byStart, clashAt, type PlannerState, progressOf, remainingOf } from "../../tide/planner"
import { angleOf, arc, nearestTurn, piece, pointAt } from "./geometry"

import styles from "./nocturne.module.css"

const INNER = 226
const OUTER = 270
const MIDDLE = (INNER + OUTER) / 2

/** What the middle of the ring says: where a task would land, the time left, or the time now. */
const readout = (state: PlannerState) => {
  const { preview, clock } = state
  const held = state.tasks.find((task) => task.id === preview?.id)
  if (preview !== null && held !== undefined)
    return preview.clash === null
      ? {
          label: "Lands at",
          value: clockTime(preview.start),
          note: `until ${clockTime(preview.start + held.minutes)}`,
        }
      : {
          label: "No room at",
          value: clockTime(preview.start),
          note: `${preview.clash.title} is there`,
        }
  const running = state.tasks.find((task) => task.id === state.timer?.taskId)
  if (running !== undefined)
    return {
      label: state.timer?.running === true ? "Time left" : "Paused with",
      value: timer(remainingOf(running)),
      note: running.title,
    }
  const current = clashAt(state.tasks, null, clock, 0.01)
  const next = byStart(state.tasks).find((task) => task.start > clock)
  return {
    label: "Now",
    value: clockTime(clock),
    note:
      current !== null && current.start !== null
        ? `${current.title} until ${clockTime(current.start + current.minutes)}`
        : next === undefined
          ? "Nothing more today"
          : `Free for ${duration(next.start - clock)}`,
  }
}

/** The day as a ring of waking hours, with each task an arc at its hour. */
export const Ring = ({
  state,
  ring,
  begin,
  draggedId,
}: {
  readonly state: PlannerState
  /** The drawing, which carries how far it is turned, so a pointer finds the right hour. */
  readonly ring: RefObject<SVGSVGElement | null>
  readonly begin: (event: PointerEvent<SVGElement>, task: Task) => void
  readonly draggedId: string | undefined
}) => {
  const { preview, clock, placing } = state
  const [turn, setTurn] = useState(0)
  const tasks = byStart(state.tasks)
  const chosen = tasks.find((task) => task.id === state.selected)
  const held = state.tasks.find((task) => task.id === preview?.id)
  const top =
    placing && preview !== null && held !== undefined
      ? preview.start + held.minutes / 2
      : chosen === undefined
        ? null
        : chosen.start + chosen.minutes / 2
  const wanted = top === null ? turn : nearestTurn(turn, -angleOf(top))
  if (Math.abs(wanted - turn) > 0.01) setTurn(wanted)

  const live = state.timer !== null
  const now = angleOf(clock)
  const words = readout(state)
  return (
    <div className={styles.dial} data-clash={preview?.clash ? "" : undefined}>
      <svg ref={ring} data-turn={turn} viewBox="-320 -320 640 640" aria-hidden="true">
        <circle r={MIDDLE} className={styles.track} />
        <g
          className={styles.turning}
          style={{ "--turn": `${turn}deg` } as CSSProperties}
          data-steering={placing ? "" : undefined}
        >
          {HOURS.map((hour) => {
            const angle = angleOf(hour * 60)
            const inner = pointAt(angle, OUTER + 6)
            const outer = pointAt(angle, OUTER + (hour % 3 === 0 ? 15 : 11))
            const label = pointAt(angle, OUTER + 32)
            return (
              <g key={hour} className={styles.hour} data-main={hour % 3 === 0 ? "" : undefined}>
                <line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />
                <g transform={`translate(${label.x} ${label.y})`}>
                  <text>{String(hour).padStart(2, "0")}</text>
                </g>
              </g>
            )
          })}
          <path className={styles.seam} d={`M 0 ${-INNER} L 0 ${-OUTER}`} />

          {state.sessions.map((session, index) => (
            <path
              key={`${session.taskId}-${session.from}`}
              className={styles.trail}
              data-live={live && index === state.sessions.length - 1 ? "" : undefined}
              d={arc(angleOf(session.from), angleOf(Math.max(session.to, session.from + 1)), 212)}
            />
          ))}

          {tasks.map((task, index) => {
            const from = angleOf(task.start) + 0.35
            const to = angleOf(task.start + task.minutes) - 0.35
            const badge = pointAt((from + to) / 2, MIDDLE)
            return (
              <g
                key={`${task.id}-${task.start}`}
                className={styles.task}
                data-kind={task.category}
                data-done={task.done ? "" : undefined}
                data-chosen={state.selected === task.id ? "" : undefined}
                data-lifted={draggedId === task.id ? "" : undefined}
                style={{ "--order": index } as CSSProperties}
                onPointerDown={(event) => begin(event, task)}
              >
                <path className={styles.arc} d={arc(from, to, MIDDLE)} pathLength={1} />
                {task.focused > 0 && (
                  <path
                    className={styles.spent}
                    d={arc(from, from + (to - from) * Math.max(progressOf(task), 0.02), MIDDLE)}
                  />
                )}
                <path className={styles.halo} d={arc(from, to, OUTER + 1)} />
                <g transform={`translate(${badge.x} ${badge.y})`} className={styles.badge}>
                  <circle />
                  <text>{index + 1}</text>
                </g>
              </g>
            )
          })}

          {preview !== null && held !== undefined && (
            <path
              className={styles.landing}
              data-clash={preview.clash === null ? undefined : ""}
              d={piece(
                angleOf(preview.start),
                angleOf(preview.start + held.minutes),
                INNER - 4,
                OUTER + 4,
              )}
            />
          )}

          <g className={styles.now} style={{ rotate: `${now}deg` }}>
            <line y1={-INNER + 8} y2={-OUTER - 8} />
            {live && (
              <g className={styles.hand}>
                <line y1={-168} y2={-INNER + 8} />
                <circle cy={-168} r={5} />
              </g>
            )}
          </g>
        </g>
      </svg>
      <div className={styles.readout} role={live ? "timer" : undefined}>
        <span className={styles.label}>{words.label}</span>
        <span className={styles.numeral} data-long={words.value.length > 5 ? "" : undefined}>
          {words.value}
        </span>
        <span className={styles.note}>{words.note}</span>
      </div>
    </div>
  )
}
