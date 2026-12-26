"use client"

import {
  IconMoon,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useState } from "react"

import {
  byStart,
  clock,
  DAY_START,
  endOf,
  HOURS,
  isScheduled,
  type Scheduled,
  stopwatch,
  type Task,
} from "../../tide/model"
import { useMinute, useNow } from "../../tide/time"
import {
  CATEGORY_ICONS,
  placerProps,
  PlacingBar,
  placingOf,
  type Tools,
  useTimer,
} from "../../tide/ui"
import type { Dragging } from "../../tide/use-drag"
import { type Planner, readingOf } from "../../tide/use-planner"
import { angleOf, arc, minuteAt, NIGHT, pointAt, RADIUS } from "./dial"

import styles from "./ring.module.css"

const turned = (degrees: number) => ({ transform: `rotate(${degrees}deg)` }) as CSSProperties

/** The ring of the waking hours, with the readout in its middle. */
export function Ring({
  planner,
  tools,
  dragging,
  face,
  onTurn,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly face: RefObject<HTMLDivElement | null>
  readonly onTurn: (turn: number) => void
}) {
  const minute = useMinute()
  const tasks = byStart(planner.tasks)
  const { drag } = dragging
  const placing = placingOf(planner)
  const landing =
    drag?.place === undefined || drag.place === null
      ? drag === null
        ? placing
        : undefined
      : { task: drag.task, start: drag.place.start, clash: drag.place.clash }

  // The ring turns the short way round to bring the selected task to the top, and holds still while
  // a task is on its way to a place.
  const { selected } = planner
  const [turn, setTurn] = useState(() =>
    selected !== undefined && isScheduled(selected)
      ? -angleOf(selected.start + selected.minutes / 2)
      : 0,
  )
  if (selected !== undefined && isScheduled(selected) && drag === null && placing === undefined) {
    const target = -angleOf(selected.start + selected.minutes / 2)
    const rest = ((((target - turn + 180) % 360) + 360) % 360) - 180
    if (Math.abs(rest) > 0.01) setTurn(turn + rest)
  }
  useEffect(() => {
    onTurn(turn)
  })

  return (
    <section className={styles.ring} aria-label="Today on the ring">
      <div className={styles.face} ref={face}>
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <g className={styles.turning} style={turned(turn)}>
            <path className={styles.track} d={arc(0, angleOf(24 * 60))} />
            {HOURS.map((hour) => {
              const angle = angleOf(hour * 60)
              const outside = pointAt(angle, 474)
              const from = pointAt(angle, 436)
              const to = pointAt(angle, 446)
              return (
                <g key={hour}>
                  <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className={styles.tick} />
                  <g transform={`translate(${outside.x} ${outside.y})`}>
                    <text
                      className={styles.hour}
                      data-minor={hour % 3 !== 0 || undefined}
                      style={turned(-turn)}
                    >
                      {hour}
                    </text>
                  </g>
                </g>
              )
            })}
            <g
              transform={`translate(${pointAt(NIGHT, RADIUS).x} ${pointAt(NIGHT, RADIUS).y})`}
              className={styles.night}
            >
              <g style={turned(-turn)} className={styles.upright}>
                <IconMoon x={-20} y={-20} width={40} height={40} stroke={1.5} />
              </g>
            </g>
            {tasks.map((task, index) => (
              <Arc
                key={task.id}
                task={task}
                index={index}
                planner={planner}
                tools={tools}
                dragging={dragging}
                turn={turn}
              />
            ))}
            {landing !== undefined && (
              <path
                className={styles.landing}
                data-clash={landing.clash !== undefined || undefined}
                d={sector(landing.start, landing.start + landing.task.minutes)}
              />
            )}
            <Hand planner={planner} />
            {minute >= DAY_START && (
              <g style={turned(angleOf(minute))} className={styles.gliding}>
                <line x1={500} y1={52} x2={500} y2={156} className={styles.now} />
              </g>
            )}
          </g>
          <Seconds planner={planner} />
        </svg>
        {placing !== undefined && (
          <button
            type="button"
            tabIndex={-1}
            className={styles.aim}
            aria-label="Move the outline here"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              const angle =
                (Math.atan2(
                  event.clientY - box.top - box.height / 2,
                  event.clientX - box.left - box.width / 2,
                ) *
                  180) /
                  Math.PI +
                90
              const at = minuteAt(angle - turn) - placing.task.minutes / 2
              planner.movePlacing(Math.round(at / 15) * 15)
            }}
          />
        )}
        <Readout planner={planner} landing={landing} />
      </div>
    </section>
  )
}

/** The outline of a stretch of the ring, for a task that is not set on it yet. */
const sector = (from: number, to: number) => {
  const outer = RADIUS + 34
  const inner = RADIUS - 34
  const [a, b] = [angleOf(from), angleOf(to)]
  const end = pointAt(b, inner)
  const start = pointAt(a, inner)
  const large = b - a > 180 ? 1 : 0
  return `${arc(a, b, outer)}L${end.x} ${end.y}A${inner} ${inner} 0 ${large} 0 ${start.x} ${start.y}Z`
}

function Arc({
  task,
  index,
  planner,
  tools,
  dragging,
  turn,
}: {
  readonly task: Scheduled
  readonly index: number
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly turn: number
}) {
  const reading = readingOf(planner, task, useNow())
  const from = angleOf(task.start) + 0.35
  const to = angleOf(endOf(task)) - 0.35
  const middle = pointAt((from + to) / 2, RADIUS)
  const Icon = CATEGORY_ICONS[task.category]
  return (
    <g
      {...dragging.bind(task, { x: 24, y: 22 })}
      // The agenda beside the ring gives the keyboard the same tasks as buttons.
      onClick={() => planner.select(task.id)}
      onContextMenu={tools.menuAt(task.id)}
      className={styles.arc}
      data-arc={task.id}
      data-category={task.category}
      data-state={reading.state}
      data-short={task.minutes < 45 || undefined}
      data-done={task.done || undefined}
      data-selected={planner.selectedId === task.id || undefined}
      data-lifted={dragging.drag?.task.id === task.id || undefined}
      style={{ "--index": index } as CSSProperties}
    >
      <path className={styles.planned} d={arc(from, to)} pathLength={1} />
      {reading.share > 0 && (
        <path
          className={styles.focused}
          d={arc(from, from + (to - from) * reading.share)}
          pathLength={1}
        />
      )}
      <g transform={`translate(${middle.x} ${middle.y})`}>
        <g style={turned(-turn)} className={styles.upright}>
          <circle r={17} />
          <Icon x={-11} y={-11} width={22} height={22} stroke={2} />
        </g>
      </g>
    </g>
  )
}

/** The hand: it points at how far the running task has come along its arc. */
function Hand({ planner }: { readonly planner: Planner }) {
  const now = useNow()
  const task = planner.sessionTask
  if (task === undefined || !isScheduled(task)) return null
  const reading = readingOf(planner, task, now)
  const start = pointAt(0, 300)
  const end = pointAt(0, RADIUS + 44)
  return (
    <g
      style={turned(angleOf(task.start + task.minutes * reading.share))}
      className={styles.hand}
      data-state={reading.state}
    >
      <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
      <circle cx={start.x} cy={start.y} r={9} />
    </g>
  )
}

/** The fine track inside the ring, which a bead runs round once a minute while the timer runs. */
function Seconds({ planner }: { readonly planner: Planner }) {
  const now = useNow()
  const task = planner.sessionTask
  const seconds = task === undefined ? 0 : Math.floor(planner.focusedAt(task, now))
  return (
    <g>
      <circle className={styles.seconds} cx={500} cy={500} r={326} pathLength={240} />
      {task !== undefined && (
        <g style={turned(seconds * 6)} className={styles.gliding}>
          <circle className={styles.bead} cx={500} cy={174} r={7} />
        </g>
      )}
    </g>
  )
}

function Readout({
  planner,
  landing,
}: {
  readonly planner: Planner
  readonly landing:
    | { readonly task: Task; readonly start: number; readonly clash: Task | undefined }
    | undefined
}) {
  const timer = useTimer(planner)
  const minute = useMinute()

  if (landing !== undefined) {
    const { task, start, clash } = landing
    const placing = planner.placing !== null
    return (
      <div className={styles.readout} data-clash={clash !== undefined || undefined}>
        <div className={styles.landingAt} {...placerProps(planner)}>
          <p className={styles.label}>{clash === undefined ? "Would land at" : "Taken"}</p>
          <p className={styles.numeral}>{clock(start)}</p>
          <p className={styles.title}>
            {clash === undefined
              ? `${task.title}, until ${clock(start + task.minutes)}`
              : `Overlaps ${clash.title}`}
          </p>
        </div>
        {placing && <PlacingBar planner={planner} className={styles.placing} />}
      </div>
    )
  }
  if (timer === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.label}>Now</p>
        <p className={styles.numeral}>{clock(minute)}</p>
        <p className={styles.title}>Every task is done</p>
      </div>
    )
  const over = timer.over > 0
  return (
    <div className={styles.readout}>
      <p className={styles.label}>
        {over ? "Over time" : timer.state === "paused" ? "Paused with" : "Time left"}
      </p>
      <p className={styles.numeral} role="timer" data-state={timer.state}>
        {stopwatch(over ? timer.over : timer.left)}
      </p>
      <p className={styles.title}>{timer.task.title}</p>
      <div className={styles.buttons}>
        <button type="button" data-timer="" className={styles.main} onClick={timer.press}>
          {timer.state === "running" ? (
            <IconPlayerPauseFilled aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
          )}
          {timer.label}
        </button>
        {timer.state !== "idle" && (
          <button type="button" className={styles.stop} onClick={planner.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={18} />
            Stop
          </button>
        )}
      </div>
    </div>
  )
}
