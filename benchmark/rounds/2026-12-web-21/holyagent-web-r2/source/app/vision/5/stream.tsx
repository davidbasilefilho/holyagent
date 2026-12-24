"use client"

import { IconCurrentLocation } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef } from "react"

import { categoryLabel, type Task } from "../../planner/data"
import type { useTaskDrag } from "../../planner/drag"
import { isMotionReduced, useSettle } from "../../planner/motion"
import { PlacingSlot } from "../../planner/parts"
import { TaskState, usePlanner } from "../../planner/planner"
import { DAY_END, formatSpan, formatTime } from "../../planner/time"
import { Pebble, SPRING, widthOf } from "./pebble"

import styles from "./pebbles.module.css"

/** The stream is drawn on a field this many units wide, and as tall as the day in pixels. */
const FIELD = 360
const HALF = 48
const PER_MINUTE = 1.6

/** The middle of the stream at a depth: two lazy curves laid over each other. */
const middleAt = (y: number) =>
  124 + 17 * Math.sin((y / 460) * Math.PI * 2) + 7 * Math.sin((y / 270) * Math.PI * 2 + 1)

const edge = (from: number, to: number, side: number) => {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 12))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const y = from + ((to - from) * index) / steps
    return `${(middleAt(y) + side).toFixed(1)},${y.toFixed(1)}`
  }).join(" L")
}

/** The water between two depths. */
const water = (from: number, to: number) => `M${edge(from, to, -HALF)} L${edge(to, from, HALF)} Z`

type TaskDrag = ReturnType<typeof useTaskDrag>

function Stone({
  task,
  taskDrag,
}: {
  readonly task: Task & { readonly start: number }
  readonly taskDrag: TaskDrag
}) {
  const { dayStart, select, selectedId, timer, running } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, SPRING)
  const top = (task.start - dayStart) * PER_MINUTE
  const height = task.duration * PER_MINUTE
  const width = widthOf(task.duration)
  return (
    <li
      ref={ref}
      className={styles["stone"]}
      style={
        {
          top,
          height,
          "--x": middleAt(top + height / 2) / FIELD,
          "--width": `${width}px`,
        } as CSSProperties
      }
      data-task={task.id}
      data-done={task.done || undefined}
      data-live={(running && timer?.taskId === task.id) || undefined}
      data-chosen={selectedId === task.id || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      data-low={task.duration < 30 || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <button type="button" aria-pressed={selectedId === task.id} onClick={() => select(task.id)}>
        <Pebble
          seed={task.id}
          category={task.category}
          width={width}
          height={height - 2}
          done={task.done}
        />
        <span className={styles["label"]}>
          <span className={styles["labelTitle"]}>{task.title}</span>
          <span className={styles["labelTime"]}>
            {task.duration < 30 ? formatTime(task.start) : formatSpan(task.start, task.duration)}
            <span className="sr-only">, {categoryLabel(task.category)}</span>
            <TaskState task={task} />
          </span>
        </span>
      </button>
    </li>
  )
}

/** The day: a stream that winds down past its hours, with each pebble resting at its own. */
export function Stream({
  scroller,
  canvas,
  taskDrag,
  shown,
}: {
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly canvas: RefObject<HTMLDivElement | null>
  readonly taskDrag: TaskDrag
  readonly shown: boolean
}) {
  const { dayStart, minute, scheduled, sessions, placing, running } = usePlanner()
  const height = (DAY_END - dayStart) * PER_MINUTE
  const depthOf = (at: number) => (at - dayStart) * PER_MINUTE
  const hours = Array.from({ length: (DAY_END - dayStart) / 60 }, (_, i) => dayStart + i * 60)
  const { drag } = taskDrag
  const landing =
    drag?.start != null ? { start: drag.start, task: drag.task, blocker: drag.blocker } : placing
  const isPlacing = placing !== null

  const showNow = (behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({
      top: depthOf(minute) - scroller.current.clientHeight * 0.38,
      behavior,
    })
  useEffect(() => {
    if (shown && !isPlacing && scroller.current?.scrollTop === 0) showNow("instant")
    // The stream opens on the present once, and then stays where the person left it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [shown])

  const slotStyle =
    landing === null
      ? undefined
      : ({
          top: depthOf(landing.start),
          height: landing.task.duration * PER_MINUTE,
          "--x":
            middleAt(depthOf(landing.start) + (landing.task.duration * PER_MINUTE) / 2) / FIELD,
          "--width": `${widthOf(landing.task.duration)}px`,
        } as CSSProperties)
  const slotText =
    landing === null
      ? ""
      : landing.blocker === undefined
        ? formatSpan(landing.start, landing.task.duration)
        : "Taken"

  return (
    <>
      <header className={styles["panelHead"]}>
        <h2 id="pebbles-stream">Stream</h2>
        <button
          type="button"
          className={styles["now"]}
          onClick={() => showNow(isMotionReduced() ? "instant" : "smooth")}
        >
          <IconCurrentLocation size={18} stroke={2.25} aria-hidden="true" />
          Now
        </button>
      </header>
      <div className={styles["scroller"]} ref={scroller}>
        <div className={styles["canvas"]} ref={canvas} style={{ height }}>
          <svg
            viewBox={`0 0 ${FIELD} ${height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className={styles["water"]}
          >
            <path className={styles["bed"]} d={water(0, height)} />
            {sessions.map((session) => (
              <path
                key={`${session.taskId}-${session.from}`}
                className={styles["focusedWater"]}
                d={water(depthOf(session.from), depthOf(Math.max(session.to, session.from + 0.5)))}
              />
            ))}
            <path className={styles["current"]} d={`M${edge(0, height, -22)}`} />
            <path className={styles["current"]} d={`M${edge(0, height, 25)}`} />
          </svg>
          <div aria-hidden="true">
            {/* The present wears its own label, so an hour right beside it steps aside. */}
            {hours
              .filter((hour) => Math.abs(hour - minute) > 14)
              .map((hour) => (
                <span
                  key={hour}
                  className={styles["hour"]}
                  style={
                    {
                      top: depthOf(hour),
                      "--x": (middleAt(depthOf(hour)) - HALF) / FIELD,
                    } as CSSProperties
                  }
                >
                  {formatTime(hour)}
                </span>
              ))}
            <span
              className={styles["nowMark"]}
              data-live={running || undefined}
              style={
                {
                  top: depthOf(minute),
                  "--x": (middleAt(depthOf(minute)) - HALF) / FIELD,
                  "--span": (HALF * 2) / FIELD,
                } as CSSProperties
              }
            >
              <span>{formatTime(minute)}</span>
            </span>
          </div>
          <ol>
            {scheduled.map((task) => (
              <Stone key={task.id} task={task} taskDrag={taskDrag} />
            ))}
          </ol>
          {landing !== null && placing === null && (
            <div className={styles["slot"]} data-blocked={landing.blocker && ""} style={slotStyle}>
              <span>{slotText}</span>
            </div>
          )}
          {placing !== null && (
            <PlacingSlot className={styles["slot"]} style={slotStyle}>
              <span>{slotText}</span>
            </PlacingSlot>
          )}
        </div>
      </div>
    </>
  )
}
