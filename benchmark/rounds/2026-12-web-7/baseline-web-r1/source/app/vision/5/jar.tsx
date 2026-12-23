"use client"

import type { Task } from "../../tide/data"
import { vars } from "../../tide/parts"
import { progress } from "../../tide/plan"
import type { Tide } from "../../tide/use-tide"

import s from "./pebbles.module.css"

const FLOOR = 288
const TOP = 78
const LEFT = 30
const RIGHT = 210

/** Where the quarter-hour pebbles of a task lie in the jar: rows of three and two, the lowest first. */
const pileOf = (count: number) => {
  const rows: Array<number> = []
  for (let left = count; left > 0;) {
    const wide = count <= 2 ? left : rows.length % 2 === 0 ? 3 : 2
    rows.push(Math.min(left, wide))
    left -= wide
  }
  const height = Math.min(54, (FLOOR - TOP) / rows.length)
  const width = 56
  return rows.flatMap((inRow, row) =>
    Array.from({ length: inRow }, (_, i) => {
      const step = (RIGHT - LEFT - width - 8) / 2
      const middle = (LEFT + RIGHT) / 2
      const lean = ((row * 7 + i * 5) % 5) - 2
      return {
        x: middle + (i - (inRow - 1) / 2) * step + lean,
        y: FLOOR - 4 - height * (row + 0.5) + (lean % 2),
        rx: width / 2 - 1,
        ry: height / 2 - 1.5,
        tilt: lean * 4,
      }
    }),
  )
}

const wave = (y: number, lift: number) =>
  `M-120,${y} ${Array.from({ length: 5 }, () => `q30,${-lift} 60,0 t60,0`).join(" ")} V${FLOOR + 30} H-120 Z`

const GLASS =
  "M58,34 H182 C182,52 214,56 214,84 V266 C214,284 202,296 184,296 H56 C38,296 26,284 26,266 V84 C26,56 58,52 58,34 Z"

/**
 * The jar of a task. Its plan is a pile of pebbles, one for each quarter of an hour, that drops in
 * when the timer starts; the water stands as high as the plan has been focused.
 */
export function Jar({ tide, task }: { readonly tide: Tide; readonly task: Task | null }) {
  const filled = tide.timer !== null && tide.timer.taskId === task?.id
  const share = task === null ? 0 : progress(task)
  const pile = task === null ? [] : pileOf(task.minutes / 15)
  return (
    <svg
      className={s.jar}
      viewBox="0 0 240 304"
      aria-hidden="true"
      data-running={tide.running}
      data-fast={tide.fast}
    >
      <defs>
        <clipPath id="glass">
          <path d={GLASS} />
        </clipPath>
      </defs>
      <path className={s.glass} d={GLASS} />
      <g clipPath="url(#glass)">
        <g key={`${task?.id} ${filled}`} data-category={task?.category}>
          {pile.map((pebble, index) => (
            <ellipse
              key={index}
              className={filled ? s.dropped : s.outlined}
              style={{
                ...vars({ "--index": index }),
                transform: `translate(${pebble.x}px, ${pebble.y}px) rotate(${pebble.tilt}deg)`,
              }}
              rx={pebble.rx}
              ry={pebble.ry}
            />
          ))}
        </g>
        <g
          className={s.level}
          style={{
            transform: `translateY(${(1 - share) * (FLOOR - TOP) + (share === 0 ? 30 : 0)}px)`,
          }}
        >
          <path className={s.waterBack} d={wave(TOP, 9)} />
          <path className={s.waterFront} d={wave(TOP + 4, 7)} />
        </g>
      </g>
      <path className={s.rim} d={GLASS} />
      <path className={s.shine} d="M42,96 V214" />
      <rect className={s.lid} x="48" y="10" width="144" height="26" rx="11" />
    </svg>
  )
}
