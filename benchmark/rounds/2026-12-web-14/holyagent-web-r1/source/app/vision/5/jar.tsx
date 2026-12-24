"use client"

import { IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"

import { Countdown, FastClock } from "../../tide/controls"
import { duration, SLOT, type Task } from "../../tide/model"
import { type FocusStatus, useFocus, useTaskActions } from "../../tide/tide"

import s from "./vision.module.css"

const BODY =
  "M54 38C54 54 20 58 20 94V278Q20 318 62 318H158Q200 318 200 278V94C200 58 166 54 166 38Z"
const FLOOR = 314
const FULL = 96
const MIDDLE = 110
const ROOM = 160
const WAVE = 88

/** A row of waves, one longer than the jar on each side, with deep water under it. */
const wave = (height: number) => {
  const crest = `q${WAVE / 4} ${-height} ${WAVE / 2} 0t${WAVE / 2} 0`
  return `M${-WAVE} 0${crest.repeat(5)}V260H${-WAVE}Z`
}

const BACK = wave(9)
const FRONT = wave(7)

/** Where the quarter hours of a task come to rest: in rows from the floor up, a little uneven. */
const settle = (count: number) => {
  const radius = count <= 4 ? 31 : count <= 9 ? 26 : 20
  const wide = Math.floor(ROOM / (2 * radius))
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / wide)
    const inRow = Math.min(wide, count - row * wide)
    const uneven = ((index * 7) % 5) - 2
    return {
      radius,
      x:
        MIDDLE +
        ((index % wide) - (inRow - 1) / 2) * 2 * radius +
        (row % 2 === 0 ? -6 : 6) +
        uneven,
      y: FLOOR - radius * 0.86 - row * radius * 1.66 - Math.abs(uneven),
      turn: uneven * 9,
    }
  })
}

/** The glass jar: a pebble settles in it for every quarter hour, and the water rises with them. */
function Glass({
  task,
  focused,
  ratio,
  status,
}: {
  readonly task: Task | undefined
  readonly focused: number
  readonly ratio: number
  readonly status: FocusStatus
}) {
  const quarters = task === undefined ? [] : settle(Math.ceil(task.minutes / SLOT))
  const settled = Math.ceil(focused / (SLOT * 60))
  return (
    <svg className={s.glass} viewBox="14 4 192 320" aria-hidden="true" data-status={status}>
      <defs>
        <clipPath id="jar-inside">
          <path d={BODY} />
        </clipPath>
      </defs>
      <path className={s.glassBack} d={BODY} />
      <g clipPath="url(#jar-inside)">
        <g
          className={s.level}
          style={{ transform: `translateY(${FLOOR + 6 - ratio * (FLOOR + 6 - FULL)}px)` }}
        >
          <path className={s.waveBack} d={BACK} />
        </g>
        {quarters.map((quarter, index) => {
          const rests = index < settled
          return (
            <g
              // The quarters of a task never change order.
              // oxlint-disable-next-line react/no-array-index-key
              key={`${task?.id}-${index}-${rests}`}
              transform={`translate(${quarter.x} ${quarter.y}) rotate(${quarter.turn})`}
            >
              <ellipse
                className={rests ? s.quarter : s.quarterLeft}
                data-category={task?.category}
                style={{ "--delay": `${index * 45}ms` }}
                rx={quarter.radius - 1.5}
                ry={quarter.radius * 0.84 - 1.5}
              />
            </g>
          )
        })}
        <g
          className={s.level}
          style={{ transform: `translateY(${FLOOR + 6 - ratio * (FLOOR + 6 - FULL)}px)` }}
        >
          <path className={s.waveFront} d={FRONT} />
        </g>
      </g>
      <path className={s.shine} d="M38 102V250M38 268V276" />
      <path className={s.glassLine} d={BODY} />
      <rect className={s.rim} x="44" y="10" width="132" height="28" rx="12" />
    </svg>
  )
}

const NAMES: Record<FocusStatus, string> = {
  idle: "Start",
  running: "Pause",
  paused: "Resume",
}

/** The jar with its timer beside the stream. */
export function JarPanel({ side, aside }: { readonly side: string; readonly aside: string }) {
  const actions = useTaskActions()
  const { task, status, focused, left, ratio } = useFocus()
  return (
    <section
      className={s.panel}
      data-panel="jar"
      data-side={side}
      data-aside={aside}
      aria-labelledby="jar-title"
    >
      <div className={s.panelHead}>
        <h2 id="jar-title">Jar</h2>
        <p className={s.small}>
          {status === "running" ? "Running" : status === "paused" ? "Paused" : "Not running"}
        </p>
      </div>
      <div className={s.jarBody}>
        <Glass task={task} focused={focused} ratio={ratio} status={status} />
        <div className={s.jarCard}>
          <Countdown seconds={left} className={s.timer} />
          {task === undefined ? (
            <p>Choose a pebble to focus on.</p>
          ) : (
            <>
              <h3>{task.title}</h3>
              <p className={s.small}>
                {duration(focused / 60)} of {duration(task.minutes)} done
              </p>
              <div className={s.jarButtons}>
                <button
                  type="button"
                  className={s.plum}
                  data-start=""
                  onClick={() => actions.toggleFocus(task.id)}
                >
                  {status === "running" ? (
                    <IconPlayerPause size={20} aria-hidden="true" />
                  ) : (
                    <IconPlayerPlay size={20} aria-hidden="true" />
                  )}
                  {NAMES[status]}
                </button>
                <button
                  type="button"
                  className={s.pale}
                  disabled={status === "idle"}
                  onClick={actions.stop}
                >
                  <IconPlayerStop size={20} aria-hidden="true" />
                  Stop
                </button>
              </div>
            </>
          )}
        </div>
        <FastClock />
      </div>
    </section>
  )
}

/** The timer in small, for the pages that do not show the jar. */
export function SmallTimer() {
  const actions = useTaskActions()
  const { task, status, left, ratio } = useFocus()
  if (task === undefined) return null
  return (
    <div className={s.smallTimer} data-status={status}>
      <span className={s.smallWater} style={{ transform: `scaleX(${ratio})` }} />
      <Countdown seconds={left} className={s.smallTime} />
      <button
        type="button"
        aria-label={`${NAMES[status]} ${task.title}`}
        onClick={() => actions.toggleFocus(task.id)}
      >
        {status === "running" ? (
          <IconPlayerPause size={20} aria-hidden="true" />
        ) : (
          <IconPlayerPlay size={20} aria-hidden="true" />
        )}
      </button>
    </div>
  )
}
