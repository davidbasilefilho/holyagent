"use client"

import type { Task } from "../../tide/data"
import { progressOf } from "../../tide/planner"
import { STEP } from "../../tide/time"

import styles from "./pebbles.module.css"

// The jar is drawn on 220 by 270 units. A task fills it with one pebble for each quarter hour.

const FLOOR = 252
const LEFT = 30
const WIDTH = 160
const HEIGHT = 178

const GLASS =
  "M54 34 H166 V46 Q166 54 174 58 Q202 70 202 98 V226 Q202 260 168 260 H52 Q18 260 18 226 V98 Q18 70 46 58 Q54 54 54 46 Z"

const WAVE = "M-120 0 Q-90 -7 -60 0 T0 0 T60 0 T120 0 T180 0 T240 0 T300 0 T360 0 V260 H-120 Z"

/** Where each quarter's pebble rests: rows from the floor up, each a little out of line. */
const restingPlaces = (count: number) => {
  const columns = count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4
  const rows = Math.ceil(count / columns)
  const width = Math.min(72, WIDTH / columns - 4)
  const height = Math.min(width * 0.74, HEIGHT / rows - 2)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const inRow = Math.min(columns, count - row * columns)
    const place = index % columns
    const lean = row % 2 === 0 ? -3 : 3
    return {
      x: LEFT + WIDTH / 2 + (place - (inRow - 1) / 2) * (width + 4) + lean,
      y: FLOOR - height / 2 - row * (height + 1) - (place % 2) * 2,
      rx: width / 2,
      ry: height / 2,
      tilt: ((index * 37) % 17) - 8,
      top: FLOOR - (row + 1) * (height + 1),
    }
  })
}

/** The focus timer as a jar: a pebble settles for each quarter, and water rises around them. */
export function Jar({ task, running }: { readonly task: Task | null; readonly running: boolean }) {
  const places = task === null ? [] : restingPlaces(Math.ceil(task.duration / STEP))
  const progress = task === null ? 0 : progressOf(task)
  const settled =
    progress === 0 ? 0 : Math.min(places.length, Math.floor(progress * places.length) + 1)
  const full = Math.min(...places.map(({ top }) => top), FLOOR) - 10
  const level = progress === 0 ? 270 : FLOOR + 4 - progress * (FLOOR + 4 - full)
  return (
    <svg
      viewBox="0 0 220 270"
      className={styles["jarGlass"]}
      data-running={running || undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="jar-glass">
          <path d={GLASS} />
        </clipPath>
      </defs>
      <path d={GLASS} className={styles["glass"]} />
      <g clipPath="url(#jar-glass)">
        {places.map(({ x, y, rx, ry, tilt }, index) => {
          const inside = index < settled
          return (
            <g key={`${task?.id}-${index}-${inside}`} transform={`rotate(${tilt} ${x} ${y})`}>
              <ellipse
                cx={x}
                cy={y}
                rx={rx - 1}
                ry={ry - 1}
                className={inside ? styles["jarPebble"] : styles["jarPlace"]}
                data-category={task?.category}
                style={{ animationDelay: `${index * 50}ms` }}
              />
            </g>
          )
        })}
        <g className={styles["level"]} style={{ transform: `translateY(${level}px)` }}>
          <path d={WAVE} className={styles["jarWave"]} />
          <path d={WAVE} className={styles["jarWaveBack"]} />
        </g>
      </g>
      <path d={GLASS} className={styles["glassEdge"]} />
      <path d="M34 104 V196" className={styles["shine"]} />
      <rect x="46" y="14" width="128" height="22" rx="10" className={styles["lid"]} />
    </svg>
  )
}
