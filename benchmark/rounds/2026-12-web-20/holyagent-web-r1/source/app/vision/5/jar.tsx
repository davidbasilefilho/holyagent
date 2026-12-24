"use client"

import type { Task } from "../../tide/data"
import { progressOf } from "../../tide/store"
import { STEP } from "../../tide/time"

import styles from "./pebbles.module.css"

// The jar, in the units of its drawing: the inside runs from FLOOR up to FULL.
const LEFT = 26
const RIGHT = 214
const FLOOR = 322
const FULL = 62

const GLASS =
  "M58 34 C58 52 22 54 22 84 V298 C22 318 32 328 52 328 H188 C208 328 218 318 218 298 V84 C218 54 182 52 182 34 Z"

/** One pebble for every quarter hour, piled up from the floor in staggered rows. */
const pile = (count: number) => {
  const radius = count <= 4 ? 27 : count <= 8 ? 23 : 18.5
  const perRow = Math.floor((RIGHT - LEFT - 8) / (radius * 2))
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow)
    const inRow = Math.min(perRow, count - row * perRow)
    const width = inRow * radius * 2
    const lean = row % 2 === 0 ? -5 : 6
    return {
      radius,
      x: (LEFT + RIGHT) / 2 - width / 2 + radius + (index % perRow) * radius * 2 + lean,
      y: FLOOR - radius * 0.82 - row * radius * 1.62,
      tilt: ((index * 37) % 40) - 20,
    }
  })
}

/**
 * The timer as a glass jar. The water stands at the share of the task that is done, and the pebbles
 * drop in when the focus starts; until then their places are only outlined.
 */
export function Jar({ task, on }: { readonly task: Task; readonly on: boolean }) {
  const progress = progressOf(task)
  const pebbles = pile(Math.round(task.minutes / STEP))
  return (
    <svg
      className={styles["jar"]}
      viewBox="0 0 240 340"
      aria-hidden="true"
      data-on={on || undefined}
    >
      <clipPath id="jar-inside">
        <path d={GLASS} />
      </clipPath>
      <path className={styles["glass"]} d={GLASS} />
      <g clipPath="url(#jar-inside)">
        <g
          className={styles["water"]}
          style={{ transform: `translateY(${FLOOR + 8 - progress * (FLOOR - FULL)}px)` }}
        >
          <g className={styles["slosh"]}>
            <path
              className={styles["wave"]}
              d="M-240 0 Q-210 -9 -180 0 T-120 0 T-60 0 T0 0 T60 0 T120 0 T180 0 T240 0 T300 0 T360 0 T420 0 T480 0 V340 H-240 Z"
            />
          </g>
        </g>
        <g data-category={task.category} key={`${task.id} ${on}`}>
          {pebbles.map(({ x, y, radius, tilt }, index) => (
            <g key={index} style={{ transform: `translate(${x}px, ${y}px) rotate(${tilt}deg)` }}>
              <ellipse
                className={styles["jarPebble"]}
                rx={radius * 0.97}
                ry={radius * 0.8}
                style={{ animationDelay: `${index * 70}ms` }}
              />
            </g>
          ))}
        </g>
      </g>
      {[0.25, 0.5, 0.75].map((mark) => (
        <path
          key={mark}
          className={styles["mark"]}
          d={`M24 ${FLOOR + 8 - mark * (FLOOR - FULL)} h16`}
        />
      ))}
      <path className={styles["shine"]} d="M200 100 V210 M200 230 V240" />
      <path className={styles["rim"]} d={GLASS} />
      <rect className={styles["lid"]} x={50} y={10} width={140} height={26} rx={11} />
    </svg>
  )
}
