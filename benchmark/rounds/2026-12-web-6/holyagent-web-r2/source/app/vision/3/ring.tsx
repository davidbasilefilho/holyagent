"use client"

import { IconCheck } from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useState,
} from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { DAY_END, DAY_START } from "../../tide/data"
import type { Placement } from "../../tide/placement"
import type { Tide } from "../../tide/store"
import { clockTime, span } from "../../tide/time"
import { angleOf, shorterWay, sweepOf } from "./dial"

import styles from "./ring.module.css"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)
const RADIUS = 250

/**
 * How far the ring is turned, in degrees, so that the minute `top` is at twelve o'clock. It turns
 * the shorter way and stays where it is when there is nothing to show; `turnRef` follows it for
 * the code that reads a point of the screen.
 */
export const useTurn = (top: number | null, now: number, turnRef: RefObject<number>) => {
  const [turn, setTurn] = useState(() => -angleOf(top ?? now))
  const move = top === null ? 0 : shorterWay(turn, -angleOf(top))
  if (Math.abs(move) > 0.01) setTurn(turn + move)
  useEffect(() => {
    turnRef.current = turn
  }, [turnRef, turn])
  return turn
}

interface ArcProps {
  readonly className: string | undefined
  readonly from: number
  readonly sweep: number
  readonly radius?: number
}

/** A stroke along the ring, from an angle and as long as its sweep. */
function Arc({ className, from, sweep, radius = RADIUS }: ArcProps) {
  return (
    <circle
      className={className}
      r={radius}
      pathLength={360}
      strokeDasharray={`${Math.max(0, sweep)} 360`}
      transform={`rotate(${from - 90})`}
    />
  )
}

interface RingProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly rotation: number
  readonly ref: Ref<HTMLDivElement>
  /** The readout in the middle. */
  readonly children: ReactNode
}

/** The waking hours as a ring, each task an arc at its hour, and a hand while a timer runs. */
export function Ring({ tide, placement, rotation, ref, children }: RingProps) {
  const { draft } = placement
  const { selected, timer, now } = tide
  const pick = (id: string) => {
    if (draft === null) tide.select(id)
  }
  return (
    <div
      ref={ref}
      className={styles["ring"]}
      style={{ "--turn": `${rotation}deg` } as CSSProperties}
    >
      <svg viewBox="-320 -320 640 640" aria-hidden="true">
        <g className={styles["face"]}>
          <Arc
            className={styles["track"]}
            from={angleOf(DAY_START)}
            sweep={sweepOf(DAY_END - DAY_START)}
          />
          {HOURS.map((hour) => (
            <line
              key={hour}
              className={styles["mark"]}
              y1={-218}
              y2={-210}
              transform={`rotate(${angleOf(hour * 60)})`}
            />
          ))}
          {tide.scheduled.map((task) => {
            const from = angleOf(task.start ?? 0) + 0.4
            const sweep = sweepOf(task.duration) - 0.8
            return (
              <g
                key={task.id}
                className={styles["task"]}
                data-category={task.category}
                data-moving={draft?.task.id === task.id ? "" : undefined}
                onPointerDown={(event) => placement.carry(event, task)}
                onPointerUp={() => pick(task.id)}
              >
                <Arc className={styles["planned"]} from={from} sweep={sweep} />
                <Arc className={styles["focused"]} from={from} sweep={sweep * tide.shareOf(task)} />
                {selected?.id === task.id ? (
                  <Arc className={styles["chosen"]} from={from} sweep={sweep} radius={284} />
                ) : null}
              </g>
            )
          })}
          {draft === null || draft.start === null ? null : (
            <g className={styles["draft"]} data-taken={draft.conflict === null ? undefined : ""}>
              <DraftArc from={angleOf(draft.start)} sweep={sweepOf(draft.task.duration)} />
            </g>
          )}
          {timer === null ? null : (
            <g className={styles["hand"]} style={{ rotate: `${angleOf(now)}deg` }}>
              <line y1={-168} y2={-216} />
              <circle cy={-168} r={5} />
            </g>
          )}
          <line
            className={styles["present"]}
            style={{ rotate: `${angleOf(now)}deg` }}
            y1={-218}
            y2={-290}
          />
        </g>
      </svg>

      <div className={styles["labels"]} aria-hidden="true">
        {HOURS.map((hour) => (
          <span
            key={hour}
            style={{ "--angle": `${angleOf(hour * 60)}deg` } as CSSProperties}
            data-between={hour % 3 === 0 ? undefined : ""}
          >
            {hour === 24 ? 24 : hour}
          </span>
        ))}
      </div>

      <ol className={styles["nodes"]} aria-label="Tasks on the ring">
        {tide.scheduled.map((task) => (
          <li
            key={task.id}
            style={
              { "--angle": `${angleOf((task.start ?? 0) + task.duration / 2)}deg` } as CSSProperties
            }
          >
            <button
              type="button"
              data-category={task.category}
              data-lift={task.id}
              data-moving={draft?.task.id === task.id ? "" : undefined}
              aria-label={`${task.title}, ${span(task.start ?? 0, task.duration)}${task.done ? ", done" : ""}`}
              aria-pressed={selected?.id === task.id}
              title={`${task.title}, ${clockTime(task.start ?? 0)}`}
              onPointerDown={(event) => placement.carry(event, task)}
              onClick={() => tide.select(task.id)}
            >
              {task.done ? (
                <IconCheck aria-hidden="true" size={18} stroke={2.25} />
              ) : (
                <CategoryIcon category={task.category} />
              )}
            </button>
          </li>
        ))}
      </ol>

      {children}
    </div>
  )
}

/** The dashed outline of the place a task would take, as a band across the ring. */
function DraftArc({ from, sweep }: { readonly from: number; readonly sweep: number }) {
  const point = (radius: number, angle: number) => {
    const radians = ((angle - 90) * Math.PI) / 180
    return `${(Math.cos(radians) * radius).toFixed(2)},${(Math.sin(radians) * radius).toFixed(2)}`
  }
  const outer = RADIUS + 25
  const inner = RADIUS - 25
  const large = sweep > 180 ? 1 : 0
  return (
    <path
      d={`M${point(outer, from)} A${outer},${outer} 0 ${large} 1 ${point(outer, from + sweep)} L${point(inner, from + sweep)} A${inner},${inner} 0 ${large} 0 ${point(inner, from)} Z`}
    />
  )
}
