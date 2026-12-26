"use client"

import { type CSSProperties, type ReactNode, useId } from "react"

import { categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { scheduled, share, type TideState } from "../../tide/state"
import { clock, span } from "../../tide/time"
import type { Placer } from "../../tide/use-placing"
import { Pebble, pebbleSize } from "./pebble"

import styles from "./pebbles.module.css"

/** Pixels for each minute, enough for the smallest pebble to lie between its neighbours. */
const SCALE = 1.72
const TOP = 26
const HEIGHT = (DAY_END - DAY_START) * SCALE + TOP * 2

/** How far the stream swings to each side, how wide its water is, and how long a full bend takes. */
const SWING = 40
const WATER = 104
const BEND = 5.6 * 60
const HALF = SWING + WATER / 2 + 6

export const downstream = (minute: number) => TOP + (minute - DAY_START) * SCALE
export const minuteDown = (y: number) => DAY_START + (y - TOP) / SCALE

/** The middle of the water at a minute, in pixels from the middle of the panel. */
const middle = (minute: number) =>
  Math.round(SWING * Math.sin(((minute - DAY_START + 150) / BEND) * 2 * Math.PI) * 10) / 10

/** The line of the water between two minutes. */
const course = (from: number, to: number) => {
  const minutes = Array.from({ length: Math.ceil((to - from) / 6) }, (_, index) => from + index * 6)
  return `M${[...minutes, to].map((minute) => `${HALF + middle(minute)} ${downstream(minute).toFixed(1)}`).join("L")}`
}

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

/** Which bank has the room: the inside of the bend. */
const bank = (minute: number) => (middle(minute) <= 0 ? "right" : "left")

/** Where a pebble and its card lie: the pebble in the water, the card towards the roomy bank. */
const place = (start: number, minutes: number) => {
  const { height, width } = pebbleSize(minutes)
  const at = start + height / 2 / SCALE
  const side = bank(at)
  const edge = side === "right" ? middle(at) - width / 2 : -middle(at) - width / 2
  return {
    side,
    style: {
      top: downstream(start),
      [side === "right" ? "left" : "right"]: `calc(50% + ${edge}px)`,
      [side]: 6,
    },
  }
}

export function Stream({
  state,
  placer,
  track,
  wrap,
}: {
  readonly state: TideState
  readonly placer: Placer
  readonly track: React.RefObject<HTMLDivElement | null>
  /** Gives the pebble's button its card of actions. */
  readonly wrap: (task: Task, className: string | undefined, children: ReactNode) => ReactNode
}) {
  const clip = useId()
  const tasks = scheduled(state.tasks)
  const now = Math.min(state.now / 60, DAY_END)
  const { current, task: placed } = placer
  const river = course(DAY_START - 14, DAY_END + 14)
  const nowSide = bank(now) === "right" ? "left" : "right"
  return (
    <div className={styles.stream} style={{ height: HEIGHT }} ref={track}>
      <svg
        className={styles.water}
        width={HALF * 2}
        height={HEIGHT}
        style={{ marginLeft: -HALF }}
        aria-hidden="true"
        focusable="false"
        onClick={(event) =>
          placer.moveTo(minuteDown(event.clientY - event.currentTarget.getBoundingClientRect().top))
        }
      >
        <defs>
          <clipPath id={clip}>
            <rect width={HALF * 2} height={HEIGHT} rx={20} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <path className={styles.bankLine} d={river} strokeWidth={WATER + 10} />
          <path className={styles.flow} d={river} strokeWidth={WATER} />
          {tasks.map((task) => (
            <g key={task.id} data-category={task.category} className={styles.stretch}>
              <path d={course(task.start + 1, task.start + task.minutes - 1)} strokeWidth={WATER} />
              {task.focused === 0 ? null : (
                <path
                  data-focused=""
                  d={course(
                    task.start + 1,
                    task.start + Math.max(2, task.minutes * share(task) - 1),
                  )}
                  strokeWidth={WATER}
                />
              )}
            </g>
          ))}
          <path className={styles.ripple} d={river} />
        </g>
      </svg>
      <div className={styles.hours} aria-hidden="true">
        {HOURS.map((hour) => {
          const side = bank(hour)
          const edge = Math.abs(middle(hour)) + WATER / 2 + 9
          return (
            <span
              key={hour}
              style={{
                top: downstream(hour),
                [side === "right" ? "right" : "left"]: `calc(50% + ${edge}px)`,
              }}
            >
              {clock(hour)}
            </span>
          )
        })}
      </div>
      <div
        className={styles.now}
        aria-hidden="true"
        style={{
          transform: `translateY(${downstream(now)}px)`,
          [nowSide]: 6,
          [nowSide === "left" ? "right" : "left"]:
            `calc(50% - ${middle(now) * (nowSide === "left" ? 1 : -1) + WATER / 2 - 4}px)`,
        }}
      >
        <span>Now, {clock(state.now / 60)}</span>
      </div>
      <ol className={styles.pebbles} aria-label="Scheduled tasks">
        {tasks.map((task, index) => {
          const { side, style } = place(task.start, task.minutes)
          // The card may grow as far as the next pebble.
          const room = ((tasks[index + 1]?.start ?? DAY_END) - task.start) * SCALE
          const lines = Math.max(1, Math.min(3, Math.floor((room - 27) / 18)))
          const active = task.id === state.activeId
          return (
            <li
              key={task.id}
              style={{ ...style, height: task.minutes * SCALE, "--lines": lines } as CSSProperties}
              className={styles.rest}
              data-side={side}
              data-tight={room < 45 || undefined}
              data-done={task.done || undefined}
              data-active={active || undefined}
              data-lifted={current?.id === task.id || undefined}
              onPointerDown={placer.grab(task)}
            >
              {wrap(
                task,
                styles.stone,
                <>
                  <span key={task.start} className={styles.landing}>
                    <Pebble
                      minutes={task.minutes}
                      category={task.category}
                      seed={task.number}
                      done={task.done}
                    />
                  </span>
                  <span className={styles.card}>
                    <span className="sr-only">{categoryName(task.category)}: </span>
                    <strong>{task.title}</strong>
                    <small>
                      <span className="sr-only">, </span>
                      {span(task.start, task.minutes)}
                      {active ? (state.running ? ", in the jar" : ", paused") : ""}
                      {task.done ? <span className="sr-only">, done</span> : null}
                    </small>
                  </span>
                </>,
              )}
            </li>
          )
        })}
      </ol>
      {current !== null && placed !== undefined && current.start !== null ? (
        <div
          className={`${styles.rest} ${styles.preview}`}
          data-side={place(current.start, placed.minutes).side}
          data-clash={current.clash ?? undefined}
          style={place(current.start, placed.minutes).style}
          aria-hidden="true"
        >
          <span className={styles.hole} style={pebbleSize(placed.minutes)} />
          <span className={styles.card}>
            <strong>{current.clash === null ? clock(current.start) : "Taken"}</strong>
          </span>
        </div>
      ) : null}
    </div>
  )
}
