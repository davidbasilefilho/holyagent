"use client"

import { IconArrowBackUp } from "@tabler/icons-react"
import type { ReactNode, RefObject } from "react"

import {
  CATEGORY_NAMES,
  type CategoryId,
  DAY_MINUTES,
  DAY_START,
  HOURS,
  scheduledOf,
  SLOT,
  type Task,
  type WeekDay,
} from "../../tide/data"
import type { Tide } from "../../tide/store"
import { clock, span } from "../../tide/time"
import type { Mover } from "../../tide/use-move"

import s from "./punch.module.css"

const COLUMNS = 60 / SLOT
const ROWS = DAY_MINUTES / 60
const SLOTS: ReadonlyArray<number> = Array.from({ length: ROWS * COLUMNS }, (_, index) => index)
const slotOf = (minute: number) => (minute - DAY_START) / SLOT

/** The slots of a task that focus has punched out so far. */
export const punchedOf = (task: Task) =>
  Math.min(task.minutes / SLOT, Math.floor(task.focused / 60 / SLOT))

/** The shape that stands for a category, so nothing depends on colour. */
export const Shape = ({ category }: { readonly category: CategoryId }) => {
  const shapes: Readonly<Record<CategoryId, ReactNode>> = {
    work: <rect x="1" y="1" width="12" height="12" />,
    admin: <path d="M7 0 14 14H0Z" />,
    study: <circle cx="7" cy="7" r="6.5" />,
    health: <path d="M5 0h4v5h5v4H9v5H5V9H0V5h5Z" />,
    home: <path d="M7 0 14 7 7 14 0 7Z" />,
  }
  return (
    <svg className={s.shape} viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      {shapes[category]}
    </svg>
  )
}

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
}

/** The pieces of a stretch of the day, one for each row of the card it runs over. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const first = slotOf(start)
  const last = first + minutes / SLOT
  const rows = Array.from(
    { length: Math.ceil(last / COLUMNS) - Math.floor(first / COLUMNS) },
    (_, index) => Math.floor(first / COLUMNS) + index,
  )
  return rows.map((row) => {
    const from = Math.max(first, row * COLUMNS)
    const to = Math.min(last, (row + 1) * COLUMNS)
    return { row, column: from - row * COLUMNS, slots: to - from }
  })
}

const areaOf = ({ row, column, slots }: Run) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${slots}`,
})

const TaskRuns = ({
  tide,
  mover,
  task,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly task: Task
}) => {
  const start = task.start ?? 0
  const runs = runsOf(start, task.minutes)
  const [named, ...others] = runs.toSorted((a, b) => b.slots - a.slots)
  if (named === undefined) return null
  const selected = tide.selected?.id === task.id
  const state = {
    "data-selected": selected ? "" : undefined,
    "data-done": task.done ? "" : undefined,
  }
  return (
    <li className={s.runs}>
      <div
        className={s.run}
        style={{ ...areaOf(named), animationDelay: `${named.row * 18}ms` }}
        {...state}
        {...mover.taskProps(task)}
      >
        <button
          type="button"
          className={s.runName}
          aria-pressed={selected}
          title={task.title}
          onClick={() => tide.select(task.id)}
        >
          <Shape category={task.category} />
          <span className={s.runTitle}>{task.title}</span>
          <span className="sr-only">
            , {CATEGORY_NAMES[task.category]}, {span(start, task.minutes)}, {punchedOf(task)} of{" "}
            {task.minutes / SLOT} slots punched{task.done ? ", done" : ""}
          </span>
        </button>
      </div>
      {others.map((run) => (
        <div
          key={run.row}
          className={s.run}
          style={{ ...areaOf(run), animationDelay: `${run.row * 18}ms` }}
          aria-hidden="true"
          {...state}
          {...mover.taskProps(task)}
          onClick={() => tide.select(task.id)}
        />
      ))}
    </li>
  )
}

/** The card of the day: a row for each hour, a column for each quarter of it. */
export const Card = ({
  tide,
  mover,
  cardRef,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly cardRef: RefObject<HTMLDivElement | null>
}) => {
  const tasks = scheduledOf(tide.tasks)
  const { move } = mover
  const nowRow = Math.floor((tide.minute - DAY_START) / 60)
  const owner = (slot: number) =>
    tasks.find(
      (task) => slot >= slotOf(task.start) && slot < slotOf(task.start) + task.minutes / SLOT,
    )
  return (
    <div className={s.card}>
      <div className={s.quarters} aria-hidden="true">
        <span />
        <span>:00</span>
        <span>:15</span>
        <span>:30</span>
        <span>:45</span>
      </div>
      <div ref={cardRef} className={s.matrix}>
        {HOURS.slice(0, ROWS).map((hour, row) => (
          <span
            key={hour}
            className={s.hour}
            data-now={row === nowRow ? "" : undefined}
            style={{ gridRow: row + 1 }}
            aria-hidden="true"
          >
            {row === nowRow ? clock(tide.minute) : clock(hour * 60)}
          </span>
        ))}
        {SLOTS.map((slot) => {
          const task = owner(slot)
          const within = task === undefined ? 0 : slot - slotOf(task.start)
          const punched = task !== undefined && within < punchedOf(task)
          const part =
            task !== undefined && !punched && within === punchedOf(task)
              ? Math.floor((task.focused / 60) % SLOT) / SLOT
              : 0
          return (
            <span
              key={slot}
              className={s.slot}
              data-cell=""
              data-planned={task === undefined ? undefined : ""}
              data-punched={punched ? "" : undefined}
              style={{ gridRow: Math.floor(slot / COLUMNS) + 1, gridColumn: (slot % COLUMNS) + 2 }}
              aria-hidden="true"
            >
              <i>{part > 0 && <b style={{ transform: `scaleX(${part})` }} />}</i>
            </span>
          )
        })}
        {nowRow >= 0 && nowRow < ROWS && (
          <div className={s.now} style={{ gridRow: nowRow + 1 }} aria-hidden="true">
            <span style={{ left: `${((tide.minute % 60) / 60) * 100}%` }} />
          </div>
        )}
        <ol className={s.runs} aria-label="Tasks on the card">
          {tasks.map((task) => (
            <TaskRuns key={task.id} tide={tide} mover={mover} task={task} />
          ))}
        </ol>
        {move !== null &&
          move.start !== null &&
          runsOf(move.start, move.task.minutes).map((run, index) => (
            <div
              key={run.row}
              className={s.landing}
              data-preview=""
              data-clash={move.clash === null ? undefined : ""}
              style={areaOf(run)}
            >
              {index === 0 && (
                <span>
                  {move.clash === null ? clock(move.start ?? 0) : `${clock(move.start ?? 0)} taken`}
                </span>
              )}
            </div>
          ))}
      </div>
    </div>
  )
}

/** The card of a past day, small: what was planned, and the holes focus left in it. */
export const SmallCard = ({ day }: { readonly day: WeekDay }) => (
  <svg className={s.small} viewBox={`0 0 ${COLUMNS * 30} ${ROWS * 9}`} aria-hidden="true">
    {SLOTS.map((slot) => (
      <rect
        key={slot}
        className={s.smallSlot}
        x={(slot % COLUMNS) * 30 + 11}
        y={Math.floor(slot / COLUMNS) * 9 + 3}
        width="8"
        height="3"
      />
    ))}
    {scheduledOf(day.tasks).map((task) => {
      const first = slotOf(task.start)
      return Array.from({ length: task.minutes / SLOT }, (_, index) => {
        const x = ((first + index) % COLUMNS) * 30
        const y = Math.floor((first + index) / COLUMNS) * 9
        return (
          <g key={`${task.id}-${index}`}>
            <rect className={s.smallPlan} x={x} y={y} width="30" height="9" />
            {index < punchedOf(task) && (
              <rect
                className={s.smallHole}
                style={{ animationDelay: `${(first + index) * 6}ms` }}
                x={x + 7}
                y={y + 2}
                width="16"
                height="5"
              />
            )}
          </g>
        )
      })
    })}
  </svg>
)

/** The icon of sending a task back to the queue. */
export const QueueIcon = () => <IconArrowBackUp aria-hidden="true" size={20} stroke={2.5} />
