"use client"

import type { CSSProperties, PointerEvent } from "react"

import { DAY_END, DAY_START, type Session, STEP, type Task } from "../../tide/data"
import { CategoryIcon } from "../../tide/parts"

import css from "./nocturne.module.css"

// The dial is drawn in a square of 1000 units around its centre. The waking hours take all of the
// circle but a small gap at the bottom, where midnight meets the morning.

const SWEEP = 346
const RADIUS = 408
const WIDTH = 78

/** The angle of a time, in degrees clockwise from the top of the unturned ring. */
export const angleOf = (minutes: number) =>
  ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP - SWEEP / 2

/** The time at an angle of the unturned ring. */
export const minuteOf = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  const held = Math.min(SWEEP / 2, Math.max(-SWEEP / 2, turned))
  return DAY_START + ((held + SWEEP / 2) / SWEEP) * (DAY_END - DAY_START)
}

const at = (angle: number, radius: number) => {
  const turn = (angle * Math.PI) / 180
  return `${(Math.sin(turn) * radius).toFixed(2)} ${(-Math.cos(turn) * radius).toFixed(2)}`
}

/** An arc between two angles on one radius. */
export const arc = (from: number, to: number, radius: number) =>
  `M${at(from, radius)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, radius)}`

/** The outline of a thick arc, for the dashed preview. */
const sector = (from: number, to: number, inner: number, outer: number) => {
  const large = to - from > 180 ? 1 : 0
  return `M${at(from, outer)}A${outer} ${outer} 0 ${large} 1 ${at(to, outer)}L${at(to, inner)}A${inner} ${inner} 0 ${large} 0 ${at(from, inner)}Z`
}

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)
const QUARTERS = Array.from(
  { length: (DAY_END - DAY_START) / STEP + 1 },
  (_, index) => DAY_START + index * STEP,
)

/** Puts something upright on the ring at an angle, however far the ring has turned. */
const upright = (angle: number, radius: number, turn: number): CSSProperties => ({
  transform: `rotate(${angle}deg) translate(0, ${-radius}px) rotate(${-angle - turn}deg)`,
})

export interface Preview {
  readonly start: number
  readonly minutes: number
  readonly blocked: boolean
}

export function Ring({
  turn,
  tasks,
  sessions,
  now,
  selectedId,
  focusedId,
  liftedId,
  timer,
  preview,
  grip,
}: {
  /** How far the ring is turned, in degrees. */
  readonly turn: number
  readonly tasks: ReadonlyArray<Task & { readonly start: number }>
  readonly sessions: ReadonlyArray<Session>
  readonly now: number
  readonly selectedId: string | null
  /** The task whose row has the keyboard focus. */
  readonly focusedId: string | null
  readonly liftedId: string | undefined
  readonly timer: { readonly task: Task; readonly running: boolean } | undefined
  readonly preview: Preview | null
  readonly grip: (task: Task) => {
    readonly onPointerDown: (event: PointerEvent<HTMLElement | SVGElement>) => void
  }
}) {
  const hand = angleOf(now)
  const share =
    timer === undefined ? 0 : Math.min(1, timer.task.focused / (timer.task.minutes * 60))
  return (
    <svg viewBox="0 0 1000 1000" className={css["dial"]} aria-hidden="true">
      <g transform="translate(500 500)">
        <g className={css["turning"]} style={{ transform: `rotate(${turn}deg)` }}>
          <path
            className={css["track"]}
            d={arc(-SWEEP / 2, SWEEP / 2, RADIUS)}
            strokeWidth={WIDTH + 14}
          />
          {QUARTERS.map((minute) => (
            <line
              key={minute}
              className={css["tick"]}
              data-hour={minute % 60 === 0 || undefined}
              y1={-352}
              y2={minute % 60 === 0 ? -340 : -347}
              transform={`rotate(${angleOf(minute)})`}
            />
          ))}
          {sessions.map((session) => (
            <path
              key={`${session.taskId}-${session.from}`}
              className={css["session"]}
              d={arc(
                angleOf(session.from / 60),
                Math.max(angleOf(session.to / 60), angleOf(session.from / 60) + 0.15),
                466,
              )}
            />
          ))}
          {tasks.map((task, index) => {
            const from = angleOf(task.start) + 0.35
            const to = angleOf(task.start + task.minutes) - 0.35
            return (
              <g
                key={task.id}
                className={css["arc"]}
                data-category={task.category}
                data-done={task.done || undefined}
                data-selected={selectedId === task.id || undefined}
                data-focused={focusedId === task.id || undefined}
                data-lifted={liftedId === task.id || undefined}
                data-timer={timer?.task.id === task.id || undefined}
                {...grip(task)}
              >
                <path
                  d={arc(from, to, RADIUS)}
                  strokeWidth={WIDTH}
                  pathLength={1}
                  style={{ animationDelay: `${index * 60}ms` }}
                />
                {selectedId === task.id || focusedId === task.id ? (
                  <path className={css["rim"]} d={arc(from, to, RADIUS + WIDTH / 2 + 7)} />
                ) : null}
                <g className={css["turning"]} style={upright((from + to) / 2, RADIUS, turn)}>
                  <g transform="translate(-15 -15)">
                    <CategoryIcon category={task.category} size={30} stroke={1.75} />
                  </g>
                </g>
              </g>
            )
          })}
          {HOURS.map((hour) => (
            <g key={hour} className={css["turning"]} style={upright(angleOf(hour), 314, turn)}>
              {hour % 120 === 0 ? (
                <text className={css["hour"]} dy="7">
                  {hour / 60}
                </text>
              ) : null}
            </g>
          ))}
          {preview === null ? null : (
            <path
              className={css["preview"]}
              data-blocked={preview.blocked || undefined}
              d={sector(
                angleOf(preview.start),
                angleOf(preview.start + preview.minutes),
                RADIUS - WIDTH / 2,
                RADIUS + WIDTH / 2,
              )}
            />
          )}
          <g className={css["hand"]} style={{ transform: `rotate(${hand}deg)` }}>
            {timer === undefined ? null : (
              <line
                className={css["sweep"]}
                data-running={timer.running || undefined}
                y1={-262}
                y2={-462}
              />
            )}
            <line className={css["now"]} y1={-362} y2={-462} />
          </g>
        </g>
        <circle className={css["inner"]} r={262} />
        {timer === undefined ? null : (
          <g data-category={timer.task.category} className={css["timed"]}>
            <circle
              className={css["share"]}
              r={262}
              pathLength={1}
              strokeDasharray={`${share} 1`}
              transform="rotate(-90)"
            />
            <g className={css["second"]} data-running={timer.running || undefined}>
              <circle cy={-262} r={9} />
            </g>
          </g>
        )}
      </g>
    </svg>
  )
}
