"use client"

import { IconCheck } from "@tabler/icons-react"
import type { RefObject } from "react"

import type { Carrying } from "../../tide/carry"
import type { Category, Day, Task } from "../../tide/data"
import type { Tide } from "../../tide/planner"
import { clockText, DAY_START, HOURS, spanText, STEP } from "../../tide/time"

import styles from "./punch.module.css"

const QUARTERS = [0, 15, 30, 45] as const

const SLOTS: ReadonlyArray<number> = HOURS.flatMap((hour) =>
  QUARTERS.map((quarter) => hour * 60 + quarter),
)

/** The row and column of a quarter hour on the card, counted from 0. */
const cellOf = (minutes: number) => ({
  row: Math.floor((minutes - DAY_START) / 60),
  column: ((minutes - DAY_START) % 60) / STEP,
})

/** The slots of a task that are punched by focus: a slot is out once its quarter is focused. */
export const punchedSlots = (task: Task) => Math.floor(task.focused / 60 / STEP)

/** A category's shape: they differ in form, not in colour. */
export function Shape({ category }: { readonly category: Category }) {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" className={styles["shape"]} aria-hidden="true">
      {category === "deep" ? <path d="M7 1 L13 13 H1 Z" /> : null}
      {category === "people" ? <circle cx="7" cy="7" r="6" /> : null}
      {category === "admin" ? <rect x="1.5" y="1.5" width="11" height="11" /> : null}
      {category === "health" ? <path d="M5 1 H9 V5 H13 V9 H9 V13 H5 V9 H1 V5 H5 Z" /> : null}
      {category === "home" ? <path d="M7 0.5 L13.5 7 L7 13.5 L0.5 7 Z" /> : null}
    </svg>
  )
}

/** One task's run of slots, broken where the card goes on to the next row. */
const runsOf = (start: number, duration: number) => {
  const runs: Array<{ row: number; column: number; length: number; first: number }> = []
  for (let slot = 0; slot < duration / STEP; slot += 1) {
    const { row, column } = cellOf(start + slot * STEP)
    const last = runs.at(-1)
    if (last?.row === row) last.length += 1
    else runs.push({ row, column, length: 1, first: slot })
  }
  return runs
}

/** The part of the running slot that is through, in whole minutes, so it moves in steps. */
const minutesInto = (task: Task) => Math.floor(task.focused / 60) % STEP

function PunchedTask({
  task,
  tide,
  carrying,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly carrying: Carrying
}) {
  const start = task.start ?? DAY_START
  const punched = punchedSlots(task)
  const running = tide.running && tide.focus?.id === task.id
  return runsOf(start, task.duration).map((run, index) => {
    const slots = Array.from({ length: run.length }, (_, place) => {
      const slot = run.first + place
      const out = slot < punched
      return (
        <span
          key={slot}
          className={styles["slot"]}
          data-out={out || undefined}
          data-next={(running && slot === punched) || undefined}
        >
          {slot === punched && !out ? (
            <span style={{ width: `${(minutesInto(task) / STEP) * 100}%` }} />
          ) : null}
        </span>
      )
    })
    const shared = {
      style: {
        gridRow: run.row + 2,
        gridColumn: `${run.column + 2} / span ${run.length}`,
      },
      "data-held": carrying.carry?.task.id === task.id || undefined,
      "data-selected": tide.selected === task.id || undefined,
      "data-done": task.done || undefined,
    }
    return index === 0 ? (
      <button
        key={`${start}-${run.row}`}
        type="button"
        data-task={task.id}
        data-lands={task.id}
        className={styles["run"]}
        aria-pressed={tide.selected === task.id}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
        {...shared}
      >
        <span className={styles["runText"]}>
          <Shape category={task.category} />
          <span className={styles["runTitle"]}>{task.title}</span>
          {task.done ? <IconCheck size={16} stroke={3} aria-label="Done" /> : null}
        </span>
        <span className="visually-hidden">
          , {spanText(start, task.duration)}, {punched} of {task.duration / STEP} slots punched
        </span>
        <span className={styles["slots"]} aria-hidden="true">
          {slots}
        </span>
      </button>
    ) : (
      // The first run is the task's button; the rest of its slots only take the pointer.
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div
        key={`${start}-${run.row}`}
        className={styles["run"]}
        aria-hidden="true"
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
        {...shared}
      >
        <span className={styles["slots"]}>{slots}</span>
      </div>
    )
  })
}

/** The day as a card of quarter-hour slots: a row for each hour, a column for each quarter. */
export function DayCard({
  tide,
  carrying,
  matrixRef,
}: {
  readonly tide: Tide
  readonly carrying: Carrying
  readonly matrixRef: RefObject<HTMLDivElement | null>
}) {
  const spot = carrying.carry?.spot ?? null
  const now = cellOf(Math.floor(tide.now / STEP) * STEP)
  return (
    <div ref={matrixRef} className={styles["matrix"]}>
      <span className={styles["corner"]} />
      {QUARTERS.map((quarter, column) => (
        <span
          key={quarter}
          className={styles["quarter"]}
          style={{ gridColumn: column + 2 }}
          aria-hidden="true"
        >
          :{String(quarter).padStart(2, "0")}
        </span>
      ))}
      {HOURS.map((hour, row) => (
        <span
          key={hour}
          className={styles["hour"]}
          data-now={row === now.row || undefined}
          style={{ gridRow: row + 2 }}
          aria-hidden="true"
        >
          {String(hour).padStart(2, "0")}
        </span>
      ))}
      {SLOTS.map((slot) => {
        const { row, column } = cellOf(slot)
        return (
          <span
            key={slot}
            className={styles["cell"]}
            data-cell=""
            data-now={(row === now.row && column === now.column) || undefined}
            style={{ gridRow: row + 2, gridColumn: column + 2 }}
            aria-hidden="true"
          >
            <span className={styles["slot"]} />
          </span>
        )
      })}
      {tide.scheduled.map((task) => (
        <PunchedTask key={task.id} task={task} tide={tide} carrying={carrying} />
      ))}
      {spot === null || carrying.carry === null
        ? null
        : runsOf(spot.start, carrying.carry.task.duration).map((run, index) => (
            <span
              key={run.row}
              className={styles["landing"]}
              data-fits={spot.fits || undefined}
              style={{
                gridRow: run.row + 2,
                gridColumn: `${run.column + 2} / span ${run.length}`,
              }}
              aria-hidden="true"
            >
              {index === 0 && spot.fits ? clockText(spot.start) : null}
            </span>
          ))}
      <span
        className={styles["nowMark"]}
        style={{ gridRow: now.row + 2, gridColumn: now.column + 2 }}
        aria-hidden="true"
      />
    </div>
  )
}

/** A day of the week as a small card: planned slots inked, focused slots punched out. */
export function SmallCard({ day }: { readonly day: Day }) {
  return (
    <svg
      viewBox="0 0 88 180"
      preserveAspectRatio="none"
      className={styles["smallCard"]}
      aria-hidden="true"
    >
      {SLOTS.map((slot) => {
        const { row, column } = cellOf(slot)
        const task = day.tasks.find(
          ({ start, duration }) => start !== null && slot >= start && slot < start + duration,
        )
        const order = task === undefined ? 0 : (slot - (task.start ?? 0)) / STEP
        const out = task !== undefined && order < Math.round(task.focused / 60 / STEP)
        return (
          <rect
            key={slot}
            x={0.5 + column * 23.3}
            y={6 + row * 10}
            width={17}
            height={7}
            className={
              out ? styles["dotOut"] : task === undefined ? styles["dot"] : styles["dotPlanned"]
            }
          />
        )
      })}
    </svg>
  )
}
