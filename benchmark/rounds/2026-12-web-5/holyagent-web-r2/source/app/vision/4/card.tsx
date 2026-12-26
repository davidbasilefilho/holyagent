"use client"

import type { PointerEvent, Ref } from "react"

import { DAY_END, DAY_START, SLOT, type Task } from "../../lib/data"
import { clock, clockOfSeconds, span } from "../../lib/format"
import type { Target } from "../../lib/placement"
import type { Planner, Scheduled } from "../../lib/planner"
import { Shape } from "./shape"

import styles from "./punch.module.css"

export const HOURS = (DAY_END - DAY_START) / 60
const COLUMNS = 60 / SLOT

/** The slots of a run that share a row of the card. */
interface Segment {
  readonly row: number
  readonly column: number
  readonly slots: ReadonlyArray<number>
}

/** Splits a run of slots into its rows: a task that crosses the hour goes on in the next one. */
const segmentsOf = (start: number, duration: number) => {
  const segments: Array<Segment> = []
  const first = (start - DAY_START) / SLOT
  const count = duration / SLOT
  for (let slot = 0; slot < count;) {
    const row = Math.floor((first + slot) / COLUMNS)
    const column = (first + slot) % COLUMNS
    const length = Math.min(COLUMNS - column, count - slot)
    const from = slot
    segments.push({ row, column, slots: Array.from({ length }, (_, index) => from + index) })
    slot += length
  }
  return segments
}

const areaOf = ({ row, column, slots }: Segment) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${slots.length}`,
})

/** How many whole slots of a task have been punched. */
export const punchedOf = (task: Task) => Math.floor(task.focused / (SLOT * 60))

interface Props {
  readonly body: Ref<HTMLDivElement>
  readonly planner: Planner
  readonly selected: string | null
  readonly target: Target | null
  readonly held: Task | undefined
  readonly onGrab: (event: PointerEvent<Element>, task: Task) => void
  readonly onSelect: (id: string) => void
}

/** The day as a matrix: a row for each hour, a column for each quarter of it. */
export function Card({ body, planner, selected, target, held, onGrab, onSelect }: Props) {
  const running = planner.focus?.running === true ? planner.focus.task.id : null
  const minutes = planner.now / 60 - DAY_START

  const slotsOf = (task: Scheduled, segment: Segment) => (
    <span className={styles["slots"]} aria-hidden="true">
      {segment.slots.map((slot) => (
        <i
          key={slot}
          data-punched={slot < punchedOf(task) || undefined}
          data-punching={(running === task.id && slot === punchedOf(task)) || undefined}
        />
      ))}
    </span>
  )

  return (
    <div className={styles["card"]}>
      <div className={styles["cardHead"]} aria-hidden="true">
        <span />
        {Array.from({ length: COLUMNS }, (_, index) => (
          <span key={index}>:{String(index * SLOT).padStart(2, "0")}</span>
        ))}
      </div>
      <div className={styles["cardBody"]} ref={body}>
        {Array.from({ length: HOURS }, (_, row) => (
          <span
            key={`hour-${row}`}
            className={styles["hour"]}
            style={{ gridRow: row + 1 }}
            data-now={Math.floor(minutes / 60) === row || undefined}
            aria-hidden="true"
          >
            {clock(DAY_START + row * 60).slice(0, 2)}
          </span>
        ))}
        {Array.from({ length: HOURS * COLUMNS }, (_, index) => (
          <i
            key={`cell-${index}`}
            className={styles["cell"]}
            style={{
              gridRow: Math.floor(index / COLUMNS) + 1,
              gridColumn: (index % COLUMNS) + 2,
            }}
            aria-hidden="true"
          />
        ))}
        <ol className={styles["runs"]}>
          {planner.scheduled.map((task) => {
            const [first, ...others] = segmentsOf(task.start, task.duration)
            if (first === undefined) return null
            const state = {
              "data-done": task.done || undefined,
              "data-selected": selected === task.id || undefined,
              "data-lifted": target?.id === task.id || undefined,
            }
            return (
              <li key={task.id}>
                <button
                  type="button"
                  className={styles["run"]}
                  style={areaOf(first)}
                  data-task={task.id}
                  data-main=""
                  data-single={first.slots.length === 1 || undefined}
                  {...state}
                  aria-pressed={selected === task.id}
                  onPointerDown={(event) => onGrab(event, task)}
                  onClick={() => onSelect(task.id)}
                >
                  <span className={styles["runName"]}>
                    <Shape category={task.category} />
                    {task.title}
                  </span>
                  <span className={styles["hidden"]}>
                    {span(task.start, task.duration)}, {punchedOf(task)} of {task.duration / SLOT}{" "}
                    slots punched{task.done ? ", done" : ""}
                  </span>
                  {slotsOf(task, first)}
                </button>
                {others.map((segment) => (
                  <div
                    key={segment.row}
                    className={styles["run"]}
                    style={areaOf(segment)}
                    {...state}
                    aria-hidden="true"
                    onPointerDown={(event) => onGrab(event, task)}
                    onClick={() => onSelect(task.id)}
                  >
                    {slotsOf(task, segment)}
                  </div>
                ))}
              </li>
            )
          })}
        </ol>
        {held !== undefined &&
          target !== null &&
          target.start !== null &&
          segmentsOf(target.start, held.duration).map((segment, index) => (
            <div
              key={segment.row}
              className={styles["landing"]}
              style={areaOf(segment)}
              data-preview={index === 0 ? "" : undefined}
              data-blocked={target.blocked === undefined ? undefined : ""}
              aria-hidden="true"
            >
              {index === 0 && (
                <span>{target.blocked === undefined ? clock(target.start ?? 0) : "Taken"}</span>
              )}
            </div>
          ))}
        {minutes < DAY_END - DAY_START && (
          <div
            className={styles["now"]}
            style={{ gridRow: Math.floor(minutes / 60) + 1 }}
            data-running={running === null ? undefined : ""}
          >
            <i style={{ left: `${((minutes % 60) / 60) * 100}%` }} />
            <span className={styles["hidden"]}>Now {clockOfSeconds(planner.now)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
