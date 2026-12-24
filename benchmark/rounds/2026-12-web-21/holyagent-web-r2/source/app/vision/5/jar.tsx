"use client"

import type { CSSProperties } from "react"

import { FocusButtons } from "../../planner/actions"
import { usePlanner } from "../../planner/planner"
import { secondsLeft } from "../../planner/state"
import { formatClock, formatDuration, QUARTER } from "../../planner/time"
import { kindClass } from "./pebble"

import styles from "./pebbles.module.css"

const GLASS =
  "M62 34 H158 V50 C158 62 196 66 196 98 V246 C196 266 182 278 162 278 H58 C38 278 24 266 24 246 V98 C24 66 62 62 62 50 Z"

/** The depth of water in a full jar. */
const FULL = 196
const PER_ROW = [3, 4] as const

/** Where the pebbles of a task come to rest: rows of three and four, from the bottom up. */
const restingPlaces = (count: number) => {
  const places: Array<{ x: number; y: number; tilt: number }> = []
  let row = 0
  while (places.length < count) {
    const inRow = Math.min(PER_ROW[row % 2] ?? 3, count - places.length)
    for (let index = 0; index < inRow; index += 1)
      places.push({
        x: 110 + (index - (inRow - 1) / 2) * 41,
        y: 259 - row * 27,
        tilt: ((places.length * 37) % 24) - 12,
      })
    row += 1
  }
  return places
}

/**
 * The jar of the focus timer. Each pebble in it is a quarter hour of the task: they drop in when
 * the timer starts, and the water rises around them with the time focused.
 */
export function Jar() {
  const { focusTask: task, timerTask, running } = usePlanner()
  const share = task === undefined ? 0 : Math.min(1, task.focused / 60 / task.duration)
  const places = task === undefined ? [] : restingPlaces(task.duration / QUARTER)
  const clock = task === undefined ? "00:00" : formatClock(secondsLeft(task))
  return (
    <>
      <h2 id="pebbles-jar" className={styles["jarTitle"]}>
        {task?.title ?? "The jar is empty"}
      </h2>
      <p className={styles["quiet"]}>
        {task === undefined
          ? "Choose a pebble to focus on."
          : `${formatDuration(Math.floor(task.focused / 60))} of ${formatDuration(task.duration)} focused`}
      </p>
      <div className={styles["clock"]} role="timer">
        <span className="sr-only">{clock}</span>
        <span aria-hidden="true">
          {clock.split("").map((digit, place) => (
            // The place of a digit is what it is: the same place shows the next digit.
            // oxlint-disable-next-line react/no-array-index-key
            <span key={place} data-colon={digit === ":" || undefined}>
              {digit}
            </span>
          ))}
        </span>
      </div>
      <svg className={styles["jar"]} viewBox="0 0 220 290" aria-hidden="true">
        <defs>
          <clipPath id="jar-inside">
            <path d={GLASS} />
          </clipPath>
        </defs>
        <path className={styles["glass"]} d={GLASS} />
        <g clipPath="url(#jar-inside)">
          <g
            className={styles["level"]}
            data-live={running || undefined}
            style={{ transform: `translateY(${278 - share * FULL}px)` }}
          >
            <path
              className={styles["slosh"]}
              data-back=""
              d="M-60 0 Q-30 -9 0 0 T60 0 T120 0 T180 0 T240 0 T300 0 V300 H-60 Z"
            />
          </g>
          {task !== undefined && (
            <g key={`${task.id}-${timerTask === undefined}`} className={kindClass(task.category)}>
              {places.map(({ x, y, tilt }, index) => (
                <g
                  key={index}
                  className={styles["quarter"]}
                  data-waiting={timerTask === undefined || undefined}
                  style={{ "--index": index } as CSSProperties}
                >
                  <ellipse
                    cx={x}
                    cy={y}
                    rx={19.5}
                    ry={13.5}
                    transform={`rotate(${tilt} ${x} ${y})`}
                  />
                </g>
              ))}
            </g>
          )}
          <g
            className={styles["level"]}
            data-live={running || undefined}
            style={{ transform: `translateY(${280 - share * FULL}px)` }}
          >
            <path
              className={styles["slosh"]}
              d="M-60 0 Q-30 8 0 0 T60 0 T120 0 T180 0 T240 0 T300 0 V300 H-60 Z"
            />
          </g>
        </g>
        <path className={styles["glassEdge"]} d={GLASS} />
        <path className={styles["shine"]} d="M42 104 V214" />
        <rect className={styles["lid"]} x={52} y={12} width={116} height={24} rx={9} />
      </svg>
      <FocusButtons styles={styles} />
    </>
  )
}
