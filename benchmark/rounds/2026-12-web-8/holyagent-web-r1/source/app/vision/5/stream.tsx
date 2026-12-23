"use client"

import { IconChevronDown, IconChevronUp, IconPencil, IconTrash } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useLayoutEffect } from "react"

import { glide } from "../../../tide/change-view"
import { categoryName } from "../../../tide/data"
import { placementProps, type Planner, type Task } from "../../../tide/planner"
import {
  clock,
  DAY_END,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  SLOT,
  span,
  spokenDuration,
  spokenSpan,
} from "../../../tide/time"
import { Tip } from "../../../tide/tip"
import type { useTaskDrag } from "../../../tide/use-task-drag"
import { Pebble, pebbleSize } from "./pebble"

import styles from "./pebbles.module.css"

type Drag = ReturnType<typeof useTaskDrag>

/** How far the stream runs on past the first and the last hour, in minutes. */
const BEYOND = 24
/** Half of the stream's width and how far it swings, in hundredths of the panel's width. */
const HALF = 14
const SWING = 8
const MIDDLE = 35

/** Where the middle of the stream is at a minute of the day, in hundredths of the panel's width. */
const bendAt = (minute: number) =>
  MIDDLE +
  SWING * Math.sin(((minute - DAY_START) / 270) * 2 * Math.PI) +
  1.6 * Math.sin(((minute - DAY_START) / 97) * 2 * Math.PI)

const MINUTES = Array.from(
  { length: (DAY_END - DAY_START + 2 * BEYOND) / 6 + 1 },
  (_, index) => DAY_START - BEYOND + index * 6,
)

/** A line down the stream, `aside` hundredths to the right of its middle. */
const lineAt = (aside: number, minutes: ReadonlyArray<number> = MINUTES) =>
  minutes.map((minute) => `${(bendAt(minute) + aside).toFixed(2)} ${minute}`).join("L")

const LEFT = `M${lineAt(-HALF)}`
const RIGHT = `M${lineAt(HALF)}`
const WATER = `${LEFT}L${lineAt(HALF, MINUTES.toReversed())}Z`

/** Short lines of current on the water, each a stretch of the stream's own curve. */
const RIPPLES = Array.from({ length: 27 }, (_, index) => {
  const from = Math.floor((index * 41) / 6)
  const aside = [-7, 5, -1, 9, -10, 2, 8][index % 7] ?? 0
  return `M${lineAt(aside, MINUTES.slice(from, from + 3 + (index % 3)))}`
}).join("")

const down = (minute: number) => `calc(${(minute - DAY_START) / 60} * var(--hour))`

/** Vision 5's day: a stream that winds down the panel with the hours on its banks. */
export function Stream({
  planner,
  drag,
  bed,
  scroller,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly bed: RefObject<HTMLDivElement | null>
  readonly scroller: RefObject<HTMLDivElement | null>
}) {
  const { now, preview, previewTask, conflict } = planner

  const nowTop = () => {
    const box = scroller.current
    return box === null ? 0 : dayShare(now) * box.scrollHeight - box.clientHeight * 0.36
  }
  // The stream opens at the present moment, before it is painted.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: nowTop(), behavior: "instant" })
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const passed = ((now - DAY_START + BEYOND) / (DAY_END - DAY_START + 2 * BEYOND)) * 100
  return (
    <section className={styles.streamPanel} data-pane="stream" aria-labelledby="stream-title">
      <div className={styles.panelHead}>
        <h2 id="stream-title" tabIndex={-1} data-fallback="">
          The stream
        </h2>
        <button
          type="button"
          className={styles.small}
          onClick={() => glide(scroller.current, { top: nowTop() })}
        >
          Go to now
        </button>
      </div>
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.bed} ref={bed}>
          <svg
            className={styles.water}
            viewBox={`0 ${DAY_START - BEYOND} 100 ${DAY_END - DAY_START + 2 * BEYOND}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path className={styles.waterFill} d={WATER} />
            <path className={styles.ripples} d={RIPPLES} />
            <path className={styles.bank} d={LEFT} />
            <path className={styles.bank} d={RIGHT} />
          </svg>
          <svg
            className={styles.water}
            style={{ clipPath: `inset(0 0 ${100 - passed}% 0)` }}
            viewBox={`0 ${DAY_START - BEYOND} 100 ${DAY_END - DAY_START + 2 * BEYOND}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path className={styles.waterPast} d={WATER} />
            <path className={styles.ripples} d={RIPPLES} />
            <path className={styles.bank} d={LEFT} />
            <path className={styles.bank} d={RIGHT} />
          </svg>
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={styles.hour}
              style={{ top: down(hour * 60), right: `${100 - bendAt(hour * 60) + HALF}%` }}
              data-hidden={Math.abs(hour * 60 - now) < 15 ? "" : undefined}
              aria-hidden="true"
            >
              {clock(hour * 60)}
            </span>
          ))}
          <div className={styles.now} style={{ top: down(now), width: `${bendAt(now) + HALF}%` }}>
            <span style={{ right: `${((HALF * 2) / (bendAt(now) + HALF)) * 100}%` }}>
              <span className="unseen">Now </span>
              {clock(now)}
            </span>
            <i style={{ width: `${((HALF * 2) / (bendAt(now) + HALF)) * 100}%` }} />
          </div>
          <ol className={styles.stones}>
            {planner.scheduled.map((task, index) => (
              <Stone
                key={`${task.id}-${task.start}`}
                task={task}
                index={index}
                planner={planner}
                drag={drag}
              />
            ))}
          </ol>
          {preview === null || previewTask === undefined ? null : (
            <div
              className={styles.preview}
              style={place(preview.start, previewTask.minutes)}
              data-blocked={conflict === undefined ? undefined : ""}
              {...placementProps(planner)}
            >
              <i style={pebbleSize(previewTask.minutes)} />
              <span className={styles.tag}>
                <strong>{span(preview.start, previewTask.minutes)}</strong>
                <span>
                  {conflict === undefined ? previewTask.title : `Taken by ${conflict.title}`}
                </span>
              </span>
            </div>
          )}
        </div>
      </div>
      <Hand planner={planner} />
    </section>
  )
}

/** Where a pebble lies: its middle in the middle of the stream, half way through its time. */
const place = (start: number, minutes: number): CSSProperties => {
  const middle = start + minutes / 2
  return {
    top: down(middle),
    left: `calc(${bendAt(middle).toFixed(2)}% - ${pebbleSize(minutes).width / 2}px)`,
    height: `max(24px, ${minutes / 60} * var(--hour) - 2px)`,
  }
}

function Stone({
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
  const active = planner.timerTask?.id === task.id
  return (
    <li
      className={styles.stone}
      style={{ ...place(task.start, task.minutes), "--index": index } as CSSProperties}
      data-held={drag.task?.id === task.id ? "" : undefined}
      data-short={task.minutes < 30 ? "" : undefined}
      data-roomy={task.minutes > 30 ? "" : undefined}
      data-done={task.done ? "" : undefined}
      onPointerDown={(event) => drag.grab(event, task)}
    >
      <button
        type="button"
        data-task={task.id}
        data-active={active ? "" : undefined}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => planner.select(task.id)}
      >
        <span
          className={styles.grip}
          data-grip=""
          onPointerDown={(event) => {
            event.stopPropagation()
            drag.grab(event, task)
          }}
        >
          <Pebble id={task.id} category={task.category} minutes={task.minutes} done={task.done} />
        </span>
        <span className={styles.tag}>
          <strong>{task.title}</strong>
          <span aria-hidden="true">
            {active && task.minutes >= 30
              ? `${span(task.start, task.minutes)}, in the jar`
              : span(task.start, task.minutes)}
          </span>
        </span>
        <span className="unseen">
          , {categoryName(task.category)}, {spokenSpan(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
    </li>
  )
}

/** What can be done with the pebble in hand: the selected one, or the one being set down. */
function Hand({ planner }: { readonly planner: Planner }) {
  const { selected: task, preview, previewTask, conflict, timer } = planner
  if (preview?.via === "keys" && previewTask !== undefined)
    return (
      <fieldset className={styles.hand} aria-label="Set the pebble down">
        <div className={styles.handName}>
          <p>
            <strong>{previewTask.title}</strong>
            {conflict === undefined
              ? `${span(preview.start, previewTask.minutes)} is free`
              : `${span(preview.start, previewTask.minutes)}, taken by ${conflict.title}`}
          </p>
        </div>
        <div className={styles.handActions}>
          <button type="button" onClick={() => planner.nudge(-SLOT)}>
            <IconChevronUp size={16} stroke={2.5} aria-hidden="true" />
            Earlier
          </button>
          <button type="button" onClick={() => planner.nudge(SLOT)}>
            <IconChevronDown size={16} stroke={2.5} aria-hidden="true" />
            Later
          </button>
          <button type="button" onClick={planner.cancel}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.strong}
            disabled={conflict !== undefined}
            onClick={planner.confirm}
          >
            Set down
          </button>
        </div>
      </fieldset>
    )
  if (task === undefined)
    return (
      <div className={styles.hand}>
        <p className={styles.handEmpty}>Pick a pebble to focus on it, move it or change it.</p>
      </div>
    )
  const active = timer?.taskId === task.id
  return (
    <fieldset className={styles.hand} aria-label={`Actions for ${task.title}`}>
      <div className={styles.handName}>
        <p>
          <strong>{task.title}</strong>
          {task.start === null
            ? `${duration(task.minutes)}, on the pile`
            : `${span(task.start, task.minutes)}, ${duration(task.minutes)}`}
          <span className="unseen"> ({spokenDuration(task.minutes)})</span>
        </p>
        <Tip
          label="Edit"
          className={styles.round}
          popup={styles.tip}
          onClick={() => planner.edit(task.id)}
        >
          <IconPencil size={18} stroke={2} aria-hidden="true" />
        </Tip>
        <Tip
          label="Remove"
          className={styles.round}
          popup={styles.tip}
          onClick={() => planner.remove(task.id)}
        >
          <IconTrash size={18} stroke={2} aria-hidden="true" />
        </Tip>
      </div>
      <div className={styles.handActions}>
        <button type="button" disabled={task.done || active} onClick={() => planner.start(task.id)}>
          Focus
        </button>
        <button type="button" onClick={() => planner.toggleDone(task.id)}>
          {task.done ? "Not done" : "Done"}
        </button>
        <button type="button" onClick={() => planner.beginPlacing(task.id)}>
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button
          type="button"
          disabled={task.start === null}
          onClick={() => planner.unschedule(task.id)}
        >
          To pile
        </button>
      </div>
    </fieldset>
  )
}
