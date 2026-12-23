import type { Task } from "../../tide/data"
import { progress } from "../../tide/plan"
import { vars } from "./pebble"

import s from "./vision.module.css"

const WIDTH = 220
const FLOOR = 244
/** The water's surface when the task is complete; the shoulder of the jar is a little above. */
const FULL = 74

const GLASS =
  "M62 34h96v12c0 12 34 20 34 54v116c0 24-14 34-36 34H64c-22 0-36-10-36-34V100c0-34 34-42 34-54z"

/** How many minutes one pebble in the jar stands for, so a jar holds sixteen at the most. */
const chunkOf = (minutes: number) => Math.ceil(minutes / 16 / 5) * 5

export const pebblesOf = (task: Task) => {
  const chunk = chunkOf(task.minutes)
  return {
    chunk,
    count: Math.ceil(task.minutes / chunk),
    settled: Math.floor(task.focused / 60 / chunk + 0.0001),
  }
}

/** Where each pebble of the jar lies: rows of four, each row shifted against the one below. */
const spot = (index: number) => {
  const row = Math.floor(index / 4)
  const column = index % 4
  const wobble = ((index * 37) % 7) - 3
  return {
    x: 52 + column * 38 + (row % 2) * 8 - 4 + wobble,
    y: FLOOR - 18 - row * 31 + ((index * 23) % 5) - 2,
    turn: ((index * 53) % 40) - 20,
  }
}

/**
 * The focus timer as a jar. A pebble drops in for every few minutes of focus, the water rises
 * around them, and the pebbles still to come are outlines.
 */
export const Jar = ({ task, running }: { readonly task: Task; readonly running: boolean }) => {
  const { count, settled } = pebblesOf(task)
  const level = FLOOR - progress(task) * (FLOOR - FULL)
  return (
    <svg
      className={s.glass}
      viewBox={`0 0 ${WIDTH} 262`}
      aria-hidden="true"
      data-running={running || undefined}
      data-kind={task.category}
    >
      <defs>
        <clipPath id="jar-inside">
          <path d={GLASS} />
        </clipPath>
      </defs>
      <path className={s.air} d={GLASS} />
      <g clipPath="url(#jar-inside)">
        <g className={s.water} style={vars({ "--level": `${level}px` })}>
          <path
            className={s.slosh}
            d={`M-110 4c18 0 37-8 55-8s37 8 55 8 37-8 55-8 37 8 55 8 37-8 55-8 37 8 55 8 37-8 55-8 37 8 55 8v260h-440z`}
          />
        </g>
        {Array.from({ length: count }, (_, index) => {
          const { x, y, turn } = spot(index)
          return (
            <g key={index} transform={`translate(${x} ${y}) rotate(${turn})`}>
              <ellipse
                className={index < settled ? s.settled : s.coming}
                rx="19"
                ry={14 + (index % 3)}
              />
            </g>
          )
        })}
      </g>
      <path className={s.rim} d={GLASS} />
      <rect className={s.lid} x="50" y="14" width="120" height="24" rx="12" />
      <path className={s.shine} d="M44 112v84" />
    </svg>
  )
}
