"use client"

import type { CSSProperties, PointerEvent } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { scheduled, share, type TideState } from "../../tide/state"
import { clock } from "../../tide/time"
import type { Placer } from "../../tide/use-placing"

import styles from "./nocturne.module.css"

// The ring is drawn in a square of 1000. The waking hours take 340 degrees of it and the night is
// the gap that is left. Angles are measured from the top, clockwise.

const LENGTH = DAY_END - DAY_START
const SWEEP = 340

/** The angle of a minute of the day on a ring that has not turned. */
export const angleOf = (minute: number) => ((minute - DAY_START) / LENGTH) * SWEEP - SWEEP / 2

/** The minute of the day at an angle, kept inside the waking hours. */
export const minuteAt = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  const kept = Math.max(-SWEEP / 2, Math.min(SWEEP / 2, turned))
  return DAY_START + ((kept + SWEEP / 2) / SWEEP) * LENGTH
}

const point = (angle: number, radius: number) => {
  const radians = (angle * Math.PI) / 180
  return `${(500 + radius * Math.sin(radians)).toFixed(2)} ${(500 - radius * Math.cos(radians)).toFixed(2)}`
}

/** An arc between two angles, as the path of a stroke. */
export const arc = (from: number, to: number, radius: number) =>
  `M${point(from, radius)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, radius)}`

const RADIUS = 408
const HOURS = Array.from({ length: LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)

/** The arc of a task, a hair shorter than its time so that neighbours stay apart. */
const taskArc = (start: number, minutes: number) =>
  arc(angleOf(start) + 0.5, angleOf(start + minutes) - 0.5, RADIUS)

/** Something small held upright at an angle while the ring turns under it. */
const upright = (angle: number, radius: number, turn: number): CSSProperties => ({
  transform: `translate(500px, 500px) rotate(${angle}deg) translateY(${-radius}px) rotate(${-angle - turn}deg)`,
})

export function Ring({
  state,
  placer,
  selected,
  turn,
  onSelect,
}: {
  readonly state: TideState
  readonly placer: Placer
  readonly selected: string | undefined
  /** How far the ring has turned, in degrees. */
  readonly turn: number
  readonly onSelect: (id: string) => void
}) {
  const tasks = scheduled(state.tasks)
  const active = tasks.find(({ id }) => id === state.activeId)
  const { current, task: placed } = placer
  const press = (task: Task) => (event: PointerEvent<SVGElement>) => placer.grab(task)(event)
  return (
    <svg viewBox="0 0 1000 1000" className={styles.ring} aria-hidden="true" focusable="false">
      <g className={styles.turning} style={{ transform: `rotate(${turn}deg)` }}>
        <path className={styles.trackRing} d={arc(-SWEEP / 2, SWEEP / 2, RADIUS)} />
        {HOURS.map((hour) => (
          <path
            key={hour}
            className={styles.tick}
            d={`M${point(angleOf(hour), 446)}L${point(angleOf(hour), 454)}`}
          />
        ))}
        {tasks.map((task) => (
          <g
            key={`${task.id}-${task.start}`}
            className={styles.arc}
            data-category={task.category}
            data-selected={task.id === selected || undefined}
            data-done={task.done || undefined}
            data-lifted={current?.id === task.id || undefined}
            onPointerDown={press(task)}
            onClick={() => onSelect(task.id)}
          >
            <path className={styles.planned} pathLength={1} d={taskArc(task.start, task.minutes)} />
            <path
              className={styles.focused}
              pathLength={1}
              d={taskArc(task.start, task.minutes)}
              style={{ strokeDashoffset: 1 - share(task) }}
              data-empty={task.focused === 0 || undefined}
            />
            {task.id === selected ? (
              <path
                className={styles.outline}
                d={arc(angleOf(task.start) + 0.5, angleOf(task.start + task.minutes) - 0.5, 452)}
              />
            ) : null}
            <g
              className={styles.held}
              style={upright(angleOf(task.start + task.minutes / 2), 348, turn)}
            >
              <g transform="translate(-14 -14)">
                <CategoryIcon category={task.category} size={28} stroke={1.6} />
              </g>
            </g>
          </g>
        ))}
        {current !== null && placed !== undefined && current.start !== null ? (
          <path
            className={styles.preview}
            data-clash={current.clash ?? undefined}
            d={taskArc(current.start, placed.minutes)}
          />
        ) : null}
        <path
          className={styles.nowTick}
          d="M500 142L500 40"
          style={{ transform: `rotate(${angleOf(Math.min(state.now / 60, DAY_END))}deg)` }}
        />
        {active === undefined ? null : (
          <g
            className={styles.hand}
            style={{
              transform: `rotate(${angleOf(active.start + Math.min(active.focused / 60, active.minutes))}deg)`,
            }}
          >
            <path d="M500 196L500 56" />
            <circle cx={500} cy={196} r={9} />
          </g>
        )}
        {HOURS.map((hour) => (
          <g key={hour} className={styles.held} style={upright(angleOf(hour), 480, turn)}>
            <text className={styles.hour} textAnchor="middle" dominantBaseline="central">
              {clock(hour).slice(0, -3)}
            </text>
          </g>
        ))}
      </g>
      {/* One turn a minute: the clock itself, going round while the timer runs. */}
      <circle className={styles.minute} cx={500} cy={500} r={296} />
      <g
        className={styles.second}
        data-running={(state.running && state.pace === 1) || undefined}
        style={{ animationDelay: `${-Math.floor(state.running ? 0 : state.now % 60)}s` }}
      >
        <circle cx={500} cy={204} r={7} />
      </g>
    </svg>
  )
}
