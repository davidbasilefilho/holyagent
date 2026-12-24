import type { CSSProperties } from "react"

import { SLOT, type Task } from "../../tide/data"
import { progressOf } from "../../tide/planner"

import styles from "./pebbles.module.css"

/** The inside of the jar in the drawing: its floor, its height, and the width between the walls. */
const FLOOR = 288
const ROOM = 208
const LEFT = 22
const WIDTH = 176

/** Where each pebble of a task rests: rows from the floor up, each row set into the gaps below. */
const stack = (count: number) => {
  const across = count <= 6 ? 3 : count <= 10 ? 4 : 5
  const step = WIDTH / (across + 0.5)
  const rise = step * 0.86
  return Array.from({ length: count }, (_, index) => {
    const pair = 2 * across - 1
    const inPair = index % pair
    const second = inPair >= across
    const row = Math.floor(index / pair) * 2 + (second ? 1 : 0)
    const column = second ? inPair - across : inPair
    // Every pebble sits a little off, so the pile looks settled rather than stacked.
    const nudge = ((index * 37) % 7) - 3
    return {
      x: LEFT + step * (column + (second ? 1.25 : 0.75)) + nudge * 0.6,
      y: FLOOR - step * 0.48 - row * rise,
      radius: step * (0.46 + ((index * 13) % 5) * 0.008),
      turn: (index * 47) % 50,
    }
  })
}

/** The focus timer as a glass jar: a pebble for each quarter of the task, and water around them. */
export const Jar = ({
  task,
  live,
  running,
}: {
  readonly task: Task
  readonly live: boolean
  readonly running: boolean
}) => {
  const pebbles = stack(task.minutes / SLOT)
  const top = Math.min(...pebbles.map(({ y, radius }) => y - radius))
  const full = Math.min(ROOM, FLOOR - top + 10)
  const level = FLOOR - full * progressOf(task)
  return (
    <svg className={styles.jar} viewBox="0 0 220 304" aria-hidden="true">
      <defs>
        <clipPath id="jar-inside">
          <path d="M58 52H162C162 72 202 74 202 108V262Q202 290 172 290H48Q18 290 18 262V108C18 74 58 72 58 52Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#jar-inside)">
        <rect className={styles.glass} width="220" height="304" />
        <path className={styles.shine} d="M36 118V214" />
        <g
          key={`${task.id}-${live}`}
          data-kind={task.category}
          data-resting={live ? undefined : ""}
          className={styles.settled}
        >
          {pebbles.map(({ x, y, radius, turn }, index) => (
            <g key={index} style={{ "--order": index } as CSSProperties}>
              <ellipse
                cx={x}
                cy={y}
                rx={radius}
                ry={radius * 0.92}
                transform={`rotate(${turn} ${x} ${y})`}
              />
            </g>
          ))}
        </g>
        <g className={styles.water} style={{ transform: `translateY(${level}px)` }}>
          <g data-running={running ? "" : undefined} className={styles.slosh}>
            <path d="M-110 0Q-82.5 -7 -55 0T0 0T55 0T110 0T165 0T220 0T275 0T330 0V304H-110Z" />
            <path d="M-110 0Q-82.5 -7 -55 0T0 0T55 0T110 0T165 0T220 0T275 0T330 0" />
          </g>
        </g>
      </g>
      <path
        className={styles.wall}
        d="M58 52C58 72 18 74 18 108V262Q18 290 48 290H172Q202 290 202 262V108C202 74 162 72 162 52"
      />
      <rect className={styles.rim} x="48" y="34" width="124" height="20" rx="10" />
    </svg>
  )
}
