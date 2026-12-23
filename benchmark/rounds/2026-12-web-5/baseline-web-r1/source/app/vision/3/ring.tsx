"use client"

import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CATEGORY_ICON } from "../../tide/actions"
import type { Carrying } from "../../tide/carry"
import type { Task } from "../../tide/data"
import { progressOf, type Tide } from "../../tide/planner"
import { DAY_END, DAY_START, HOURS } from "../../tide/time"

import styles from "./nocturne.module.css"

// The ring is drawn on a square of 1000 units with its middle at 0, 0. The day starts and ends at
// a narrow gap, the night, and an hour takes 20 degrees clockwise.

const NIGHT = 20
const PER_MINUTE = (360 - NIGHT) / (DAY_END - DAY_START)
const RADIUS = 392
const ARC = 58

/** The angle of a time of day in degrees, clockwise from the middle of the night. */
export const angleOf = (minutes: number) => NIGHT / 2 + (minutes - DAY_START) * PER_MINUTE

/** The angle a task's arc is centred on. */
export const middleOf = (task: Task) => angleOf((task.start ?? DAY_START) + task.duration / 2)

/** The time of day at `degrees` on a ring that is turned by `turn`. */
export const minutesAt = (degrees: number, turn: number) => {
  const angle = (((degrees - turn) % 360) + 360) % 360
  return DAY_START + (angle - NIGHT / 2) / PER_MINUTE
}

const at = (degrees: number, radius: number) => {
  const radians = (degrees * Math.PI) / 180
  return [
    Number((Math.sin(radians) * radius).toFixed(2)),
    Number((-Math.cos(radians) * radius).toFixed(2)),
  ] as const
}

const arc = (from: number, to: number, radius: number) =>
  `M${at(from, radius).join(" ")} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, radius).join(" ")}`

/** The outline of a slot on the ring, from angle 0 on. */
const sector = (span: number, inner: number, outer: number) =>
  `M${at(0, outer).join(" ")} A${outer} ${outer} 0 0 1 ${at(span, outer).join(" ")} L${at(span, inner).join(" ")} A${inner} ${inner} 0 0 0 ${at(0, inner).join(" ")} Z`

const turned = (degrees: number): CSSProperties => ({ transform: `rotate(${degrees}deg)` })

/** How thick a task's arc is; a very short one is thinner, so its round ends stay in its time. */
const thicknessOf = (task: Task) => Math.min(ARC, task.duration * PER_MINUTE * 7.4)

function TaskArc({
  task,
  turn,
  tide,
  carrying,
  order,
}: {
  readonly task: Task
  readonly turn: number
  readonly tide: Tide
  readonly carrying: Carrying
  readonly order: number
}) {
  const start = angleOf(task.start ?? DAY_START)
  const span = task.duration * PER_MINUTE
  const width = thicknessOf(task)
  const cap = Math.min(span / 2 - 0.05, ((width / 2 + 2) / RADIUS) * (180 / Math.PI))
  const [x, y] = at(span / 2, RADIUS)
  const Icon = task.done ? IconCheck : CATEGORY_ICON[task.category]
  const progress = progressOf(task)
  return (
    <g
      className={styles["arcGroup"]}
      style={{ ...turned(start), "--order": order } as CSSProperties}
      data-category={task.category}
      data-done={task.done || undefined}
      data-held={carrying.carry?.task.id === task.id || undefined}
      data-selected={tide.selected === task.id || undefined}
    >
      <path className={styles["glow"]} d={arc(cap, span - cap, RADIUS)} strokeWidth={width + 18} />
      {/* The agenda beside the ring does the same by keyboard, so the arcs are for the pointer. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <path
        className={styles["arc"]}
        d={arc(cap, span - cap, RADIUS)}
        strokeWidth={width}
        pathLength={1}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
      />
      {progress > 0 && !task.done ? (
        <path
          className={styles["arcFocused"]}
          d={arc(0.6, Math.max(0.8, span * progress - 0.6), RADIUS - ARC / 2 - 17)}
        />
      ) : null}
      <g
        style={{ transform: `translate(${x}px, ${y}px) rotate(${-start - turn}deg)` }}
        className={styles["upright"]}
      >
        <Icon x={-17} y={-17} size={34} stroke={2} className={styles["arcIcon"]} />
      </g>
    </g>
  )
}

/** The day as a ring: its hours, the arcs of its tasks, the present moment and the hand. */
export function Ring({
  tide,
  carrying,
  turn,
}: {
  readonly tide: Tide
  readonly carrying: Carrying
  readonly turn: number
}) {
  const { carry } = carrying
  const now = angleOf(tide.now)
  return (
    <svg viewBox="-500 -500 1000 1000" className={styles["ring"]} aria-hidden="true">
      <g className={styles["turning"]} style={turned(turn)}>
        <path
          className={styles["track"]}
          d={arc(angleOf(DAY_START), angleOf(DAY_END), RADIUS)}
          strokeWidth={ARC + 20}
        />
        {[...HOURS, DAY_END / 60].map((hour) => {
          const angle = angleOf(hour * 60)
          const [x, y] = at(angle, 473)
          const [x1, y1] = at(angle, 436)
          const [x2, y2] = at(angle, 446)
          return (
            <g key={hour} data-even={hour % 3 === 0 || undefined} className={styles["hour"]}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} />
              <g
                className={styles["upright"]}
                style={{ transform: `translate(${x}px, ${y}px) rotate(${-turn}deg)` }}
              >
                <text textAnchor="middle" dominantBaseline="central">
                  {hour}
                </text>
              </g>
            </g>
          )
        })}
        {tide.scheduled.map((task, order) => (
          <TaskArc
            key={task.id}
            task={task}
            turn={turn}
            tide={tide}
            carrying={carrying}
            order={order}
          />
        ))}
        {carry?.spot ? (
          <path
            className={styles["slot"]}
            data-fits={carry.spot.fits || undefined}
            style={turned(angleOf(carry.spot.start))}
            d={sector(carry.task.duration * PER_MINUTE, RADIUS - 40, RADIUS + 40)}
          />
        ) : null}
        <g className={styles["hand"]} style={turned(now)} data-running={tide.running || undefined}>
          <path className={styles["wake"]} d={sector(5, 262, 430)} />
          <line className={styles["handLine"]} y1={-262} y2={-346} />
          <circle className={styles["handEnd"]} cy={-262} r="7" />
          <line className={styles["nowTick"]} y1={-342} y2={-442} />
        </g>
      </g>
    </svg>
  )
}

/** A small ring, filled to `share`. */
export function SmallRing({ share, order }: { readonly share: number; readonly order: number }) {
  return (
    <svg viewBox="-50 -50 100 100" className={styles["smallRing"]} aria-hidden="true">
      <circle r="42" className={styles["smallTrack"]} />
      <circle
        r="42"
        pathLength={1}
        className={styles["smallFill"]}
        style={{ "--share": share, "--order": order } as CSSProperties}
        transform="rotate(-90)"
      />
    </svg>
  )
}
