"use client"

import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"

import { STEP, type Task } from "../../tide/data"
import type { Planner } from "../../tide/planner"
import { countdown, length, span } from "../../tide/time"

import css from "./pebbles.module.css"

const FLOOR = 228
const FULL = 150

/** Where the pebbles come to rest in the jar: rows from the floor up, each a little shifted. */
const restingPlaces = (count: number) => {
  const big = count <= 6
  const across = big ? 3 : 4
  const width = big ? 46 : 35
  const height = big ? 32 : 25
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across)
    const column = index % across
    const shift = row % 2 === 0 ? -4 : 5
    return {
      x: 100 + (column - (across - 1) / 2) * (width + 1) + shift,
      y: FLOOR - height / 2 - 4 - row * (height - 2) - (column % 2) * 3,
      rx: width / 2,
      ry: height / 2,
      tilt: ((index * 37) % 24) - 12,
    }
  })
}

/** The glass jar: a pebble for each quarter of an hour begun, and water up to the share focused. */
function Glass({ task, running }: { readonly task: Task; readonly running: boolean }) {
  const quarters = task.minutes / STEP
  const share = Math.min(1, task.focused / (task.minutes * 60))
  const dropped =
    task.focused === 0 && !running
      ? 0
      : Math.min(quarters, Math.floor(task.focused / 60 / STEP) + 1)
  return (
    <svg
      viewBox="0 0 200 244"
      className={css["glass"]}
      data-category={task.category}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="jar-inside">
          <path d="M44 34H156C156 48 176 52 176 72V206C176 220 166 230 152 230H48C34 230 24 220 24 206V72C24 52 44 48 44 34Z" />
        </clipPath>
      </defs>
      <path
        className={css["glassBack"]}
        d="M44 34H156C156 48 176 52 176 72V206C176 220 166 230 152 230H48C34 230 24 220 24 206V72C24 52 44 48 44 34Z"
      />
      <g clipPath="url(#jar-inside)">
        {restingPlaces(quarters)
          .slice(0, dropped)
          .map((place, index) => (
            <g key={index} className={css["dropped"]} style={{ animationDelay: `${index * 70}ms` }}>
              <ellipse
                cx={place.x}
                cy={place.y}
                rx={place.rx}
                ry={place.ry}
                transform={`rotate(${place.tilt} ${place.x} ${place.y})`}
              />
            </g>
          ))}
        <g
          className={css["water"]}
          style={{ transform: `translateY(${FLOOR + 8 - share * FULL - (share > 0 ? 12 : 0)}px)` }}
        >
          <path
            className={css["slosh"]}
            data-running={running || undefined}
            d="M-100 4Q-75 -4 -50 4T0 4T50 4T100 4T150 4T200 4T250 4T300 4V240H-100Z"
          />
        </g>
      </g>
      <path
        className={css["glassFront"]}
        d="M44 34H156C156 48 176 52 176 72V206C176 220 166 230 152 230H48C34 230 24 220 24 206V72C24 52 44 48 44 34Z"
      />
      <path className={css["shine"]} d="M40 84V168" />
      <rect className={css["lid"]} x={36} y={14} width={128} height={22} rx={9} />
    </svg>
  )
}

/** The focus timer. */
export function Jar({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, status } = planner
  const running = status === "running"
  if (task === undefined)
    return <p className={css["empty"]}>The jar is empty. Pick a pebble, then start to fill it.</p>
  const left = task.minutes * 60 - task.focused
  return (
    <>
      <Glass key={task.id} task={task} running={running} />
      <p className={css["timer"]} role="timer" aria-label="Time left">
        {countdown(left)}
      </p>
      <p className={css["jarTask"]}>{task.title}</p>
      <p className={css["quiet"]}>
        {length(Math.floor(task.focused / 60))} of {length(task.minutes)} in the jar
        {task.start === null ? "" : `, planned ${span(task.start, task.minutes)}`}
      </p>
      <div className={css["jarControls"]}>
        <button
          type="button"
          className={css["primary"]}
          data-focus-start=""
          onClick={() => (running ? planner.pause() : planner.start(task.id))}
        >
          {running ? (
            <IconPlayerPauseFilled size={20} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={20} aria-hidden="true" />
          )}
          {running ? "Pause" : status === "paused" ? "Go on" : "Start"}
        </button>
        {status === "idle" ? (
          <button type="button" className={css["plain"]} onClick={() => planner.toggle(task.id)}>
            <IconCheck size={20} stroke={2.5} aria-hidden="true" />
            {task.done ? "Not done" : "Done"}
          </button>
        ) : (
          <button type="button" className={css["plain"]} onClick={planner.stop}>
            <IconPlayerStopFilled size={20} aria-hidden="true" />
            Stop
          </button>
        )}
      </div>
    </>
  )
}
