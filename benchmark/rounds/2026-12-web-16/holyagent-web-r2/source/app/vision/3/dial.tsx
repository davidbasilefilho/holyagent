"use client"

import { type CSSProperties, type ReactNode, type Ref, useState } from "react"

import type { Lift, useDrag } from "../../../lib/drag"
import type { Task } from "../../../lib/example-data"
import { agendaOf, focusedSeconds, type PlannerState, useNow } from "../../../lib/planner"
import { clock, DAY_LENGTH, DAY_START, minuteOf } from "../../../lib/time"

import styles from "./nocturne.module.css"

const CENTER = 300
const RADIUS = 238
/** The part of the ring that stands for the night, in degrees. */
const NIGHT = 16
const HOURS = Array.from({ length: DAY_LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)

/** Where a minute sits on the ring, in degrees from its top while the ring has not turned. */
const angleOf = (minute: number) => NIGHT / 2 + ((minute - DAY_START) / DAY_LENGTH) * (360 - NIGHT)

const spot = (angle: number, radius: number) => {
  const turn = (angle * Math.PI) / 180
  return `${(CENTER + radius * Math.sin(turn)).toFixed(2)} ${(CENTER - radius * Math.cos(turn)).toFixed(2)}`
}

const arc = (start: number, minutes: number, inset = 0.45) => {
  const from = angleOf(start) + inset
  const to = angleOf(start + minutes) - inset
  return `M${spot(from, RADIUS)} A${RADIUS} ${RADIUS} 0 ${to - from > 180 ? 1 : 0} 1 ${spot(to, RADIUS)}`
}

/** The minute of the day under a point of the page, given the ring's box and how far it is turned. */
export const minuteOnDial = (
  box: DOMRect,
  turn: number,
  { x, y }: { readonly x: number; readonly y: number },
) => {
  const dx = x - (box.x + box.width / 2)
  const dy = y - (box.y + box.height / 2)
  const reach = Math.hypot(dx, dy) / (box.width / 2)
  if (reach < 0.3 || reach > 1.12) return null
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
  const along = (((angle - turn - NIGHT / 2) % 360) + 360) % 360
  // The night has no hours, so a point in it means the nearer end of the day.
  const day = 360 - NIGHT
  const held = along <= day ? along : along - day > NIGHT / 2 ? 0 : day
  return DAY_START + (held / day) * DAY_LENGTH
}

/** How far the ring is turned so the selected task sits at its top, always the short way round. */
export const useTurn = (task: Task | undefined) => {
  const target = task?.start == null ? null : -angleOf(task.start + task.minutes / 2)
  const [aim, setAim] = useState({ target, turn: target ?? 0 })
  if (target === null || target === aim.target) return aim.turn
  const way = ((((target - aim.turn) % 360) + 540) % 360) - 180
  const next = { target, turn: aim.turn + way }
  setAim(next)
  return next.turn
}

function Focused({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const now = useNow(running ? 250 : 60_000)
  const part = Math.min(1, focusedSeconds(task, state.timer, now) / (task.minutes * 60))
  if (task.start === null || part === 0) return null
  return (
    <path
      className={styles.focused}
      data-running={running || undefined}
      d={arc(task.start, task.minutes)}
      pathLength={1}
      strokeDasharray={`${part} 2`}
    />
  )
}

/** The hand: it stands at the minute the focus has reached and moves on with it. */
function Hand({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const now = useNow(250)
  if (task.start === null) return null
  const reached = task.start + focusedSeconds(task, state.timer, now) / 60
  return (
    <g
      className={styles.hand}
      data-running={state.timer.since !== null || undefined}
      style={{ transform: `rotate(${angleOf(reached)}deg)` }}
    >
      <line x1={CENTER} x2={CENTER} y1={CENTER - 172} y2={CENTER - 262} />
      <circle cx={CENTER} cy={CENTER - 172} r="6" />
    </g>
  )
}

function NowTick() {
  const now = minuteOf(useNow(1000))
  if (now < DAY_START) return null
  return (
    <line
      className={styles.tick}
      x1={CENTER}
      x2={CENTER}
      y1={CENTER - 208}
      y2={CENTER - 268}
      style={{ transform: `rotate(${angleOf(now)}deg)` }}
    />
  )
}

/** The ring of the day. Its tasks are in the agenda too, which is where a screen reader finds them. */
export function Dial({
  state,
  turn,
  lift,
  grab,
  boxRef,
  onPick,
  onPlace,
  children,
}: {
  readonly state: PlannerState
  readonly turn: number
  readonly lift: Lift | null
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly boxRef: Ref<HTMLDivElement>
  readonly onPick: (id: string) => void
  /** Sets the task being placed down at a point of the page. */
  readonly onPlace: (point: { readonly x: number; readonly y: number }) => void
  readonly children: ReactNode
}) {
  const agenda = agendaOf(state.tasks)
  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const active = state.tasks.find(({ id }) => id === state.timer.id)
  const landing =
    lift?.start != null
      ? { start: lift.start, minutes: lift.task.minutes, blocked: lift.blocked !== null }
      : state.placing !== null && placing !== undefined
        ? { start: state.placing.start, minutes: placing.minutes, blocked: false }
        : null
  const upright = (angle: number): CSSProperties => ({
    transform: `rotate(${-(angle + turn)}deg)`,
  })
  return (
    <div ref={boxRef} className={styles.dial}>
      <svg
        viewBox="0 0 600 600"
        aria-hidden="true"
        data-placing={state.placing !== null || undefined}
        onPointerUp={(event) => {
          if (state.placing !== null) onPlace({ x: event.clientX, y: event.clientY })
        }}
      >
        <g className={styles.wheel} style={{ transform: `rotate(${turn}deg)` }}>
          <path className={styles.track} d={arc(DAY_START, DAY_LENGTH, 0)} />
          {HOURS.map((minute) => (
            <g key={minute} style={{ transform: `rotate(${angleOf(minute)}deg)` }}>
              <line
                className={styles.notch}
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - 208}
                y2={CENTER - 198}
              />
              <g transform={`translate(${CENTER} ${CENTER - 283})`}>
                <text className={styles.hour} style={upright(angleOf(minute))}>
                  {clock(minute).slice(0, 2)}
                </text>
              </g>
            </g>
          ))}
          {agenda.map((task, index) => (
            <g
              key={task.id}
              className={styles.piece}
              data-category={task.category}
              data-selected={task.id === state.selected || undefined}
              data-done={task.done || undefined}
              data-lifted={task.id === lift?.task.id || undefined}
              data-grip=""
              style={{ "--order": index } as CSSProperties}
              onPointerDown={grab(task)}
              onPointerUp={() => {
                if (lift === null && state.placing === null) onPick(task.id)
              }}
            >
              <path
                className={styles.arc}
                d={arc(task.start, task.minutes)}
                pathLength={1}
                strokeDasharray="1 2"
              />
              <Focused state={state} task={task} />
              <g
                style={{
                  transform: `rotate(${angleOf(task.start + task.minutes / 2)}deg)`,
                }}
              >
                <g transform={`translate(${CENTER} ${CENTER - RADIUS})`}>
                  <g style={upright(angleOf(task.start + task.minutes / 2))}>
                    <circle className={styles.disc} r="12" />
                    <text className={styles.number}>{index + 1}</text>
                  </g>
                </g>
              </g>
            </g>
          ))}
          {landing !== null && (
            <path
              className={styles.landing}
              data-blocked={landing.blocked || undefined}
              d={arc(landing.start, landing.minutes)}
            />
          )}
          <NowTick />
          {active !== undefined && <Hand state={state} task={active} />}
        </g>
      </svg>
      {children}
    </div>
  )
}
