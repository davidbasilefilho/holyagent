"use client"

import { IconChevronDown, IconChevronUp, IconClock } from "@tabler/icons-react"
import { type MouseEvent, type RefObject, useEffect, useLayoutEffect, useRef } from "react"

import { Hidden, PlacingBar } from "../../tide/controls"
import type { DragSurface } from "../../tide/drag"
import {
  atPercent,
  categoryName,
  clashWith,
  clock,
  DAY_END,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  lengthPercent,
  remaining,
  type ScheduledTask,
  scheduled,
  span,
} from "../../tide/model"
import { jumpTo, reveal, useArrival } from "../../tide/motion"
import { useLifted, useMinute, useTide, useTideStore } from "../../tide/tide"
import { DROP, PebbleButton } from "./item"
import { Pebble, pebbleSize, shapeOf } from "./pebble"

import s from "./vision.module.css"

/** The stream turns once every four and a half hours. */
const TURN = 270

/** How far the stream leans to a side at a time of day, -1 to 1. */
const bend = (minutes: number) => Math.sin(((minutes - DAY_START) / TURN) * 2 * Math.PI)
const leaning = (minutes: number) => ({ "--bend": bend(minutes).toFixed(4) })

const STEP = 10

/** The middle of the stream between two times, as a path on a box two wide and a day tall. */
const course = (from: number, to: number) => {
  const points = [`${bend(from).toFixed(3)} ${from - DAY_START}`]
  for (let at = Math.ceil((from + 0.1) / STEP) * STEP; at < to; at += STEP)
    points.push(`${bend(at).toFixed(3)} ${at - DAY_START}`)
  points.push(`${bend(to).toFixed(3)} ${(to - DAY_START).toFixed(2)}`)
  return `M${points.join("L")}`
}

const DAY = course(DAY_START, DAY_END)

function Water() {
  return (
    <svg
      className={s.water}
      viewBox={`-1 0 2 ${DAY_END - DAY_START}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className={s.bank} d={DAY} />
      <path className={s.current} d={DAY} />
      <path className={s.ripples} d={DAY} />
      <Focused />
    </svg>
  )
}

/** The stretches of focus so far run deeper; the running one flows down to the present. */
function Focused() {
  const sessions = useTide((state) => state.sessions)
  const now = useTide((state) => (state.timer?.running === true ? state.now : 0))
  return sessions.map((session) => (
    <path
      key={`${session.taskId}-${session.from}`}
      className={s.deep}
      d={course(session.from / 60, Math.max(session.from + 30, session.to ?? now) / 60)}
    />
  ))
}

function Resting({
  task,
  surface,
}: {
  readonly task: ScheduledTask
  readonly surface: DragSurface
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const lifted = useLifted(task.id)
  const running = useTide((state) => state.timer?.taskId === task.id && state.timer.running)
  const begun = useTide((state) => (state.focus[task.id] ?? 0) > 0)
  const left = useTide((state) => Math.ceil(remaining(task, state.focus[task.id] ?? 0) / 60))
  useArrival(ref, task.id, task.start, DROP)
  const status = task.done
    ? "done"
    : begun
      ? left >= 0
        ? `${duration(left)} left`
        : `${duration(-left)} over`
      : ""
  return (
    <li
      className={s.resting}
      style={{
        top: atPercent(task.start),
        height: lengthPercent(task.minutes),
        ...leaning(task.start + (pebbleSize(task.minutes) * 60) / 2),
      }}
      data-lifted={lifted ? "" : undefined}
      data-short={task.minutes < 30 ? "" : undefined}
    >
      <PebbleButton task={task} surface={surface} className={s.restingButton}>
        <span className={s.bed}>
          <Pebble {...task} ref={ref} running={running} />
        </span>
        <span className={s.label} data-done={task.done ? "" : undefined}>
          <span className={s.name}>{task.title}</span>
          <Hidden>, {categoryName(task.category)}, </Hidden>
          <span className={s.when}>
            {task.minutes < 30 ? clock(task.start) : span(task.start, task.minutes)}
            {status === "" ? null : <span className={s.status}>, {status}</span>}
          </span>
        </span>
      </PebbleButton>
    </li>
  )
}

function Now() {
  const minute = useMinute()
  return (
    <div className={s.now} style={{ top: atPercent(minute), ...leaning(minute) }}>
      <span>
        <Hidden>Now </Hidden>
        {clock(minute)}
      </span>
    </div>
  )
}

/** The dashed outline of the pebble where it would come to rest. */
function Preview() {
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const task = tasks.find((other) => other.id === placing?.id)
  if (task === undefined || placing === null || placing.start === null) return null
  const clash = clashWith(tasks, task.id, placing.start, task.minutes)
  const size = pebbleSize(task.minutes)
  return (
    <div
      className={s.preview}
      aria-hidden="true"
      data-clash={clash === undefined ? undefined : ""}
      style={{ top: atPercent(placing.start), ...leaning(placing.start + (size * 60) / 2) }}
    >
      <span className={s.bed}>
        <span style={{ "--k": size.toFixed(4), borderRadius: shapeOf(task.id) }} />
      </span>
      <strong>
        {span(placing.start, task.minutes)}
        {clash === undefined ? "" : `, overlaps ${clash.title}`}
      </strong>
    </div>
  )
}

/** The day as a stream, with the hours along its bank and every planned pebble in the water. */
export function StreamPanel({
  side,
  surface,
  scrollRef,
  trackRef,
  onCancel,
}: {
  readonly side: string
  readonly surface: DragSurface
  readonly scrollRef: RefObject<HTMLDivElement | null>
  readonly trackRef: RefObject<HTMLDivElement | null>
  readonly onCancel: () => void
}) {
  const tide = useTideStore()
  const tasks = scheduled(useTide((state) => state.tasks))
  const placing = useTide((state) => state.placing)
  const length = useTide(
    (state) => state.tasks.find((task) => task.id === state.placing?.id)?.minutes ?? 0,
  )
  const start = placing?.by === "keys" ? placing.start : null

  useLayoutEffect(() => {
    jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "instant")
  }, [scrollRef, tide])
  useEffect(() => {
    if (start !== null) reveal(scrollRef.current, dayShare(start), dayShare(start + length))
  }, [scrollRef, start, length])

  const pick = (event: MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (placing?.by !== "keys" || track === null) return
    const box = track.getBoundingClientRect()
    tide.movePlacing(DAY_START + ((event.clientY - box.top) / box.height) * (DAY_END - DAY_START))
  }

  return (
    <section
      className={s.panel}
      data-panel="stream"
      data-side={side}
      aria-labelledby="stream-title"
    >
      <div className={s.panelHead}>
        <h2 id="stream-title">Today</h2>
        <button
          type="button"
          className={s.pale}
          onClick={() => jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "smooth")}
        >
          <IconClock size={18} aria-hidden="true" />
          Go to now
        </button>
      </div>
      <div ref={scrollRef} className={s.streamScroll}>
        {/* Pressing the day while placing is a shortcut; the bar below does the same with keys. */}
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div ref={trackRef} className={s.track} onClick={pick}>
          <Water />
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={s.hour}
              aria-hidden="true"
              style={{ top: atPercent(hour * 60), ...leaning(hour * 60) }}
            >
              {clock(hour * 60)}
            </span>
          ))}
          <Now />
          <ol className={s.pebbles}>
            {tasks.map((task) => (
              <Resting key={task.id} task={task} surface={surface} />
            ))}
          </ol>
          <Preview />
        </div>
      </div>
      <PlacingBar
        className={s.placing}
        onCancel={onCancel}
        earlier={<IconChevronUp size={20} aria-hidden="true" />}
        later={<IconChevronDown size={20} aria-hidden="true" />}
      />
    </section>
  )
}
