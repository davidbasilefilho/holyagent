"use client"

import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotate,
} from "@tabler/icons-react"
import { type RefObject, useId } from "react"

import { Digits, FastSwitch } from "@/lib/tide/parts"
import { countdown, progress, QUARTER, remaining, type Task } from "@/lib/tide/plan"
import { focusSubject } from "@/lib/tide/planner"
import { focusSoon, type Planner } from "@/lib/tide/use-planner"

import { heap } from "./stream"

import styles from "./jar.module.css"

const FLOOR = 236
const BRIM = 74
const INSIDE = 164
const GLASS =
  "M46 44H154C154 58 186 62 186 92V214C186 232 176 240 160 240H40C24 240 14 232 14 214V92C14 62 46 58 46 44Z"
const WAVE = `M-120 0${"q15 -9 30 0t30 0".repeat(7)}V30H-120Z`

interface JarProps {
  readonly planner: Planner
  readonly panel: RefObject<HTMLDivElement | null>
}

/** The glass jar: a focused task drops its pebbles in, and the water rises as the time passes. */
export function Jar({ planner, panel }: JarProps) {
  const { state, dispatch } = planner
  const task = focusSubject(state)
  const { timer } = state
  const running = timer?.running === true
  if (task === undefined)
    return (
      <div ref={panel} className={styles.jar}>
        <h2>Jar</h2>
        <p className={styles.about}>Every pebble has been through the jar.</p>
      </div>
    )
  const spent = remaining(task) === 0
  const done = Math.floor(task.focused / 60)
  return (
    <div className={styles.jar} data-running={running ? "" : undefined}>
      <h2>Jar</h2>
      <Glass key={task.id} task={task} filled={timer !== null} />
      <div ref={panel} className={styles.readout}>
        <p className={styles.digits} role="timer" aria-label="Time left">
          <Digits value={countdown(remaining(task))} />
        </p>
        <p className={styles.about}>
          <strong>{task.title}</strong>
          <span>
            {done} min done, {Math.ceil(remaining(task) / 60)} min left
          </span>
        </p>
      </div>
      <div className={styles.controls}>
        {timer === null ? (
          task.done ? (
            <button
              type="button"
              className={styles.second}
              onClick={() => dispatch({ type: "complete", id: task.id, done: false })}
            >
              <IconRotate aria-hidden="true" size={20} />
              Reopen task
            </button>
          ) : (
            <button
              type="button"
              data-start-focus=""
              className={styles.primary}
              onClick={() => dispatch({ type: spent ? "extend" : "start", id: task.id })}
            >
              {spent ? (
                <IconPlus aria-hidden="true" size={20} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={20} />
              )}
              {spent ? "Add 15 min" : "Start focus"}
            </button>
          )
        ) : (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => dispatch({ type: running ? "pause" : "resume" })}
            >
              {running ? (
                <IconPlayerPauseFilled aria-hidden="true" size={20} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={20} />
              )}
              {running ? "Pause" : "Resume"}
            </button>
            <button
              type="button"
              className={styles.second}
              onClick={() => {
                dispatch({ type: "stop" })
                focusSoon("[data-start-focus]")
              }}
            >
              <IconPlayerStopFilled aria-hidden="true" size={20} />
              Stop
            </button>
          </>
        )}
      </div>
      <FastSwitch planner={planner} className={styles.fast ?? ""} />
    </div>
  )
}

/** The drawing of the jar. A pebble stands for each quarter of an hour that was planned. */
function Glass({ task, filled }: { readonly task: Task; readonly filled: boolean }) {
  const clip = useId()
  const { rx, ry, spots } = heap(task.duration / QUARTER, INSIDE)
  const level = FLOOR - progress(task) * (FLOOR - BRIM)
  return (
    <svg
      viewBox="0 0 200 250"
      aria-hidden="true"
      className={styles.glass}
      data-category={task.category}
      data-filled={filled ? "" : undefined}
    >
      <clipPath id={clip}>
        <path d={GLASS} />
      </clipPath>
      <path d={GLASS} className={styles.inside} />
      <g clipPath={`url(#${clip})`}>
        {spots.map((spot, index) => (
          <g
            key={index}
            className={styles.fall}
            style={{ transitionDelay: filled ? `${index * 90}ms` : "0ms" }}
          >
            <ellipse
              cx={100 + spot.x}
              cy={FLOOR + 2 + spot.y}
              rx={rx - 1}
              ry={ry}
              transform={`rotate(${((index * 7) % 13) - 6} ${100 + spot.x} ${FLOOR + spot.y})`}
            />
          </g>
        ))}
        <g className={styles.water} style={{ transform: `translateY(${level}px)` }}>
          <path d={WAVE} className={styles.back} />
          <g className={styles.body}>
            <path d={WAVE} className={styles.front} />
            <rect y={4} width={200} height={240} />
          </g>
        </g>
      </g>
      <path d="M30 104V176" className={styles.shine} />
      <path d={GLASS} className={styles.outline} />
      <g className={styles.lid}>
        <rect x={38} y={18} width={124} height={28} rx={11} />
        <path d="M62 26V38M81 26V38M100 26V38M119 26V38M138 26V38" />
      </g>
    </svg>
  )
}
