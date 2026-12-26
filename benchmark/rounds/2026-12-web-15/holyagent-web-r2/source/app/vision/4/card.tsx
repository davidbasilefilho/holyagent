import type { CSSProperties, PointerEvent, RefObject } from "react"

import { CATEGORY_NAMES, DAY_START, HOURS, SLOT, type Task } from "../../tide/data"
import { clockTime, spanOf } from "../../tide/format"
import { byStart, type Planner, type PlannerState } from "../../tide/planner"
import { Shape } from "./shape"

import base from "../../tide/base.module.css"
import styles from "./punch.module.css"

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** The first slot of this stretch, counted from the start of the task. */
  readonly first: number
}

/** The stretches of slots a task takes on the card, one for each hour it touches. */
export const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const from = (start - DAY_START) / SLOT
  const to = from + minutes / SLOT
  const rows = Array.from(
    { length: Math.ceil(to / 4) - Math.floor(from / 4) },
    (_, index) => Math.floor(from / 4) + index,
  )
  return rows.map((row) => {
    const begin = Math.max(from, row * 4)
    return {
      row,
      column: begin - row * 4,
      slots: Math.min(to, row * 4 + 4) - begin,
      first: begin - from,
    }
  })
}

const at = ({ row, column, slots }: Run) =>
  ({ gridRow: row + 1, gridColumn: `${column + 1} / span ${slots}` }) as CSSProperties

/** A slot of a task: punched when its quarter is over, and cut in five short bites on the way. */
export const Hole = ({ focused, index }: { readonly focused: number; readonly index: number }) => {
  const share = Math.min(1, Math.max(0, focused / (SLOT * 60) - index))
  const bites = Math.floor(share * 5) / 5
  return (
    <span className={styles.hole} data-punched={share === 1 ? "" : undefined}>
      <span style={{ scale: `${bites} 1` }} />
    </span>
  )
}

/** The day as a matrix: an hour in each row, a quarter in each column, and tasks as filled runs. */
export const Card = ({
  planner,
  state,
  body,
  begin,
  draggedId,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly body: RefObject<HTMLDivElement | null>
  readonly begin: (event: PointerEvent<HTMLElement>, task: Task) => void
  readonly draggedId: string | undefined
}) => {
  const { preview, clock } = state
  const held = state.tasks.find((task) => task.id === preview?.id)
  const nowRow = Math.floor((clock - DAY_START) / 60)
  return (
    <div className={styles.card}>
      <div className={styles.quarters} aria-hidden="true">
        {[":00", ":15", ":30", ":45"].map((quarter) => (
          <span key={quarter}>{quarter}</span>
        ))}
      </div>
      <div className={styles.hours} aria-hidden="true">
        {HOURS.map((hour, row) => (
          <span key={hour} data-now={row === nowRow ? "" : undefined}>
            {String(hour).padStart(2, "0")}
          </span>
        ))}
      </div>
      <div ref={body} data-drop="" className={styles.body}>
        <div className={styles.blanks} aria-hidden="true">
          {HOURS.flatMap((hour) =>
            [0, 15, 30, 45].map((quarter) => <span key={`${hour}-${quarter}`} />),
          )}
        </div>
        <ol className={styles.tasks}>
          {byStart(state.tasks).map((task) => {
            const runs = runsOf(task.start, task.minutes)
            const widest = runs.reduce((best, entry) => (entry.slots > best.slots ? entry : best))
            return (
              <li
                key={task.id}
                data-done={task.done ? "" : undefined}
                data-lifted={draggedId === task.id ? "" : undefined}
                data-chosen={state.selected === task.id ? "" : undefined}
                data-live={state.timer?.taskId === task.id ? "" : undefined}
                onPointerDown={(event) => begin(event, task)}
              >
                {runs.map((entry) => (
                  <span
                    key={`${task.start}-${entry.row}`}
                    className={styles.run}
                    data-flip={entry === widest ? task.id : undefined}
                    data-joins={
                      [
                        entry.first > 0 ? "before" : "",
                        entry.first + entry.slots < task.minutes / SLOT ? "after" : "",
                      ]
                        .join(" ")
                        .trim() || undefined
                    }
                    style={at(entry)}
                  >
                    {entry === widest && (
                      <button
                        type="button"
                        data-task={task.id}
                        aria-pressed={state.selected === task.id}
                        onClick={() => planner.select(task.id)}
                      >
                        <Shape category={task.category} size={12} />
                        <span className={styles.runName}>{task.title}</span>
                        <span className={base.hidden}>
                          , {CATEGORY_NAMES[task.category]}, {spanOf(task.start, task.minutes)}
                          {task.done ? ", done" : ""}
                        </span>
                      </button>
                    )}
                    <span className={styles.holes} aria-hidden="true">
                      {Array.from({ length: entry.slots }, (_, index) => (
                        <Hole
                          key={entry.first + index}
                          index={entry.first + index}
                          focused={task.focused}
                        />
                      ))}
                    </span>
                  </span>
                ))}
              </li>
            )
          })}
        </ol>
        {preview !== null && held !== undefined && (
          <div
            className={styles.tasks}
            data-over=""
            data-clash={preview.clash === null ? undefined : ""}
            aria-hidden="true"
          >
            {runsOf(preview.start, held.minutes).map((entry, index) => (
              <span
                key={entry.row}
                data-preview={index === 0 ? "" : undefined}
                className={styles.landing}
                style={at(entry)}
              >
                {index === 0 && (
                  <span>
                    {clockTime(preview.start)}
                    {preview.clash === null ? "" : " taken"}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
        <span
          className={styles.now}
          style={{
            top: `${(nowRow / HOURS.length) * 100}%`,
            left: `${(((clock - DAY_START) % 60) / 60) * 100}%`,
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}
