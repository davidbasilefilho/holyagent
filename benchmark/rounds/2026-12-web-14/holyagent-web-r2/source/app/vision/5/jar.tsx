"use client"

import { Button } from "@base-ui/react/button"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { type CSSProperties, useId } from "react"

import { STEP, type Task } from "../../tide/data"
import { reading, share } from "../../tide/state"
import { clock, length, timer } from "../../tide/time"
import { focusOn, keepFocus, type Tide } from "../../tide/use-tide"

import styles from "./pebbles.module.css"

/** The glass, inside: from the neck down to the rounded floor. */
const INSIDE =
  "M52 46H148C176 52 188 72 188 98V336C188 364 170 380 142 380H58C30 380 12 364 12 336V98C12 72 24 52 52 46Z"

const FLOOR = 374
const FULL = 74

/** The pebbles of a task in the jar, one for each quarter of an hour, heaped from the floor up. */
const heap = (minutes: number) => {
  const count = Math.ceil(minutes / STEP)
  const across = count > 8 ? 5 : 4
  const width = count > 8 ? 35 : 43
  const height = count > 8 ? 27 : 34
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across)
    const inRow = Math.min(across, count - row * across)
    const column = index % across
    return {
      x: 100 + (column - (inRow - 1) / 2) * (width - 1) + (row % 2 === 0 ? 0 : 5),
      y: FLOOR - height / 2 - row * (height - 5) + ((column * 7 + row * 3) % 5) - 2,
      rx: width / 2 - ((index * 5) % 4) / 2,
      ry: height / 2 - ((index * 3) % 3) / 2,
      tilt: ((index * 37) % 21) - 10,
    }
  })
}

/** The minutes marked on the glass, close together for a short task. */
const marks = (minutes: number) => {
  const step = minutes <= STEP ? 5 : minutes <= 60 ? STEP : STEP * 2
  return Array.from({ length: Math.floor(minutes / step) }, (_, index) => (index + 1) * step)
}

/** The jar that is the focus timer. */
export function Jar({ tide, task }: { readonly tide: Tide; readonly task: Task | undefined }) {
  const clip = useId()
  const { state } = tide
  const active = task !== undefined && task.id === state.activeId
  const running = active && state.running
  const part = task === undefined ? 0 : share(task)
  const level = FLOOR - (FLOOR - FULL) * part
  const left = task === undefined ? { left: 0, over: false } : reading(task)
  const wet = task !== undefined && task.focused > 0
  return (
    <section className={styles.jar} aria-labelledby="jar-title" data-running={running || undefined}>
      <h2 id="jar-title">{task === undefined ? "The jar is empty" : task.title}</h2>
      <svg viewBox="0 10 236 374" className={styles.glass} aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clip}>
            <path d={INSIDE} />
          </clipPath>
        </defs>
        <path className={styles.air} d={INSIDE} />
        <g clipPath={`url(#${clip})`}>
          {task === undefined || !(active || wet) ? null : (
            <g key={`${task.id}-${active}`} data-category={task.category}>
              {heap(task.minutes).map((stone, index) => (
                <ellipse
                  key={`${stone.x}-${stone.y}`}
                  className={styles.sunk}
                  cx={stone.x}
                  cy={stone.y}
                  rx={stone.rx}
                  ry={stone.ry}
                  style={
                    {
                      "--tilt": `${stone.tilt}deg`,
                      animationDelay: `${index * 45}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </g>
          )}
          {wet ? (
            <g className={styles.level} style={{ transform: `translateY(${level}px)` }}>
              <g className={styles.slosh}>
                <path
                  className={styles.back}
                  d="M-60 0Q-30 -9 0 0T60 0T120 0T180 0T240 0T300 0V400H-60Z"
                />
                <path
                  className={styles.front}
                  d="M-60 2Q-30 10 0 2T60 2T120 2T180 2T240 2T300 2V400H-60Z"
                />
              </g>
            </g>
          ) : null}
        </g>
        <path className={styles.shine} d="M30 104V226" />
        <path className={styles.outline} d={INSIDE} />
        <rect className={styles.lid} x={44} y={14} width={112} height={26} rx={11} />
        <g className={styles.marks}>
          {marks(task?.minutes ?? 0).map((mark) => (
            <g
              key={mark}
              transform={`translate(196 ${FLOOR - ((FLOOR - FULL) * mark) / (task?.minutes ?? 1)})`}
            >
              <path d="M0 0H8" />
              <text x={12} y={5}>
                {mark}
              </text>
            </g>
          ))}
        </g>
      </svg>
      {task === undefined ? (
        <p className={styles.quiet}>Every task is done. Add a pebble when something comes up.</p>
      ) : (
        <>
          <div className={styles.count}>
            <p className={styles.time} data-long={Math.abs(left.left) >= 3600 || undefined}>
              {timer(left.left)}
            </p>
            <p>
              {left.over
                ? "past the plan, the jar is full"
                : running
                  ? `left, full about ${clock(state.now / 60 + left.left / 60)}`
                  : `left of ${length(task.minutes)}`}
            </p>
          </div>
          <div className={styles.run}>
            <Button
              className={styles.primary}
              data-run=""
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? (
                <IconPlayerPauseFilled size={20} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={20} aria-hidden="true" />
              )}
              {running ? "Pause" : active ? "Resume" : "Start focus"}
            </Button>
            <Button
              className={styles.secondary}
              disabled={!active}
              focusableWhenDisabled
              onClick={() => {
                tide.stop()
                keepFocus("[data-run]")
              }}
            >
              <IconPlayerStopFilled size={18} aria-hidden="true" />
              Stop
            </Button>
            <Button
              className={styles.secondary}
              onClick={() => {
                tide.setDone(task, true)
                focusOn("[data-run]", "[data-fallback]")
              }}
            >
              <IconCheck size={18} stroke={2.5} aria-hidden="true" />
              Done
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
