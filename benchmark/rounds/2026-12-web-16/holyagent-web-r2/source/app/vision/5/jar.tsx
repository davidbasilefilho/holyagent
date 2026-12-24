"use client"

import { useId } from "react"

import type { Task } from "../../../lib/example-data"
import { focusedSeconds, type PlannerState, secondsLeft, useNow } from "../../../lib/planner"
import { countdown, duration } from "../../../lib/time"

import styles from "./pebbles.module.css"

/** The inside of the jar, in the units of its drawing. */
const FLOOR = 226
const BRIM = 62
const LEFT = 24
const WIDE = 152
const INSIDE = `M${LEFT + 24} ${BRIM - 14} H${LEFT + WIDE - 24} C${LEFT + WIDE} ${BRIM - 8} ${LEFT + WIDE} ${BRIM + 14} ${LEFT + WIDE} ${BRIM + 24} V${FLOOR - 26} Q${LEFT + WIDE} ${FLOOR} ${LEFT + WIDE - 26} ${FLOOR} H${LEFT + 26} Q${LEFT} ${FLOOR} ${LEFT} ${FLOOR - 26} V${BRIM + 24} C${LEFT} ${BRIM + 14} ${LEFT} ${BRIM - 8} ${LEFT + 24} ${BRIM - 14} Z`

/** Every pebble in the jar is five minutes of focus. */
const STEP = 5

/** Where the pebbles lie: rows that sit in the gaps of the row below. */
const layPebbles = (count: number) => {
  const size = Math.min(1.35, Math.sqrt(20 / Math.max(count, 1)))
  const wide = 15 * size
  const high = 11.5 * size
  const across = Math.max(2, Math.floor((WIDE - 16) / (wide * 2)))
  const spots: Array<{ x: number; y: number; tilt: number }> = []
  for (let row = 0; spots.length < count; row += 1) {
    const fit = row % 2 === 0 ? across : across - 1
    for (let place = 0; place < fit && spots.length < count; place += 1)
      spots.push({
        x: LEFT + WIDE / 2 + (place - (fit - 1) / 2) * wide * 2,
        y: FLOOR - 4 - high - row * high * 1.72,
        tilt: ((row * 7 + place * 13) % 5) * 6 - 12,
      })
  }
  return { spots, wide, high }
}

/** The jar: while its task runs a pebble drops in every five minutes and the water rises. */
export function Jar({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const clip = useId()
  const now = useNow(250)
  const running = state.timer.id === task.id && state.timer.since !== null
  const minutes = focusedSeconds(task, state.timer, now) / 60
  const part = Math.min(1, minutes / task.minutes)
  const text = countdown(secondsLeft(task, state.timer, now))
  const all = Math.ceil(task.minutes / STEP)
  const { spots, wide, high } = layPebbles(all)
  const inside = minutes === 0 ? 0 : Math.min(all, Math.floor(minutes / STEP) + 1)
  const level = FLOOR - part * (FLOOR - BRIM - 8)
  return (
    <>
      <svg className={styles.jar} viewBox="0 0 200 240" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <path d={INSIDE} />
          </clipPath>
        </defs>
        <path className={styles.glass} d={INSIDE} />
        <g clipPath={`url(#${clip})`}>
          {spots.slice(0, inside).map(({ x, y, tilt }) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${tilt})`}>
              <ellipse
                className={styles.drop}
                data-category={task.category}
                rx={wide - 1.5}
                ry={high - 1}
              />
            </g>
          ))}
          <g className={styles.water} style={{ transform: `translateY(${level}px)` }}>
            <path
              data-running={running || undefined}
              d="M-100 0 Q-75 -7 -50 0 T0 0 T50 0 T100 0 T150 0 T200 0 T250 0 T300 0 V200 H-100 Z"
            />
          </g>
        </g>
        {[0.25, 0.5, 0.75].map((mark) => (
          <line
            key={mark}
            className={styles.gauge}
            x1={LEFT + WIDE - 18}
            x2={LEFT + WIDE - 4}
            y1={FLOOR - mark * (FLOOR - BRIM - 8)}
            y2={FLOOR - mark * (FLOOR - BRIM - 8)}
          />
        ))}
        <path className={styles.rim} d={INSIDE} />
        <path className={styles.shine} d={`M${LEFT + 14} ${BRIM + 34} V${FLOOR - 54}`} />
        <rect className={styles.lid} x="42" y="26" width="116" height="22" rx="9" />
      </svg>
      <p className={styles.numerals} data-long={text.length > 5 || undefined} role="timer">
        {text}
      </p>
      <p className={styles.amount}>
        {duration(Math.floor(minutes))} of {duration(task.minutes)} in the jar
      </p>
    </>
  )
}

/** The time left, on its own. */
export function TimeLeft({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  return <>{countdown(secondsLeft(task, state.timer, useNow(250)))}</>
}
