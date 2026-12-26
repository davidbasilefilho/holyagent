"use client"

import type { CSSProperties } from "react"

import { categoryName, DAY_END, DAY_START, HOURS, STEP } from "../../tide/data"
import { clock, type Scheduled, span } from "../../tide/plan"
import type { Planner } from "../../tide/use-planner"
import type { Tide } from "../../tide/use-tide"
import { Shape } from "./shape"

import s from "./vision.module.css"

export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties

const SLOTS = (DAY_END - DAY_START) / STEP

interface Run {
  readonly row: number
  readonly column: number
  readonly length: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** The runs of slots a stretch of time takes, one for each row of the card it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = (start - DAY_START) / STEP
  const end = first + minutes / STEP
  for (let slot = first; slot < end;) {
    const length = Math.min(4 - (slot % 4), end - slot)
    runs.push({ row: Math.floor(slot / 4), column: slot % 4, length, before: slot - first })
    slot += length
  }
  return runs
}

const place = ({ row, column, length }: Run) =>
  vars({ "--hour": row, "--column": column, "--length": length })

/** Slots of a task punched out so far: a slot goes once its whole quarter of an hour is focused. */
export const punched = (focused: number) => Math.floor((focused + 0.5) / (STEP * 60))

export const Holes = ({
  count,
  from = 0,
  done,
  live = false,
}: {
  readonly count: number
  readonly from?: number
  readonly done: number
  readonly live?: boolean
}) => (
  <span className={s.holes} aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <i
        key={index}
        data-out={from + index < done || undefined}
        data-next={(live && from + index === done) || undefined}
      />
    ))}
  </span>
)

/** The time at a point of the screen, or null when it is off the card. */
export const slotAt = (x: number, y: number) => {
  const card = document.querySelector("[data-timeline]")?.getBoundingClientRect()
  // On a phone the card scrolls inside its frame, so only its visible part takes a task.
  const frame = document.querySelector("[data-scroller]")?.getBoundingClientRect()
  if (card === undefined || frame === undefined) return null
  if (x < card.left || x > card.right || y < card.top || y > card.bottom) return null
  if (y < frame.top || y > frame.bottom) return null
  const column = Math.min(3, Math.floor(((x - card.left) / card.width) * 4))
  const row = Math.min(17, Math.floor(((y - card.top) / card.height) * 18))
  return DAY_START + row * 60 + column * STEP
}

const Punched = ({
  task,
  tide,
  planner,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly planner: Planner
}) => {
  const runs = runsOf(task.start, task.minutes)
  // The name goes on the first of the longest runs, whole and once.
  const named = runs.reduce((best, run) => (run.length > best.length ? run : best))
  const live = tide.timer?.id === task.id
  const chosen = tide.selected?.id === task.id
  return (
    <li data-lifted={planner.preview?.task.id === task.id || undefined}>
      {runs.map((run) => {
        const holes = (
          <Holes count={run.length} from={run.before} done={punched(task.focused)} live={live} />
        )
        const shared = {
          className: s.run,
          style: place(run),
          "data-chosen": chosen || undefined,
          "data-live": live || undefined,
          "data-done": task.done || undefined,
          "data-first": run.before === 0 || undefined,
          "data-last": run.before + run.length === task.minutes / STEP || undefined,
          ...planner.grip(task),
        }
        return run === named ? (
          <button
            key={run.row}
            type="button"
            data-focus={task.id}
            data-flip={task.id}
            aria-pressed={chosen}
            onClick={() => tide.select(task.id)}
            {...shared}
          >
            <span className={s.name}>
              <Shape category={task.category} />
              <span>{task.title}</span>
              <span className="sr-only">
                , {span(task.start, task.minutes)}, {categoryName(task.category)}
                {task.done && ", done"}
              </span>
            </span>
            {holes}
          </button>
        ) : (
          <button
            key={run.row}
            type="button"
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
}

/** The day as a card: a row for each hour, a column for each quarter of it. */
export const Card = ({ tide, planner }: { readonly tide: Tide; readonly planner: Planner }) => {
  const { preview } = planner
  const row = Math.floor((tide.now - DAY_START) / 60)
  return (
    <div className={s.card}>
      <div className={s.quarters} aria-hidden="true">
        {["Hour", ":00", ":15", ":30", ":45"].map((quarter) => (
          <span key={quarter}>{quarter}</span>
        ))}
      </div>
      <div className={s.hours} aria-hidden="true">
        {HOURS.map((hour, index) => (
          <span key={hour} data-now={index === row || undefined}>
            {String(hour).padStart(2, "0")}
          </span>
        ))}
      </div>
      <div className={s.matrix} data-timeline>
        <div className={s.blank} aria-hidden="true">
          {Array.from({ length: SLOTS }, (_, index) => (
            <span key={index} data-slot={DAY_START + index * STEP}>
              <i />
            </span>
          ))}
        </div>
        <ol className={s.runs}>
          {tide.scheduled.map((task) => (
            <Punched key={task.id} task={task} tide={tide} planner={planner} />
          ))}
        </ol>
        {preview !== null &&
          runsOf(preview.start, preview.task.minutes).map((run, index) => (
            <div
              key={run.row}
              className={s.preview}
              data-preview={index === 0 || undefined}
              data-taken={preview.blocker !== undefined || undefined}
              style={place(run)}
            >
              {index === 0 && <span>{clock(preview.start)}</span>}
            </div>
          ))}
        <div
          className={s.now}
          aria-hidden="true"
          style={vars({ "--hour": row, "--minute": (tide.now % 60) / 60 })}
        />
      </div>
    </div>
  )
}
