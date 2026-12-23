"use client"

import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties, RefObject } from "react"

import { categoryName } from "../../../tide/data"
import { placementProps, type Planner, type Task } from "../../../tide/planner"
import { clock, DAY_START, HOURS, SLOT, span, spokenSpan } from "../../../tide/time"
import type { useTaskDrag } from "../../../tide/use-task-drag"
import { Shape } from "./shape"

import styles from "./punch.module.css"

export const slotsOf = (minutes: number) => minutes / SLOT
export const punchedOf = (focused: number) => Math.floor(focused / SLOT + 1e-6)

interface Segment {
  readonly row: number
  readonly column: number
  readonly span: number
  /** Which slot of the task the segment starts with. */
  readonly index: number
}

/** The runs of slots a task takes, one for each hour it touches. */
const segmentsOf = (start: number, minutes: number): ReadonlyArray<Segment> => {
  const first = slotsOf(start - DAY_START)
  const count = slotsOf(minutes)
  const segments: Array<Segment> = []
  for (let index = 0; index < count;) {
    const column = (first + index) % 4
    const length = Math.min(4 - column, count - index)
    segments.push({ row: Math.floor((first + index) / 4), column, span: length, index })
    index += length
  }
  return segments
}

/** The widest run, which has the room for the name. */
const widest = (segments: ReadonlyArray<Segment>) =>
  segments.reduce((best, segment) => (segment.span > best.span ? segment : best))

const cell = ({ row, column, span: length }: Segment): CSSProperties => ({
  gridRow: row + 1,
  gridColumn: `${column + 1} / span ${length}`,
})

type Drag = ReturnType<typeof useTaskDrag>

/** The day as a card of quarter-hour slots: an hour is a row and a quarter of it a column. */
export function Card({
  planner,
  drag,
  slots,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly slots: RefObject<HTMLDivElement | null>
}) {
  const { now, preview, previewTask, conflict } = planner
  const hour = Math.floor(now / 60)
  return (
    <section className={styles.card} aria-labelledby="card-title">
      <h2 id="card-title" className="unseen" tabIndex={-1} data-fallback="">
        The card of the day
      </h2>
      <div className={styles.quarters} aria-hidden="true">
        <span>{clock(now)}</span>
        {[0, 15, 30, 45].map((minute) => (
          <span key={minute}>:{String(minute).padStart(2, "0")}</span>
        ))}
      </div>
      <div className={styles.matrix}>
        <div className={styles.hours} aria-hidden="true">
          {HOURS.map((value) => (
            <span key={value} data-now={value === hour ? "" : undefined}>
              {String(value).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div className={styles.slots} ref={slots}>
          {HOURS.map((value, row) =>
            [0, 1, 2, 3].map((column) => (
              <i
                key={`${value}-${column}`}
                className={styles.slot}
                style={{ gridRow: row + 1, gridColumn: column + 1 }}
              />
            )),
          )}
          <ol className={styles.tasks}>
            {planner.scheduled.map((task) => (
              <Run key={`${task.id}-${task.start}`} task={task} planner={planner} drag={drag} />
            ))}
          </ol>
          {preview === null || previewTask === undefined
            ? null
            : segmentsOf(preview.start, previewTask.minutes).map((segment, _, all) => (
                <div
                  key={segment.index}
                  className={styles.preview}
                  style={cell(segment)}
                  data-blocked={conflict === undefined ? undefined : ""}
                  {...(segment === widest(all) ? placementProps(planner) : { "aria-hidden": true })}
                >
                  {segment === widest(all) ? (
                    <span>
                      {conflict === undefined
                        ? span(preview.start, previewTask.minutes)
                        : `Taken by ${conflict.title}`}
                    </span>
                  ) : null}
                </div>
              ))}
          <i
            className={styles.now}
            style={{ gridRow: hour - DAY_START / 60 + 1, left: `${((now % 60) / 60) * 100}%` }}
          >
            <span className="unseen">Now {clock(now)}</span>
          </i>
        </div>
      </div>
    </section>
  )
}

function Run({
  task,
  planner,
  drag,
}: {
  readonly task: Task & { readonly start: number }
  readonly planner: Planner
  readonly drag: Drag
}) {
  const segments = segmentsOf(task.start, task.minutes)
  const main = widest(segments)
  const punched = task.done ? slotsOf(task.minutes) : punchedOf(task.focused)
  const selected = planner.selectedId === task.id
  const running = planner.timerTask?.id === task.id && planner.running
  const state = {
    "data-held": drag.task?.id === task.id ? "" : undefined,
    "data-selected": selected ? "" : undefined,
  }
  const holes = (segment: Segment) =>
    Array.from({ length: segment.span }, (_, offset) => {
      const index = segment.index + offset
      return (
        <i
          key={index}
          className={styles.hole}
          style={{ "--index": index } as CSSProperties}
          data-punched={index < punched ? "" : undefined}
          data-next={running && index === punched ? "" : undefined}
        />
      )
    })
  return (
    <li className={styles.run}>
      {segments.map((segment) =>
        segment === main ? (
          <button
            key={segment.index}
            type="button"
            className={styles.segment}
            style={cell(segment)}
            data-task={task.id}
            aria-pressed={selected}
            onPointerDown={(event) => drag.grab(event, task)}
            onClick={() => planner.select(task.id)}
            {...state}
          >
            <span className={styles.holes} aria-hidden="true">
              {holes(segment)}
            </span>
            <span className={styles.name}>
              {task.done ? (
                <IconCheck size={16} stroke={4} aria-hidden="true" />
              ) : (
                <Shape category={task.category} size={12} />
              )}
              <span>{task.title}</span>
            </span>
            <span className="unseen">
              , {categoryName(task.category)}, {spokenSpan(task.start, task.minutes)}, {punched} of{" "}
              {slotsOf(task.minutes)} slots punched{task.done ? ", done" : ""}
            </span>
          </button>
        ) : (
          <div
            key={segment.index}
            className={styles.segment}
            style={cell(segment)}
            aria-hidden="true"
            onPointerDown={(event) => drag.grab(event, task)}
            onPointerUp={() => planner.select(task.id)}
            {...state}
          >
            <span className={styles.holes}>{holes(segment)}</span>
          </div>
        ),
      )}
    </li>
  )
}
