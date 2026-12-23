"use client"

import { Button } from "@base-ui/react/button"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import {
  lengthText,
  progressOf,
  remainingSeconds,
  SLOT,
  spanText,
  type Task,
  timerText,
} from "../../tide/model"
import type { Tide } from "../../tide/use-tide"

import styles from "./pebbles.module.css"

const FLOOR = 246
const BRIM = 66

/** Packs a task's quarter-hours on the floor of the jar, in rows that lie in each other's gaps. */
const heapOf = (task: Task) => {
  const count = task.minutes / SLOT
  const wide = count > 8 ? 4 : 3
  const radius = wide === 4 ? 18 : 23
  return Array.from({ length: count }, (_, index) => {
    const pair = Math.floor(index / (2 * wide - 1))
    const inPair = index % (2 * wide - 1)
    const upper = inPair >= wide
    const inRow = upper ? wide - 1 : wide
    const next = upper ? inPair - wide : inPair
    // A row of three or more starts with a stone in the middle, so none is left up in the air.
    const place = inRow > 2 && next < 2 ? 1 - next : next
    return {
      x: 110 + (place - (inRow - 1) / 2) * (radius * 2 + 3),
      y: FLOOR - radius - 3 - (pair * 2 + (upper ? 1 : 0)) * radius * 1.76,
      radius,
      turn: (index * 47) % 30,
    }
  })
}

const Glass = ({ tide, task }: { readonly tide: Tide; readonly task: Task }) => {
  const settled = task.focused > 0 || tide.timer?.taskId === task.id
  // An untouched jar is dry: its water lies just under the floor.
  const surface = FLOOR + 10 - progressOf(task) * (FLOOR + 10 - BRIM)
  return (
    <svg
      viewBox="0 0 220 262"
      className={styles.glass}
      data-running={tide.running || undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="jar-inside">
          <path d="M40 48C24 56 20 70 20 88V218Q20 246 48 246H172Q200 246 200 218V88C200 70 196 56 180 48Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#jar-inside)">
        <rect className={styles.air} width="220" height="262" />
        <g key={task.id} data-category={task.category}>
          {heapOf(task).map((stone, index) => (
            <g
              key={index}
              transform={`translate(${stone.x} ${stone.y}) rotate(${stone.turn - 15})`}
            >
              <ellipse
                className={styles.stone}
                data-settled={settled || undefined}
                style={{ "--order": index } as CSSProperties}
                rx={stone.radius}
                ry={stone.radius * 0.88}
              />
            </g>
          ))}
        </g>
        <g className={styles.pool} style={{ transform: `translateY(${surface}px)` }}>
          <path
            className={styles.waveDeep}
            d="M-220 0C-192-7-165-7-137 0S-82 7-55 0-27-7 0 0 27 7 55 0 82-7 110 0 137 7 165 0 192-7 220 0 247 7 275 0 302-7 330 0V262H-220Z"
          />
          <path
            className={styles.waveClear}
            d="M-220 3C-192 9-165 9-137 3S-82-3-55 3-27 9 0 3 27-3 55 3 82 9 110 3 137-3 165 3 192 9 220 3 247-3 275 3 302 9 330 3V262H-220Z"
          />
        </g>
      </g>
      <path
        className={styles.outline}
        d="M40 48C24 56 20 70 20 88V218Q20 246 48 246H172Q200 246 200 218V88C200 70 196 56 180 48"
      />
      <rect className={styles.lid} x="34" y="18" width="152" height="28" rx="12" />
      <path className={styles.shine} d="M36 96V170" />
    </svg>
  )
}

/** The focus timer: a glass jar in which the task's pebbles lie and the water rises. */
export const Jar = ({ tide }: { readonly tide: Tide }) => {
  const { focusTask: task, timer } = tide
  if (task === undefined)
    return <p className={styles.note}>The jar is empty. Drop a pebble in the stream to fill it.</p>
  const status = timer?.taskId === task.id ? timer.status : null
  return (
    <div className={styles.jar}>
      <Glass tide={tide} task={task} />
      <div className={styles.jarText}>
        <p className={styles.numerals} role="timer" aria-label={`Time left for ${task.title}`}>
          {timerText(remainingSeconds(task))}
        </p>
        <p className={styles.jarTask}>{task.title}</p>
        <p className={styles.jarNote}>
          {lengthText(Math.floor(task.focused / 60))} of {lengthText(task.minutes)} in the jar
          <br />
          {task.start === null ? "Not in the stream yet" : spanText(task.start, task.minutes)}
        </p>
        <div className={styles.jarControls}>
          {status === "running" ? (
            <Button className={styles.primary} onClick={tide.pause}>
              <IconPlayerPauseFilled size={20} aria-hidden="true" />
              Pause
            </Button>
          ) : status === "finished" ? (
            <Button className={styles.primary} onClick={tide.extend}>
              <IconPlus size={20} aria-hidden="true" />
              Add 15 min
            </Button>
          ) : (
            <Button
              className={styles.primary}
              onClick={() => tide.start(task.id)}
              disabled={task.done}
              focusableWhenDisabled
            >
              <IconPlayerPlayFilled size={20} aria-hidden="true" />
              {status === "paused" ? "Resume" : task.done ? "Done" : "Start focus"}
            </Button>
          )}
          {status === "finished" ? (
            <Button className={styles.button} onClick={() => tide.toggleDone(task.id)}>
              <IconCheck size={20} aria-hidden="true" />
              Done
            </Button>
          ) : (
            <Button className={styles.button} onClick={tide.stop} disabled={status === null}>
              <IconPlayerStopFilled size={20} aria-hidden="true" />
              Stop
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
