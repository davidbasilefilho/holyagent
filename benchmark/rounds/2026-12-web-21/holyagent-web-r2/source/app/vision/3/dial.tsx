"use client"

import { IconCheck, IconMoon } from "@tabler/icons-react"
import { type CSSProperties, type PointerEvent, type ReactNode, useState } from "react"

import type { Task } from "../../planner/data"
import { CATEGORY_ICONS } from "../../planner/icons"
import { usePlanner } from "../../planner/planner"
import { DAY_END } from "../../planner/time"

import styles from "./nocturne.module.css"

const SIZE = 600
const CENTER = SIZE / 2
const RADIUS = 234
const BREADTH = 50

/** The night between midnight and the start of the day, left open at the foot of the ring. */
const NIGHT = 24

/** The angle of a minute on the ring before it turns, clockwise from the middle of the night. */
const angleOf = (minute: number, dayStart: number) =>
  NIGHT / 2 + ((minute - dayStart) / (DAY_END - dayStart)) * (360 - NIGHT)

const pointAt = (angle: number, radius: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  return [CENTER + radius * Math.cos(turn), CENTER + radius * Math.sin(turn)] as const
}

const arc = (radius: number, from: number, to: number) => {
  const [x0, y0] = pointAt(from, radius)
  const [x1, y1] = pointAt(to, radius)
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`
}

/** The minute of the day under a point of the page, or null when the point is off the ring. */
export const minuteOnDial = (
  dial: Element | null,
  turn: number,
  dayStart: number,
  x: number,
  y: number,
) => {
  if (dial === null) return null
  const box = dial.getBoundingClientRect()
  const across = ((x - box.left) / box.width) * SIZE - CENTER
  const down = ((y - box.top) / box.height) * SIZE - CENTER
  const distance = Math.hypot(across, down)
  if (distance < 130 || distance > 330) return null
  const angle = (Math.atan2(across, -down) * 180) / Math.PI - turn
  const onRing = ((angle % 360) + 360) % 360
  const share = (onRing - NIGHT / 2) / (360 - NIGHT)
  return dayStart + Math.min(1, Math.max(0, share)) * (DAY_END - dayStart)
}

/** How far the ring is turned, always taking the short way round to a new place at the top. */
export const useTurn = (minute: number | null, dayStart: number) => {
  const goal = minute === null ? 180 : -angleOf(minute, dayStart)
  const [turn, setTurn] = useState(goal)
  const rest = (((goal - turn) % 360) + 540) % 360
  const next = turn + rest - 180
  if (Math.abs(next - turn) > 0.01) setTurn(next)
  return next
}

interface Landing {
  readonly start: number
  readonly duration: number
  readonly blocked: boolean
}

/** The sign of a task's kind, always upright and above everything else on the ring. */
function ArcIcon({
  task,
  turn,
  index,
}: {
  readonly task: Task & { readonly start: number }
  readonly turn: number
  readonly index: number
}) {
  const { dayStart } = usePlanner()
  const from = angleOf(task.start, dayStart)
  const to = angleOf(task.start + task.duration, dayStart)
  const [x, y] = pointAt((from + to) / 2, RADIUS)
  const size = Math.min(26, ((to - from) * Math.PI * RADIUS) / 180 - 3)
  const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
  return (
    <g
      className={styles["arcIcon"]}
      data-done={task.done || undefined}
      style={{ "--index": index } as CSSProperties}
    >
      <g transform={`translate(${x},${y})`}>
        <g className={styles["upright"]} style={{ transform: `rotate(${-turn}deg)` }}>
          <Icon x={-size / 2} y={-size / 2} width={size} height={size} stroke={2} />
        </g>
      </g>
    </g>
  )
}

function Arc({
  task,
  index,
  onPointerDown,
}: {
  readonly task: Task & { readonly start: number }
  readonly index: number
  readonly onPointerDown: (event: PointerEvent) => void
}) {
  const { dayStart, select, selectedId } = usePlanner()
  const from = angleOf(task.start, dayStart) + 0.35
  const to = angleOf(task.start + task.duration, dayStart) - 0.35
  const share = Math.min(1, task.focused / 60 / task.duration)
  return (
    <g
      className={styles["arc"]}
      data-kind={task.category}
      data-done={task.done || undefined}
      style={{ "--index": index } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerUp={() => select(task.id)}
    >
      <path className={styles["arcBody"]} d={arc(RADIUS, from, to)} pathLength={1} />
      {share > 0 && !task.done && (
        <path className={styles["arcFocused"]} d={arc(RADIUS, from, from + (to - from) * share)} />
      )}
      {selectedId === task.id && (
        <path className={styles["arcChosen"]} d={arc(RADIUS + BREADTH / 2 + 6, from, to)} />
      )}
    </g>
  )
}

/**
 * The ring of the day. It is a picture to point at: the agenda beside it names the same tasks for
 * the keyboard and for screen readers, so the ring itself stays out of their way.
 */
export function Dial({
  turn,
  landing,
  onLift,
  children,
}: {
  readonly turn: number
  readonly landing: Landing | null
  readonly onLift: (task: Task) => (event: PointerEvent) => void
  readonly children: ReactNode
}) {
  const { dayStart, minute, scheduled, sessions, timerTask, running } = usePlanner()
  const hours = Array.from({ length: (DAY_END - dayStart) / 60 + 1 }, (_, i) => dayStart / 60 + i)
  const every = dayStart === 0 ? 3 : 2
  const upright = { transform: `rotate(${-turn}deg)` }
  const [moonX, moonY] = pointAt(0, RADIUS)
  const hand =
    timerTask?.start == null
      ? null
      : angleOf(timerTask.start + Math.min(timerTask.duration, timerTask.focused / 60), dayStart)
  return (
    <div className={styles["dial"]}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        {/* One lap of the inner track is a minute of focus. */}
        {timerTask !== undefined && (
          <g className={styles["lap"]} data-live={running || undefined}>
            <circle cx={CENTER} cy={CENTER} r={186} />
            <g style={{ transform: `rotate(${timerTask.focused * 6}deg)` }}>
              <circle cx={CENTER} cy={CENTER - 186} r={5} />
            </g>
          </g>
        )}
        <g className={styles["turning"]} style={{ transform: `rotate(${turn}deg)` }}>
          <path className={styles["track"]} d={arc(RADIUS, NIGHT / 2, 360 - NIGHT / 2)} />
          {hours.map((hour) => {
            const angle = angleOf(hour * 60, dayStart)
            const [x0, y0] = pointAt(angle, RADIUS + BREADTH / 2 + 2)
            const [x1, y1] = pointAt(angle, RADIUS + BREADTH / 2 + 9)
            const [x, y] = pointAt(angle, RADIUS + BREADTH / 2 + 25)
            return (
              <g key={hour} className={styles["hour"]}>
                <line x1={x0} y1={y0} x2={x1} y2={y1} />
                {(hour - dayStart / 60) % every === 0 && (
                  <g transform={`translate(${x},${y})`}>
                    <text className={styles["upright"]} style={upright}>
                      {hour}
                    </text>
                  </g>
                )}
              </g>
            )
          })}
          <g transform={`translate(${moonX},${moonY})`} className={styles["moon"]}>
            <g className={styles["upright"]} style={upright}>
              <IconMoon x={-11} y={-11} width={22} height={22} stroke={1.5} />
            </g>
          </g>
          {scheduled.map((task, index) => (
            <Arc
              key={`${task.id}-${task.start}`}
              task={task}
              index={index}
              onPointerDown={onLift(task)}
            />
          ))}
          {sessions.map(({ taskId, from, to }) => (
            <path
              key={`${taskId}-${from}`}
              className={styles["trace"]}
              d={arc(202, angleOf(from, dayStart), angleOf(Math.max(to, from + 0.5), dayStart))}
            />
          ))}
          {landing !== null && (
            <path
              className={styles["landing"]}
              data-blocked={landing.blocked || undefined}
              d={`${arc(
                RADIUS + BREADTH / 2 - 1,
                angleOf(landing.start, dayStart),
                angleOf(landing.start + landing.duration, dayStart),
              )} L${pointAt(angleOf(landing.start + landing.duration, dayStart), RADIUS - BREADTH / 2 + 1).join(",")} L${pointAt(angleOf(landing.start, dayStart), RADIUS - BREADTH / 2 + 1).join(",")} Z`}
            />
          )}
          <line
            className={styles["nowTick"]}
            x1={CENTER}
            x2={CENTER}
            y1={CENTER - RADIUS - BREADTH / 2 - 6}
            y2={CENTER - RADIUS + BREADTH / 2 + 10}
            style={{ transform: `rotate(${angleOf(Math.max(minute, dayStart), dayStart)}deg)` }}
          />
          {hand !== null && (
            <g
              className={styles["hand"]}
              data-live={running || undefined}
              style={{ transform: `rotate(${hand}deg)` }}
            >
              <line x1={CENTER} x2={CENTER} y1={CENTER - 160} y2={CENTER - RADIUS - BREADTH / 2} />
              <circle cx={CENTER} cy={CENTER - 160} r={5} />
            </g>
          )}
          {scheduled.map((task, index) => (
            <ArcIcon key={`${task.id}-${task.start}`} task={task} turn={turn} index={index} />
          ))}
        </g>
      </svg>
      <div className={styles["readout"]}>{children}</div>
    </div>
  )
}
