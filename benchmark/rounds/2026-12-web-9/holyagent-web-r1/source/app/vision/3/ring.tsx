"use client"

import { type CSSProperties, type PointerEvent, type ReactNode, type Ref, useState } from "react"

import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import type { Planner } from "../../tide/planner"
import { clockTime } from "../../tide/time"

import styles from "./nocturne.module.css"

/** The ring holds the waking hours over 350 degrees; the gap is the night. */
const GAP = 10
const PER_MINUTE = (360 - GAP) / (DAY_END - DAY_START)
const RADIUS = 292

/** Minutes from midnight as degrees on the unturned ring, clockwise from the top. */
const angleOf = (minutes: number) => GAP / 2 + (minutes - DAY_START) * PER_MINUTE

/** The minutes under an angle of the unturned ring; the gap belongs to its nearer end. */
const minutesAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  return DAY_START + (Math.min(360 - GAP / 2, Math.max(GAP / 2, turned)) - GAP / 2) / PER_MINUTE
}

const fixed = (value: number) => Math.round(value * 100) / 100

const polar = (radius: number, angle: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return [fixed(radius * Math.cos(radians)), fixed(radius * Math.sin(radians))] as const
}

export const arcPath = (radius: number, from: number, to: number) => {
  const [x1, y1] = polar(radius, from)
  const [x2, y2] = polar(radius, to)
  return `M${x1} ${y1} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

/** Where a point of the screen falls on the ring: its minutes, or null when it is off the ring. */
export const readRing = (box: DOMRect, turn: number, x: number, y: number) => {
  const dx = x - (box.left + box.width / 2)
  const dy = y - (box.top + box.height / 2)
  const distance = (Math.hypot(dx, dy) / box.width) * 680
  if (distance < 200 || distance > 372) return null
  return minutesAt((Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn)
}

/** The turn that brings the selected task to the top, by the shorter way round. */
export const useTurn = (selected: Task | undefined) => {
  const middle =
    selected === undefined || selected.start === null
      ? null
      : angleOf(selected.start + selected.minutes / 2)
  const [turn, setTurn] = useState(middle === null ? 0 : -middle)
  if (middle !== null) {
    const delta = ((((-middle - turn) % 360) + 540) % 360) - 180
    if (Math.abs(delta) > 0.01) setTurn(turn + delta)
  }
  return turn
}

interface RingProps {
  readonly planner: Planner
  readonly turn: number
  readonly landing: {
    readonly start: number
    readonly minutes: number
    readonly blocked: boolean
  } | null
  readonly liftedId: string | undefined
  readonly ref: Ref<HTMLDivElement>
  readonly onPress: (event: PointerEvent<Element>, id: string) => void
  /** The readout in the middle. */
  readonly children: ReactNode
}

/**
 * The day as a ring. The drawing itself is for the eye and the pointer: the agenda beside it holds
 * the same tasks as a list of buttons for the keyboard and for screen readers.
 */
export function Ring({ planner, turn, landing, liftedId, ref, onPress, children }: RingProps) {
  const { selected, scheduled, running } = planner
  return (
    <div className={styles.ring} ref={ref}>
      <svg
        viewBox="-340 -340 680 680"
        aria-hidden="true"
        style={{ "--turn": `${turn}deg` } as CSSProperties}
      >
        <g className={styles.dial}>
          <path className={styles.track} d={arcPath(RADIUS, GAP / 2, 360 - GAP / 2)} />
          {HOURS.map((hour) => {
            const angle = angleOf(hour)
            const [x1, y1] = polar(RADIUS + 28, angle)
            const [x2, y2] = polar(RADIUS - 28, angle)
            const [x, y] = polar(232, angle)
            return (
              <g key={hour}>
                <line className={styles.notch} x1={x1} y1={y1} x2={x2} y2={y2} />
                <text
                  className={styles.hour}
                  style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties}
                  dominantBaseline="central"
                >
                  {clockTime(hour).slice(0, 2)}
                </text>
              </g>
            )
          })}
          {scheduled.map((task, index) => {
            if (task.start === null) return null
            const from = angleOf(task.start) + 0.35
            const to = angleOf(task.start + task.minutes) - 0.35
            const share = planner.share(task)
            const [x, y] = polar(RADIUS, (from + to) / 2)
            return (
              <g
                key={`${task.id}-${task.start}-${task.minutes}`}
                className={styles.arc}
                data-category={task.category}
                data-done={task.done ? "" : undefined}
                data-selected={selected?.id === task.id ? "" : undefined}
                data-lifted={liftedId === task.id ? "" : undefined}
                style={{ "--order": index } as CSSProperties}
                onPointerDown={(event) => onPress(event, task.id)}
                onClick={() => planner.select(task.id)}
              >
                <path className={styles.body} d={arcPath(RADIUS, from, to)} pathLength={1} />
                {share > 0 && (
                  <path
                    className={styles.gone}
                    d={arcPath(RADIUS - 41, from, from + (to - from) * share)}
                  />
                )}
                <g
                  className={styles.sign}
                  style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties}
                >
                  <g transform="translate(-10 -10)">
                    <CategoryIcon category={task.category} size={20} stroke={2} />
                  </g>
                </g>
              </g>
            )
          })}
          {landing !== null && (
            <path
              className={styles.landing}
              data-blocked={landing.blocked ? "" : undefined}
              d={arcPath(RADIUS, angleOf(landing.start), angleOf(landing.start + landing.minutes))}
            />
          )}
          <g transform={`rotate(${fixed(angleOf(planner.now / 60))})`}>
            <line
              className={styles.present}
              x1="0"
              x2="0"
              y1={-(RADIUS + 38)}
              y2={-(RADIUS - 44)}
            />
          </g>
        </g>
        <g
          className={styles.hand}
          data-running={running ? "" : undefined}
          style={{ "--sweep": `${planner.now * 6}deg` } as CSSProperties}
        >
          <path d={arcPath(206, -46, 0)} />
          <line x1="0" x2="0" y1="-206" y2="-250" />
          <circle cy="-206" r="6" />
        </g>
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  )
}
