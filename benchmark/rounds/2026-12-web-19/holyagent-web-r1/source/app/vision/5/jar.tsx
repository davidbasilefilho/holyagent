"use client"

import type { CSSProperties } from "react"

import type { Task } from "../../tide/model"
import { JAR, minutesEach, settle } from "./shapes"

import styles from "./jar.module.css"

const INSIDE =
  "M62 46H178V58C178 70 212 74 212 104V236C212 254 202 264 184 264H56C38 264 28 254 28 236V104C28 74 62 70 62 58Z"

/** The surface of the water: three waves, of which the jar shows two while they slosh past. */
const SURFACE =
  "M-120 0C-90 -7 -60 -7 -30 0S30 7 60 0S120 -7 150 0S210 7 240 0S300 -7 330 0V240H-120Z"

/**
 * The jar of a task. A pebble settles in it for every five minutes of focus, dashed outlines wait
 * for the rest, and the water rises with the time.
 */
export function Jar({
  task,
  focused,
  running,
}: {
  readonly task: Task
  readonly focused: number
  readonly running: boolean
}) {
  const places = settle(task.minutes)
  const settled = Math.floor(focused / 60 / minutesEach(task.minutes))
  const share = Math.min(1, focused / (task.minutes * 60))
  const level = JAR.floor + 4 - share * (JAR.floor - JAR.top - 14)
  return (
    <svg className={styles.jar} viewBox="0 0 240 280" aria-hidden="true">
      <clipPath id="inside-the-jar">
        <path d={INSIDE} />
      </clipPath>
      <path d={INSIDE} className={styles.glass} />
      <g clipPath="url(#inside-the-jar)">
        {places.map((place, index) =>
          index < settled ? null : (
            <ellipse
              key={index}
              className={styles.waiting}
              cx={place.x}
              cy={place.y}
              rx={place.rx - 2}
              ry={place.ry - 2}
              transform={`rotate(${place.turn} ${place.x} ${place.y})`}
            />
          ),
        )}
        {places.slice(0, settled).map((place, index) => (
          <g
            key={index}
            className={styles.pebble}
            data-category={task.category}
            style={{ "--index": index } as CSSProperties}
          >
            <ellipse
              cx={place.x}
              cy={place.y}
              rx={place.rx - 1.5}
              ry={place.ry - 1.5}
              transform={`rotate(${place.turn} ${place.x} ${place.y})`}
            />
          </g>
        ))}
        <g className={styles.level} style={{ transform: `translateY(${level}px)` }}>
          <path d={SURFACE} className={styles.water} data-running={running || undefined} />
        </g>
      </g>
      <path d={INSIDE} className={styles.outline} />
      <rect className={styles.lid} x={54} y={22} width={132} height={26} rx={10} />
      <path d="M46 112V170" className={styles.shine} />
    </svg>
  )
}
