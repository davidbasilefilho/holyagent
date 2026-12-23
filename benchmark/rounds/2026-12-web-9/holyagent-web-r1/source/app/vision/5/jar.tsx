"use client"

import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { SLOT, type Task } from "../../tide/data"
import { focusSoon, type Planner } from "../../tide/planner"
import { duration, timer } from "../../tide/time"

import styles from "./pebbles.module.css"

const FLOOR = 228
const DEPTH = 150

/** Where the quarter-hours of a task come to rest: rows from the floor of the jar up. */
const restingPlaces = (count: number) => {
  const perRow = count <= 6 ? 3 : 4
  const width = 150 / perRow - 5
  const height = width * (count > 8 ? 0.62 : 0.68)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow)
    const inRow = Math.min(perRow, count - row * perRow)
    const lean = row % 2 === 0 ? 0 : 4
    return {
      x: 100 + (((index % perRow) - (inRow - 1) / 2) * 150) / perRow + lean,
      y: FLOOR - height / 2 - 2 - row * (height + 1),
      rx: width / 2,
      ry: height / 2,
      tilt: ((index * 37) % 13) - 6,
    }
  })
}

/** The focus timer: the task's pebbles settle in the jar and the water rises around them. */
export function Jar({
  task,
  planner,
}: {
  readonly task: Task | undefined
  readonly planner: Planner
}) {
  if (task === undefined)
    return (
      <div className={styles.jarBody}>
        <Glass share={0} minutes={0} category="work" settled={0} running={false} />
        <p className={styles.hint}>Pick a pebble to put it in the jar.</p>
      </div>
    )
  const active = planner.active?.id === task.id
  const running = active && planner.running
  const over = planner.remaining(task) <= 0
  const share = task.done ? 1 : planner.share(task)
  const readout = timer(planner.remaining(task))
  const quarters = task.minutes / SLOT
  return (
    <div className={styles.jarBody}>
      <h3>{task.title}</h3>
      <Glass
        key={task.id}
        share={share}
        minutes={task.minutes}
        category={task.category}
        settled={Math.min(quarters, Math.ceil(share * quarters))}
        running={running}
      />
      <p className={styles.readout} role="timer" aria-label={`${readout} left`}>
        <span aria-hidden="true">
          {readout.split("").map((char, index) => (
            <i key={`${index}-${char}`} data-colon={char === ":" ? "" : undefined}>
              {char}
            </i>
          ))}
        </span>
      </p>
      <p className={styles.sum}>
        {duration(Math.floor(planner.focused(task.id) / 60))} of {duration(task.minutes)} focused
      </p>
      <div className={styles.controls}>
        {task.done ? (
          <p className={styles.hint}>This pebble is done.</p>
        ) : over ? (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                planner.toggle(task.id)
                focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
              }}
            >
              <IconCheck size={20} stroke={2.5} aria-hidden="true" />
              Mark done
            </button>
            <button
              type="button"
              className={styles.secondary}
              data-timer-main=""
              onClick={() => {
                planner.extend(task.id)
                focusSoon("[data-timer-main]")
              }}
            >
              Add 15 min
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.primary}
            data-timer-main=""
            onClick={() => (running ? planner.pause() : planner.start(task.id))}
          >
            {running ? (
              <IconPlayerPause size={20} stroke={2.25} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={20} stroke={2.25} aria-hidden="true" />
            )}
            {running ? "Pause" : active ? "Resume" : "Start focus"}
          </button>
        )}
        {active && !over && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              planner.stop()
              focusSoon("[data-timer-main]")
            }}
          >
            <IconPlayerStop size={20} stroke={2.25} aria-hidden="true" />
            Stop
          </button>
        )}
      </div>
    </div>
  )
}

const GLASS =
  "M52 34 V44 C52 54 18 58 18 84 V206 C18 222 28 232 44 232 H156 C172 232 182 222 182 206 V84 C182 58 148 54 148 44 V34 Z"

function Glass({
  share,
  minutes,
  category,
  settled,
  running,
}: {
  readonly share: number
  readonly minutes: number
  readonly category: Task["category"]
  readonly settled: number
  readonly running: boolean
}) {
  return (
    <svg
      className={styles.glass}
      viewBox="0 0 200 240"
      data-category={category}
      data-running={running ? "" : undefined}
      aria-hidden="true"
    >
      <clipPath id="jar-inside">
        <path d={GLASS} />
      </clipPath>
      <path className={styles.air} d={GLASS} />
      <g clipPath="url(#jar-inside)">
        {restingPlaces(minutes / SLOT).map((place, index) => {
          const shape = {
            cx: place.x,
            cy: place.y,
            rx: place.rx,
            ry: place.ry,
            transform: `rotate(${place.tilt} ${place.x} ${place.y})`,
          }
          return index < settled ? (
            <g
              // oxlint-disable-next-line react/no-array-index-key -- a quarter is its place in the jar
              key={`in-${index}`}
              className={styles.sunk}
              style={{ "--order": index } as CSSProperties}
            >
              <ellipse {...shape} />
            </g>
          ) : (
            // oxlint-disable-next-line react/no-array-index-key -- a quarter is its place in the jar
            <ellipse key={`out-${index}`} className={styles.open} {...shape} />
          )
        })}
        <g
          className={styles.level}
          style={{ "--rise": `${share === 0 ? 14 : -share * DEPTH}px` } as CSSProperties}
        >
          <path
            className={styles.surface}
            data-back=""
            d="M-200 232 q25 -9 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 V480 H-200 Z"
          />
          <path
            className={styles.surface}
            d="M-200 234 q25 9 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 V480 H-200 Z"
          />
        </g>
      </g>
      <path className={styles.rim} d={GLASS} />
      <path className={styles.shine} d="M34 96 V170" />
      <rect className={styles.lid} x="42" y="10" width="116" height="26" rx="11" />
    </svg>
  )
}
