import { IconCheck } from "@tabler/icons-react"
import type { ReactNode, RefObject } from "react"

import { CATEGORY_NAMES, type CategoryId, type Task } from "../../tide/data"
import type { Drag, useTaskDrag } from "../../tide/drag"
import { PlacingSurface } from "../../tide/parts"
import type { Placing } from "../../tide/placing"
import type { Tide } from "../../tide/store"
import { clock, DAY_START, HOURS, SLOT, spanInWords } from "../../tide/time"

import styles from "./vision.module.css"

/** How many slots an hour holds: the columns of the card. */
const COLUMNS = 60 / SLOT

/** The shape that marks a category. */
export const Shape = ({ category }: { readonly category: CategoryId }) => {
  const shapes: Record<CategoryId, ReactNode> = {
    deep: <rect x={2} y={2} width={12} height={12} />,
    admin: <path d="M2 6H14V10H2Z" />,
    people: <circle cx={8} cy={8} r={6.5} />,
    health: <path d="M6 1.5H10V6H14.5V10H10V14.5H6V10H1.5V6H6Z" />,
    home: <path d="M8 1.5L15 14H1Z" />,
  }
  return (
    <svg className={styles.shape} viewBox="0 0 16 16" aria-hidden="true">
      {shapes[category]}
    </svg>
  )
}

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** Which slot of the task the run begins with. */
  readonly first: number
}

/** The runs of slots a stretch of the day takes on the card, one for each hour it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const from = (start - DAY_START) / SLOT
  const to = from + minutes / SLOT
  const runs: Array<Run> = []
  for (let slot = from; slot < to;) {
    const row = Math.floor(slot / COLUMNS)
    const end = Math.min(to, (row + 1) * COLUMNS)
    runs.push({ row, column: slot % COLUMNS, slots: end - slot, first: slot - from })
    slot = end
  }
  return runs
}

/** The run with the most room for the title, the first of equals. */
const widest = (runs: ReadonlyArray<Run>) =>
  runs.reduce((best, run) => (run.slots > best.slots ? run : best))

const areaOf = ({ row, column, slots }: Run) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${slots}`,
})

/** The holes of a run: punched for each quarter of an hour already focused, the next one blinking. */
const Holes = ({
  run,
  punched,
  isRunning,
}: {
  readonly run: Run
  readonly punched: number
  readonly isRunning: boolean
}) => (
  <span className={styles.holes} aria-hidden="true">
    {Array.from({ length: run.slots }, (_, index) => {
      const slot = run.first + index
      const state = slot < punched ? "punched" : isRunning && slot === punched ? "next" : undefined
      return <span key={slot} className={styles.hole} data-state={state} />
    })}
  </span>
)

/** How many slots of a task have been focused through. */
export const punchedSlots = (task: Task) => Math.floor(task.focused / 60 / SLOT + 0.0001)

interface CardProps {
  readonly tide: Tide
  readonly drag: Drag | null
  readonly placing: Placing
  readonly card: RefObject<HTMLDivElement | null>
  readonly dragProps: ReturnType<typeof useTaskDrag>["dragProps"]
  readonly minuteAt: (point: { x: number; y: number }) => number | null
}

/** The day as a card of quarter-hour slots: each hour is a row, each quarter of it a column. */
export const Card = ({ tide, drag, placing, card, dragProps, minuteAt }: CardProps) => {
  const coming =
    drag !== null
      ? drag.start === null
        ? undefined
        : { task: drag.task, start: drag.start }
      : placing.task === undefined
        ? undefined
        : { task: placing.task, start: placing.start }
  const nowRow = Math.floor((tide.minute - DAY_START) / 60)
  return (
    <div className={styles.card}>
      <div className={styles.quarters} aria-hidden="true">
        <span />
        {[":00", ":15", ":30", ":45"].map((quarter) => (
          <span key={quarter}>{quarter}</span>
        ))}
      </div>
      <div ref={card} className={styles.slots}>
        {HOURS.map((hour, row) => (
          <span
            key={hour}
            className={styles.hour}
            style={{ gridRow: row + 1 }}
            data-now={row === nowRow || undefined}
            aria-hidden="true"
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}
        {HOURS.flatMap((hour, row) =>
          Array.from({ length: COLUMNS }, (_, column) => (
            <span
              key={`${hour}-${column}`}
              className={styles.cell}
              style={{ gridRow: row + 1, gridColumn: column + 2 }}
              aria-hidden="true"
            >
              <span className={styles.hole} />
            </span>
          )),
        )}
        <ol className={styles.tasks} aria-label="Tasks on the card">
          {tide.scheduled.map((task) => {
            const runs = runsOf(task.start ?? 0, task.minutes)
            const main = widest(runs)
            const isOnTimer = tide.focus?.taskId === task.id
            const punched = punchedSlots(task)
            const shared = {
              "data-single": runs.length === 1 && main.slots === 1 ? "" : undefined,
              "data-done": task.done || undefined,
              "data-selected": tide.selected?.id === task.id || undefined,
              "data-dragged": drag?.task.id === task.id || undefined,
              ...dragProps(task),
            }
            return (
              <li key={`${task.id}-${task.start}`}>
                {runs.map((run) => {
                  const holes = <Holes run={run} punched={punched} isRunning={isOnTimer} />
                  return run === main ? (
                    <button
                      key={run.row}
                      type="button"
                      className={styles.run}
                      data-task={task.id}
                      style={areaOf(run)}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                      {...shared}
                    >
                      <span className={styles.runTitle}>
                        <Shape category={task.category} />
                        <span>{task.title}</span>
                        {task.done ? <IconCheck aria-label="Done" size={16} stroke={3} /> : null}
                      </span>
                      <span className="sr-only">
                        , {spanInWords(task.start ?? 0, task.minutes)},{" "}
                        {CATEGORY_NAMES[task.category]}, {punched} of {task.minutes / SLOT} slots
                        punched
                      </span>
                      {holes}
                    </button>
                  ) : (
                    <button
                      key={run.row}
                      type="button"
                      className={styles.run}
                      style={areaOf(run)}
                      tabIndex={-1}
                      aria-hidden="true"
                      onClick={() => tide.select(task.id)}
                      {...shared}
                    >
                      {holes}
                    </button>
                  )
                })}
              </li>
            )
          })}
        </ol>
        {nowRow >= 0 ? (
          <span className={styles.nowRow} style={{ gridRow: nowRow + 1 }}>
            <span className="sr-only">Now {clock(tide.minute)}</span>
            <span
              className={styles.nowMark}
              style={{ left: `${((tide.minute % 60) / 60) * 100}%` }}
              aria-hidden="true"
            />
          </span>
        ) : null}
        <PlacingSurface
          placing={placing}
          className={styles.surface}
          minuteAt={(event) => minuteAt({ x: event.clientX, y: event.clientY }) ?? placing.start}
        />
        {coming === undefined
          ? null
          : runsOf(coming.start, coming.task.minutes).map((run, index) => (
              <span
                key={index}
                className={styles.coming}
                style={areaOf(run)}
                {...(index === 0 && drag === null
                  ? placing.sliderProps
                  : { "aria-hidden": true as const })}
              >
                {index === 0 ? clock(coming.start) : null}
              </span>
            ))}
      </div>
    </div>
  )
}
