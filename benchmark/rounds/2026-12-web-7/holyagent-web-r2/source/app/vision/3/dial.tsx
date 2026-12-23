"use client"

import {
  IconCheck,
  IconMoon,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
} from "@tabler/icons-react"
import type { CSSProperties, RefObject } from "react"

import { CATEGORY_NAMES, DAY_END, DAY_START, HOURS, scheduledOf } from "../../tide/data"
import { CATEGORY_ICONS } from "../../tide/parts"
import type { Tide } from "../../tide/store"
import { clock, length, progress, readout, span } from "../../tide/time"
import type { Mover } from "../../tide/use-move"

import s from "./nocturne.module.css"

/** The ring, in a 1000-unit square: where its middle runs and how thick it is. */
const RADIUS = 392
const THICK = 88
const CORNER = 9
/** Degrees an hour takes; the 20 left over are the night, at the foot of the ring. */
const DEGREES = 20
const FIRST = 190

/** The angle of a minute of the day, clockwise from the top of the unturned ring. */
export const angleOf = (minute: number) => ((minute - DAY_START) / 60) * DEGREES + FIRST

/** The minute under a point given from the dial's centre in units, or null off the ring. */
export const minuteAt = (x: number, y: number, turn: number) => {
  const distance = Math.hypot(x, y)
  if (distance < 190 || distance > 540) return null
  const angle = (Math.atan2(x, -y) * 180) / Math.PI
  const along = (((angle - turn - FIRST) % 360) + 360) % 360
  const whole = ((DAY_END - DAY_START) / 60) * DEGREES
  if (along > whole) return along > whole + 10 ? DAY_START : DAY_END
  return DAY_START + (along / DEGREES) * 60
}

const at = (radius: number, angle: number) => {
  const turn = (angle * Math.PI) / 180
  return [500 + radius * Math.sin(turn), 500 - radius * Math.cos(turn)] as const
}
const point = (radius: number, angle: number) =>
  at(radius, angle)
    .map((value) => value.toFixed(2))
    .join(" ")

/** A piece of the ring between two angles; its stroke of twice CORNER rounds the corners. */
const piece = (from: number, to: number) => {
  const inset = ((CORNER + 1.5) / RADIUS) * (180 / Math.PI)
  const start = from + inset
  const end = Math.max(start + 0.05, to - inset)
  const inner = RADIUS - THICK / 2 + CORNER
  const outer = RADIUS + THICK / 2 - CORNER
  const large = end - start > 180 ? 1 : 0
  return `M ${point(outer, start)} A ${outer} ${outer} 0 ${large} 1 ${point(outer, end)} L ${point(inner, end)} A ${inner} ${inner} 0 ${large} 0 ${point(inner, start)} Z`
}

const placed = (radius: number, angle: number): CSSProperties => {
  const [x, y] = at(radius, angle)
  return { left: `${(x / 10).toFixed(3)}%`, top: `${(y / 10).toFixed(3)}%` }
}

const Readout = ({ tide, mover }: { readonly tide: Tide; readonly mover: Mover }) => {
  const { move } = mover
  if (move !== null) {
    const { start, clash, task } = move
    return (
      <div className={s.readout} data-clash={clash === null ? undefined : ""}>
        <p className={s.readoutLabel}>{clash === null ? "Would start at" : "Already taken"}</p>
        <p className={s.readoutValue}>{start === null ? "--:--" : clock(start)}</p>
        <p className={s.readoutTitle}>
          {clash !== null
            ? `“${clash.title}” is there ${span(clash.start ?? 0, clash.minutes)}`
            : start === null
              ? "Hold it over the ring"
              : `and end at ${clock(start + task.minutes)}`}
        </p>
      </div>
    )
  }
  const { focus: task, timer } = tide
  if (task === null)
    return (
      <div className={s.readout}>
        <p className={s.readoutLabel}>It is now</p>
        <p className={s.readoutValue}>{clock(tide.minute)}</p>
        <p className={s.readoutTitle}>Choose a task to focus on it</p>
      </div>
    )
  const { value, over } = readout(task)
  return (
    <div className={s.readout}>
      <p className={s.readoutLabel}>
        {over
          ? "Over the plan"
          : timer === null
            ? "Left"
            : timer.running
              ? "Left, running"
              : "Left, paused"}
      </p>
      <p className={s.readoutValue} role="timer" data-long={value.length > 5 ? "" : undefined}>
        {value}
      </p>
      <p className={s.readoutTitle}>{task.title}</p>
      <div className={s.readoutControls}>
        {timer?.running ? (
          <button type="button" className={s.main} onClick={tide.pause}>
            <IconPlayerPause aria-hidden="true" size={18} /> Pause
          </button>
        ) : (
          <button type="button" className={s.main} onClick={() => tide.start(task.id)}>
            <IconPlayerPlay aria-hidden="true" size={18} />
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        {timer !== null && (
          <button type="button" className={s.ghostly} onClick={tide.stop}>
            <IconPlayerStop aria-hidden="true" size={18} /> Stop
          </button>
        )}
      </div>
    </div>
  )
}

/** The ring of the waking hours: arcs for tasks, a hand for the focus, a readout in the middle. */
export const Dial = ({
  tide,
  mover,
  turn,
  dialRef,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly turn: number
  readonly dialRef: RefObject<HTMLDivElement | null>
}) => {
  const tasks = scheduledOf(tide.tasks)
  const { move } = mover
  const now = Math.min(DAY_END, Math.max(DAY_START, tide.seconds / 60))
  const ends = [angleOf(DAY_START), angleOf(DAY_END)] as const
  return (
    <div
      ref={dialRef}
      className={s.dial}
      style={{ "--turn": `${turn}deg`, "--tick": tide.fast ? "100ms" : "1s" } as CSSProperties}
    >
      <div className={s.turning}>
        <svg viewBox="0 0 1000 1000" className={s.face} aria-hidden="true">
          <defs>
            <mask id="reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
              <circle
                className={s.reveal}
                cx="500"
                cy="500"
                r={RADIUS}
                pathLength="1"
                transform={`rotate(${FIRST - 90} 500 500)`}
              />
            </mask>
          </defs>
          <path className={s.ring} d={piece(...ends)} />
          {HOURS.map((hour) => {
            const angle = angleOf(hour * 60)
            const [x1, y1] = at(RADIUS + THICK / 2 + 8, angle)
            const [x2, y2] = at(RADIUS + THICK / 2 + 20, angle)
            return <line key={hour} className={s.hourTick} x1={x1} y1={y1} x2={x2} y2={y2} />
          })}
          <g mask="url(#reveal)">
            {tasks.map((task) => {
              const from = angleOf(task.start)
              const to = angleOf(task.start + task.minutes)
              const share = progress(task)
              return (
                <g
                  key={task.id}
                  className={s.arc}
                  data-category={task.category}
                  data-selected={tide.selected?.id === task.id ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  {...mover.taskProps(task)}
                  onClick={() => tide.select(task.id)}
                >
                  <path className={s.arcPlan} d={piece(from, to)} />
                  {share > 0.02 && (
                    <path className={s.arcFocus} d={piece(from, from + (to - from) * share)} />
                  )}
                </g>
              )
            })}
          </g>
          {move !== null && move.start !== null && (
            <path
              className={s.landing}
              data-preview=""
              data-clash={move.clash === null ? undefined : ""}
              d={piece(angleOf(move.start), angleOf(move.start + move.task.minutes))}
            />
          )}
        </svg>

        <div
          className={s.now}
          data-running={tide.timer?.running ? "" : undefined}
          style={{ transform: `rotate(${angleOf(now)}deg)` }}
          aria-hidden="true"
        >
          <span className={s.hand} />
          <span className={s.tick} />
        </div>
        {tide.timer?.running && !tide.fast && (
          <div
            className={s.second}
            style={{ transform: `rotate(${Math.floor(tide.seconds) * 6}deg)` }}
            aria-hidden="true"
          />
        )}

        <div aria-hidden="true">
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={s.hour}
              data-minor={hour % 3 === 0 ? undefined : ""}
              style={placed(RADIUS + THICK / 2 + 42, angleOf(hour * 60))}
            >
              {hour}
            </span>
          ))}
          <span className={s.hour} style={placed(RADIUS, 180)}>
            <IconMoon size={20} />
          </span>
        </div>

        <ol aria-label="Tasks on the ring">
          {tasks.map((task, index) => {
            const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
            return (
              <li
                key={task.id}
                className={s.bead}
                data-category={task.category}
                data-selected={tide.selected?.id === task.id ? "" : undefined}
                style={{
                  ...placed(RADIUS, angleOf(task.start + task.minutes / 2)),
                  animationDelay: `${150 + index * 60}ms`,
                }}
                {...mover.taskProps(task)}
              >
                <button
                  type="button"
                  aria-pressed={tide.selected?.id === task.id}
                  aria-label={`${task.title}, ${CATEGORY_NAMES[task.category]}, ${span(task.start, task.minutes)}, ${length(task.minutes)}${task.done ? ", done" : ""}`}
                  onClick={() => tide.select(task.id)}
                >
                  <Icon aria-hidden="true" size={18} stroke={2} />
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <Readout tide={tide} mover={mover} />
    </div>
  )
}
