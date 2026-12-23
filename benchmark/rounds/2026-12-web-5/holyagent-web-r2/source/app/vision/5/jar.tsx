"use client"

import { type CSSProperties, useState } from "react"

import type { Task } from "../../lib/data"
import { progressOf } from "../../lib/planner"

import styles from "./pebbles.module.css"

/** The minutes one small stone in the jar stands for. */
export const STONE = 5

const LEFT = 26
const RIGHT = 174
const FLOOR = 238
const DEPTH = 176

/** Packs a number of stones into the jar in staggered layers, the largest that still fit. */
const packStones = (count: number) => {
  for (let across = 3; ; across += 1) {
    const radius = (RIGHT - LEFT) / (2 * across + 1)
    const rise = radius * 1.72
    const layers = Math.ceil(count / across)
    if (layers * rise + radius * 0.3 > DEPTH && across < 14) continue
    return Array.from({ length: count }, (_, index) => {
      const layer = Math.floor(index / across)
      const place = index % across
      return {
        x: LEFT + radius + place * radius * 2 + (layer % 2 === 0 ? 0 : radius),
        y: FLOOR - radius - layer * rise,
        radius: radius * 0.94,
        turn: (index * 47) % 180,
      }
    })
  }
}

const OUTLINE =
  "M44 22H156V38C156 46 182 52 182 74V226Q182 246 162 246H38Q18 246 18 226V74C18 52 44 46 44 38Z"

/** The focus timer as a glass jar: a stone for every five minutes, and water up to what is done. */
export function Jar({ task, running }: { readonly task: Task; readonly running: boolean }) {
  const stones = packStones(Math.ceil(task.duration / STONE))
  const settled = Math.floor(task.focused / (STONE * 60))
  const surface = Math.min(...stones.map(({ y, radius }) => y - radius)) - 4
  // Only a stone that settles while the jar is on screen is seen to drop.
  const [resting] = useState(settled)
  const level = (FLOOR + 8 - surface) * (1 - progressOf(task))
  return (
    <svg
      className={styles["jar"]}
      viewBox="0 0 200 256"
      data-running={running || undefined}
      data-category={task.category}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="jar-inside">
          <path d={OUTLINE} />
        </clipPath>
      </defs>
      <path className={styles["glass"]} d={OUTLINE} />
      <g clipPath="url(#jar-inside)">
        {stones.map(({ x, y, radius, turn }, index) => (
          <g
            key={`${x}-${y}`}
            data-settled={index < settled || undefined}
            data-fresh={(index < settled && index >= resting) || undefined}
          >
            <ellipse
              cx={Math.round(x * 10) / 10}
              cy={Math.round(y * 10) / 10}
              rx={Math.round(radius * 10) / 10}
              ry={Math.round(radius * 8.8) / 10}
              transform={`rotate(${turn} ${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10})`}
            />
          </g>
        ))}
        <g
          className={styles["water"]}
          style={{ transform: `translateY(${surface + level}px)` } as CSSProperties}
        >
          <path
            className={styles["slosh"]}
            d="M-200 0Q-150-9-100 0T0 0T100 0T200 0T300 0T400 0V260H-200Z"
          />
        </g>
      </g>
      <path className={styles["rim"]} d={OUTLINE} />
      <path className={styles["shine"]} d="M34 84V150M34 166V178" />
      <rect className={styles["lid"]} x="38" y="8" width="124" height="18" rx="9" />
    </svg>
  )
}
