"use client"

import { IconCheck } from "@tabler/icons-react"
import type { ComponentProps } from "react"

import { ActionContext, type TaskAction } from "../../tide/actions"
import { categoryName, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { type Scheduled, scheduled, type TideState } from "../../tide/state"
import { clock, span } from "../../tide/time"
import type { Placer } from "../../tide/use-placing"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START + index * 60,
)
const QUARTERS = [0, 1, 2, 3] as const

interface Run {
  readonly start: number
  readonly row: number
  readonly column: number
  readonly slots: number
}

/** The runs of slots a stretch of time takes: one for each hour it touches. */
export const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  for (let from = start; from < start + minutes;) {
    const hourEnd = Math.floor(from / 60) * 60 + 60
    const to = Math.min(hourEnd, start + minutes)
    runs.push({
      start: from,
      row: Math.floor((from - DAY_START) / 60) + 1,
      column: (from % 60) / STEP + 1,
      slots: (to - from) / STEP,
    })
    from = to
  }
  return runs
}

/** The minute a point of the card lies in, from the box of its cells. */
export const minuteOnCard = (box: DOMRect, x: number, y: number) => {
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
  const row = Math.min(HOURS.length - 1, Math.floor(((y - box.top) / box.height) * HOURS.length))
  const quarter = Math.min(3, Math.floor(((x - box.left) / box.width) * 4))
  return DAY_START + row * 60 + quarter * STEP
}

/** How much of a slot the focus has punched, in fifths: it moves in steps, never smoothly. */
const punched = (task: Pick<Task, "focused">, slot: number) =>
  Math.floor(Math.max(0, Math.min(1, task.focused / 60 / STEP - slot)) * 5) / 5

/** The day as a card: an hour is a row, a quarter of it a column. */
export function Card({
  state,
  placer,
  cells,
  selected,
  actionsOf,
  onSelect,
}: {
  readonly state: TideState
  readonly placer: Placer
  readonly cells: React.RefObject<HTMLOListElement | null>
  readonly selected: string | undefined
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
  readonly onSelect: (id: string) => void
}) {
  const now = Math.min(state.now / 60, DAY_END - 1)
  const { current, task: placed } = placer
  return (
    <div className={styles.card}>
      <div className={styles.columns} aria-hidden="true">
        <span />
        {QUARTERS.map((quarter) => (
          <span key={quarter}>:{String(quarter * STEP).padStart(2, "0")}</span>
        ))}
      </div>
      <div className={styles.matrix}>
        <div className={styles.hours} aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} data-now={(now >= hour && now < hour + 60) || undefined}>
              {String(hour / 60).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div className={styles.body}>
          <div className={styles.blank} aria-hidden="true">
            {HOURS.flatMap((hour) =>
              QUARTERS.map((quarter) => (
                <i
                  key={hour + quarter}
                  onPointerDown={() => placer.moveTo(hour + quarter * STEP)}
                />
              )),
            )}
          </div>
          <ol className={styles.tasks} ref={cells} aria-label="Scheduled tasks">
            {scheduled(state.tasks).map((task) => (
              <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
                <Punched
                  task={task}
                  selected={task.id === selected}
                  running={
                    task.id === state.activeId ? (state.running ? "running" : "paused") : undefined
                  }
                  lifted={current?.id === task.id}
                  onPointerDown={placer.grab(task)}
                  onClick={() => onSelect(task.id)}
                />
              </ActionContext>
            ))}
          </ol>
          {current !== null && placed !== undefined && current.start !== null ? (
            <div className={styles.preview} aria-hidden="true" data-card-preview="">
              {runsOf(current.start, placed.minutes).map((run) => (
                <span
                  key={run.row}
                  data-clash={current.clash ?? undefined}
                  style={{ gridRow: run.row, gridColumn: `${run.column} / span ${run.slots}` }}
                />
              ))}
            </div>
          ) : null}
          <div className={styles.now} aria-hidden="true">
            <span
              style={{
                gridRow: Math.floor((now - DAY_START) / 60) + 1,
                gridColumn: Math.floor((now % 60) / STEP) + 1,
              }}
            >
              <i style={{ left: `${((now % STEP) / STEP) * 100}%` }} />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Punched({
  task,
  selected,
  running,
  lifted,
  ...props
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly running: string | undefined
  readonly lifted: boolean
} & ComponentProps<"li">) {
  const runs = runsOf(task.start, task.minutes)
  // The title goes once, into the longest run.
  const longest = runs.reduce((best, run) => (run.slots > best.slots ? run : best))
  return (
    <li
      {...props}
      className={styles.task}
      data-done={task.done || undefined}
      data-lifted={lifted || undefined}
      data-selected={selected || undefined}
    >
      {runs.map((run, index) => {
        const before = (run.start - task.start) / STEP
        return (
          <div
            key={`${run.start}`}
            className={styles.run}
            data-first={index === 0 || undefined}
            data-last={index === runs.length - 1 || undefined}
            data-single={run.slots === 1 || undefined}
            style={{ gridRow: run.row, gridColumn: `${run.column} / span ${run.slots}` }}
          >
            {run === longest ? (
              <button type="button" data-task={task.id} aria-pressed={selected}>
                {task.done ? (
                  <IconCheck size={14} stroke={4} aria-hidden="true" />
                ) : (
                  <Shape category={task.category} size={11} />
                )}
                <span className="sr-only">{categoryName(task.category)}: </span>
                <strong>{task.title}</strong>
                <span className="sr-only">
                  , number {task.number}, {span(task.start, task.minutes)}
                  {task.done ? ", done" : ""}
                  {running === undefined ? "" : `, ${running}`}
                </span>
                <small aria-hidden="true">{clock(task.start)}</small>
              </button>
            ) : null}
            <span className={styles.slots} aria-hidden="true">
              {Array.from({ length: run.slots }, (_, slot) => (
                <i key={slot} data-full={punched(task, before + slot) === 1 || undefined}>
                  <b style={{ transform: `scaleX(${punched(task, before + slot)})` }} />
                </i>
              ))}
            </span>
          </div>
        )
      })}
    </li>
  )
}
