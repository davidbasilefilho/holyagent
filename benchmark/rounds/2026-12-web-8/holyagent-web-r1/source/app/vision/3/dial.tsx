"use client"

import { type CSSProperties, type RefObject, useState } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { Digits } from "../../../tide/digits"
import { placementProps, type Planner, type Task } from "../../../tide/planner"
import {
  clock,
  countdown,
  DAY_END,
  DAY_START,
  duration,
  HOURS,
  share,
  span,
  spokenSpan,
} from "../../../tide/time"
import type { useTaskDrag } from "../../../tide/use-task-drag"

import styles from "./nocturne.module.css"

/** The ring is drawn in a square of 600 with the origin in its middle. */
const SIZE = 600
const RADIUS = 232
const THICK = 46
const INNER = RADIUS - THICK / 2 - 10
const LABELS = 281

/** Where a minute of the day lies on the ring, in degrees from the start of the day. */
export const angleOf = (minute: number) => ((minute - DAY_START) / (DAY_END - DAY_START)) * 360

/** The minute of the day at an angle from the start of the day. */
export const minuteAt = (angle: number) =>
  DAY_START + ((((angle % 360) + 360) % 360) / 360) * (DAY_END - DAY_START)

const at = (angle: number, radius: number) => {
  const radians = (angle * Math.PI) / 180
  return `${(Math.sin(radians) * radius).toFixed(2)} ${(-Math.cos(radians) * radius).toFixed(2)}`
}

/** An arc of the ring from one angle to another. */
const arc = (from: number, to: number, radius = RADIUS) =>
  `M${at(from, radius)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, radius)}`

/** A slice of the space inside the ring, which the hand has swept. */
const slice = (from: number, to: number) =>
  `M${at(from, INNER)}A${INNER} ${INNER} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, INNER)}L${at(to, INNER - 26)}A${INNER - 26} ${INNER - 26} 0 ${to - from > 180 ? 1 : 0} 0 ${at(from, INNER - 26)}Z`

/** A hair of space at both ends of an arc, so neighbours stay apart. */
const GAP = 0.5

/**
 * How far the ring is turned so that `target` is at the top. It keeps adding to the last turn, so
 * the ring always takes the short way round.
 */
const useTurn = (target: number) => {
  const [turn, setTurn] = useState({ target, angle: -target })
  if (turn.target === target) return turn.angle
  const way = ((((-target - turn.angle) % 360) + 540) % 360) - 180
  const next = { target, angle: turn.angle + way }
  setTurn(next)
  return next.angle
}

/** The angle at the top of the dial: what is being placed, else the selected task, else now. */
const useTop = ({ preview, previewTask, selected, now }: Planner) => {
  if (preview?.via === "keys" && previewTask !== undefined)
    return angleOf(preview.start + previewTask.minutes / 2)
  if (selected !== undefined && selected.start !== null)
    return angleOf(selected.start + selected.minutes / 2)
  return angleOf(Math.floor(now / 15) * 15)
}

type Drag = ReturnType<typeof useTaskDrag>

/** The day as a ring of hours, with the readout in its middle. */
export function Dial({
  planner,
  drag,
  faceRef,
}: {
  readonly planner: Planner
  readonly drag: Drag
  /** The dial, whose `data-turn` says how far it is turned. */
  readonly faceRef: RefObject<HTMLDivElement | null>
}) {
  const { now, scheduled, sessions, timerTask, running, preview, previewTask, conflict, tickMs } =
    planner
  const top = useTop(planner)
  const turn = useTurn(top)
  const rotated = { transform: `rotate(${turn}deg)` }
  const session = sessions.at(-1)
  const hand = { transform: `rotate(${angleOf(now)}deg)`, transitionDuration: `${tickMs}ms` }

  return (
    <div className={styles.dial} ref={faceRef} data-turn={turn}>
      <svg
        className={styles.face}
        viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
        aria-hidden="true"
      >
        <g className={styles.rotor} style={rotated}>
          <circle className={styles.ringBase} r={RADIUS} strokeWidth={THICK + 12} />
          <path
            className={styles.ringPast}
            d={arc(0, Math.max(0.1, angleOf(now)))}
            strokeWidth={THICK + 12}
          />
          <path className={styles.seam} d={`M${at(0, RADIUS - 29)}L${at(0, RADIUS + 29)}`} />
          {HOURS.map((hour) => (
            <g key={hour}>
              <path
                className={styles.tick}
                d={`M${at(angleOf(hour * 60), RADIUS + 31)}L${at(angleOf(hour * 60), RADIUS + 36)}`}
              />
              <text
                className={styles.hour}
                style={{
                  transform: `rotate(${angleOf(hour * 60)}deg) translateY(${-LABELS}px) rotate(${-angleOf(hour * 60) - turn}deg)`,
                }}
                dy="0.36em"
              >
                {hour}
              </text>
            </g>
          ))}
          {scheduled.map((task, index) => (
            <Arc
              key={`${task.id}-${task.start}-${task.minutes}`}
              task={task}
              index={index}
              planner={planner}
              drag={drag}
            />
          ))}
          {preview === null || previewTask === undefined ? null : (
            <path
              className={styles.previewArc}
              d={arc(
                angleOf(preview.start) + GAP,
                angleOf(preview.start + previewTask.minutes) - GAP,
              )}
              strokeWidth={THICK}
              data-blocked={conflict === undefined ? undefined : ""}
              data-category={previewTask.category}
            />
          )}
          {timerTask === undefined || session === undefined ? null : (
            <path
              className={styles.swept}
              data-category={timerTask.category}
              d={slice(
                angleOf(session.from),
                Math.max(angleOf(session.from) + 0.2, angleOf(session.to)),
              )}
            />
          )}
          <g className={styles.hand} style={hand}>
            {timerTask === undefined ? null : (
              <path className={styles.handArm} d={`M0 ${-INNER + 34}V${-RADIUS - 29}`} />
            )}
            <path className={styles.nowTick} d={`M0 ${-RADIUS + 29}V${-RADIUS - 29}`} />
          </g>
        </g>
        <circle className={styles.track} r={INNER - 34} />
        <g
          className={styles.seconds}
          style={{
            transform: `rotate(${(now * 360).toFixed(1)}deg)`,
            transitionDuration: `${tickMs}ms`,
          }}
          data-running={running ? "" : undefined}
        >
          <circle cy={-(INNER - 34)} r="4" />
        </g>
      </svg>

      <ol className={styles.stones} style={rotated}>
        {scheduled.map((task) => {
          const middle = angleOf(task.start + task.minutes / 2)
          return (
            <li
              key={task.id}
              style={
                {
                  "--radius": RADIUS / SIZE,
                  transform: `rotate(${middle}deg) translateY(calc(var(--radius) * -100cqi)) rotate(${-middle - turn}deg)`,
                } as CSSProperties
              }
            >
              <button
                type="button"
                className={styles.stone}
                data-category={task.category}
                data-task={task.id}
                data-held={drag.task?.id === task.id ? "" : undefined}
                aria-pressed={planner.selectedId === task.id}
                onPointerDown={(event) => drag.grab(event, task)}
                onClick={() => planner.select(task.id)}
              >
                <CategoryIcon category={task.category} size={16} stroke={2} />
                <span className="unseen">
                  {task.title}, {spokenSpan(task.start, task.minutes)}
                  {task.done ? ", done" : ""}
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <Readout planner={planner} />
    </div>
  )
}

function Arc({
  task,
  index,
  planner,
  drag,
}: {
  readonly task: Task & { readonly start: number }
  readonly index: number
  readonly planner: Planner
  readonly drag: Drag
}) {
  const path = arc(angleOf(task.start) + GAP, angleOf(task.start + task.minutes) - GAP)
  const active = planner.timerTask?.id === task.id && planner.running
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-held={drag.task?.id === task.id ? "" : undefined}
      data-selected={planner.selectedId === task.id ? "" : undefined}
      style={{ "--index": index } as CSSProperties}
      onPointerDown={(event) => drag.grab(event, task)}
      onPointerUp={() => planner.select(task.id)}
    >
      <path className={styles.arcPlan} d={path} strokeWidth={THICK} pathLength={1} />
      <path
        className={styles.arcRim}
        d={arc(
          angleOf(task.start) + GAP,
          angleOf(task.start + task.minutes) - GAP,
          RADIUS + THICK / 2 - 2.5,
        )}
        pathLength={1}
      />
      <path
        className={styles.arcLit}
        d={path}
        strokeWidth={THICK}
        pathLength={1}
        style={{
          strokeDasharray: `${task.done && task.focused === 0 ? 1 : share(task.focused, task.minutes)} 2`,
          transitionDuration: active ? `${planner.tickMs}ms` : undefined,
        }}
      />
    </g>
  )
}

function Readout({ planner }: { readonly planner: Planner }) {
  const { preview, previewTask, conflict, focus, timer, now, scheduled } = planner
  if (preview !== null && previewTask !== undefined) {
    return (
      <div className={styles.readout} {...placementProps(planner)}>
        <span className={styles.readoutName}>{previewTask.title}</span>
        <span className={styles.readoutNumber}>
          <Digits value={clock(preview.start)} />
        </span>
        <span className={styles.readoutNote} data-blocked={conflict === undefined ? undefined : ""}>
          {conflict === undefined
            ? `to ${clock(preview.start + previewTask.minutes)}, free`
            : `Overlaps ${conflict.title}`}
        </span>
      </div>
    )
  }
  if (focus === undefined) {
    const next = scheduled.find((task) => task.start > now && !task.done)
    return (
      <div className={styles.readout}>
        <span className={styles.readoutName}>Now</span>
        <span className={styles.readoutNumber}>
          <Digits value={clock(now)} />
        </span>
        <span className={styles.readoutNote}>
          {next === undefined ? "Nothing else today" : `${next.title} at ${clock(next.start)}`}
        </span>
      </div>
    )
  }
  return (
    <div className={styles.readout}>
      <span className={styles.readoutName}>{focus.title}</span>
      <span
        className={styles.readoutNumber}
        role="timer"
        aria-label="Time left"
        data-long={focus.minutes - focus.focused > 99 ? "" : undefined}
      >
        <Digits value={countdown(focus.minutes - focus.focused)} />
      </span>
      <span className={styles.readoutNote}>
        {timer?.status === "running"
          ? `left of ${duration(focus.minutes)}`
          : timer?.status === "paused"
            ? `paused, ${duration(focus.focused)} in`
            : timer?.status === "finished"
              ? "time is up"
              : focus.done
                ? "done"
                : focus.start === null
                  ? "not on the ring yet"
                  : `planned ${span(focus.start, focus.minutes)}`}
      </span>
    </div>
  )
}
