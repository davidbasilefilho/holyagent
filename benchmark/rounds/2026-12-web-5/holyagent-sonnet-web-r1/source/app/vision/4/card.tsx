"use client"

import type { CSSProperties, MouseEvent, RefObject } from "react"

import {
  categoryName,
  clockText,
  conflictAt,
  DAY_LENGTH,
  DAY_START,
  isScheduled,
  scheduledTasks,
  type ScheduledTask,
  SLOT,
  spanText,
  type Task,
} from "../../tide/model"
import type { TaskDrag } from "../../tide/use-task-drag"
import type { Tide } from "../../tide/use-tide"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const ROWS = DAY_LENGTH / 60
const HOURS = Array.from({ length: ROWS }, (_, index) => DAY_START + index * 60)
const QUARTERS = [0, 1, 2, 3] as const

/** A run of slots within one hour: its row, the quarter it starts at and how many it takes. */
export interface Run {
  readonly row: number
  readonly column: number
  readonly span: number
  /** How many slots of the task come before this run. */
  readonly before: number
}

/** Breaks a span of the day into one run of slots per hour. */
export const runsOf = (start: number, minutes: number) => {
  const first = (start - DAY_START) / SLOT
  const count = minutes / SLOT
  const runs: Array<Run> = []
  let slot = first
  while (slot < first + count) {
    const column = slot % 4
    const span = Math.min(4 - column, first + count - slot)
    runs.push({ row: Math.floor(slot / 4), column, span, before: slot - first })
    slot += span
  }
  return runs
}

const placeOf = ({ row, column, span }: Run): CSSProperties => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${span}`,
})

/** The punch marks of a run: full for a slot that was focused, growing by the minute in the next. */
const Marks = ({ task, run }: { readonly task: Task; readonly run: Run }) => {
  const punched = Math.floor(task.focused / 60) / SLOT - run.before
  return (
    <span
      className={styles.marks}
      style={{ "--span": run.span } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: run.span }, (_, index) => {
        const share = task.done ? 1 : Math.min(1, Math.max(0, punched - index))
        return (
          <span key={index} className={styles.mark} data-punched={share === 1 || undefined}>
            <span style={{ width: `${share * 100}%` }} />
          </span>
        )
      })}
    </span>
  )
}

interface CardProps {
  readonly tide: Tide
  readonly drag: TaskDrag["drag"]
  readonly begin: TaskDrag["begin"]
  readonly matrix: RefObject<HTMLDivElement | null>
}

const Block = ({
  task,
  tide,
  begin,
  lifted,
}: {
  readonly task: ScheduledTask
  readonly tide: Tide
  readonly begin: TaskDrag["begin"]
  readonly lifted: boolean
}) => {
  const runs = runsOf(task.start, task.minutes)
  const longest = Math.max(...runs.map((run) => run.span))
  const named = runs.findIndex((run) => run.span === longest)
  const pick = () => tide.select(tide.selectedId === task.id ? null : task.id)
  const state = {
    "data-first": undefined as true | undefined,
    "data-selected": tide.selectedId === task.id || undefined,
    "data-running": (tide.running && tide.timed?.id === task.id) || undefined,
    "data-lifted": lifted || undefined,
    "data-done": task.done || undefined,
  }
  return (
    <li className={styles.contents}>
      {runs.map((run, index) => {
        const edges = {
          ...state,
          "data-first": index === 0 || undefined,
          "data-last": index === runs.length - 1 || undefined,
        }
        return index === named ? (
          <button
            key={run.row}
            type="button"
            className={styles.run}
            style={placeOf(run)}
            data-task-block={task.id}
            aria-pressed={tide.selectedId === task.id}
            onPointerDown={(event) => begin(event, task)}
            onClick={pick}
            {...edges}
          >
            <span className={styles.runName}>
              <span className={styles.runNumber}>{task.id}</span>
              <Shape category={task.category} size={11} />
              <span>{task.title}</span>
            </span>
            <span className="visually-hidden">
              {spanText(task.start, task.minutes)}, {categoryName(task.category)}
              {task.done ? ", done" : ""}
            </span>
            <Marks task={task} run={run} />
          </button>
        ) : (
          // The rest of the block answers a pointer too; the keyboard has the button above.
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
          <div
            key={run.row}
            className={styles.run}
            style={placeOf(run)}
            onPointerDown={(event) => begin(event, task)}
            onClick={pick}
            {...edges}
          >
            <Marks task={task} run={run} />
          </div>
        )
      })}
    </li>
  )
}

/** The day as a card: a row for each hour, a column for each quarter of it. */
export const Card = ({ tide, drag, begin, matrix }: CardProps) => {
  const { placing, placingTask, selected } = tide
  const target = drag?.target?.kind === "slot" ? drag.target : null
  const ghost =
    drag !== null && target !== null
      ? { start: target.start, minutes: drag.task.minutes, blocked: target.blocker !== undefined }
      : placing !== null && placingTask !== undefined
        ? {
            start: placing.start,
            minutes: placingTask.minutes,
            blocked:
              conflictAt(tide.tasks, placingTask.id, placing.start, placingTask.minutes) !==
              undefined,
          }
        : null
  const lifted = drag?.task.id ?? placing?.taskId
  const armed = selected !== undefined && !isScheduled(selected)
  const nowRow = Math.floor((tide.now - DAY_START) / 60)

  const punchAt = (event: MouseEvent<HTMLElement>) => {
    const slot = (event.target as HTMLElement).dataset["slot"]
    if (slot !== undefined && armed) tide.schedule(selected.id, Number(slot))
  }

  return (
    // Pressing an empty slot sets the selected task there: a shortcut for a pointer. The keyboard
    // places it with the panel beside the card.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div ref={matrix} className={styles.matrix} data-armed={armed || undefined} onClick={punchAt}>
      <span className={styles.corner} aria-hidden="true" />
      {QUARTERS.map((quarter) => (
        <span
          key={quarter}
          className={styles.quarter}
          style={{ gridRow: 1, gridColumn: quarter + 2 }}
          aria-hidden="true"
        >
          :{String(quarter * SLOT).padStart(2, "0")}
        </span>
      ))}
      {HOURS.map((hour, row) => (
        <span
          key={hour}
          className={styles.hour}
          data-now={row === nowRow || undefined}
          style={{ gridRow: row + 2, gridColumn: 1 }}
          aria-hidden="true"
        >
          {row === nowRow ? clockText(tide.now) : clockText(hour)}
        </span>
      ))}
      {HOURS.flatMap((hour, row) =>
        QUARTERS.map((quarter) => (
          <span
            key={`${hour}-${quarter}`}
            className={styles.slot}
            data-slot={hour + quarter * SLOT}
            style={{ gridRow: row + 2, gridColumn: quarter + 2 }}
            aria-hidden="true"
          />
        )),
      )}
      <ol className={styles.contents} aria-label="Tasks on the card">
        {scheduledTasks(tide.tasks).map((task) => (
          <Block
            key={`${task.id}-${task.start}`}
            task={task}
            tide={tide}
            begin={begin}
            lifted={lifted === task.id}
          />
        ))}
      </ol>
      {ghost === null
        ? null
        : runsOf(ghost.start, ghost.minutes).map((run, index, runs) => (
            <span
              key={run.row}
              className={styles.ghost}
              style={placeOf(run)}
              data-blocked={ghost.blocked || undefined}
              data-first={index === 0 || undefined}
              data-last={index === runs.length - 1 || undefined}
              data-slot-preview={index === 0 ? "" : undefined}
              aria-hidden="true"
            />
          ))}
      <span
        className={styles.nowLine}
        style={
          {
            gridRow: nowRow + 2,
            gridColumn: "2 / span 4",
            "--at": `${((tide.now % 60) / 60) * 100}%`,
          } as CSSProperties
        }
        aria-hidden="true"
      />
    </div>
  )
}
