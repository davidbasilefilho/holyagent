"use client"

import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, type Ref, type RefObject, useEffect } from "react"

import { type Category, categoryLabel, type Task } from "../../planner/data"
import type { useTaskDrag } from "../../planner/drag"
import { PlacingSlot } from "../../planner/parts"
import { TaskState, usePlanner } from "../../planner/planner"
import { DAY_END, formatSpan, QUARTER } from "../../planner/time"

import styles from "./punch.module.css"

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M1 1H11V11H1Z",
  admin: "M6 .5A5.5 5.5 0 1 1 6 11.5 5.5 5.5 0 1 1 6 .5Z",
  learning: "M6 .5 11.8 11.5H.2Z",
  health: "M4 .5H8V4H11.5V8H8V11.5H4V8H.5V4H4Z",
  home: "M6 0 12 6 6 12 0 6Z",
}

/** The shape that stands for a kind of task. */
export const mark = (category: Category) => (
  <svg className={styles["shape"]} viewBox="0 0 12 12" width={12} height={12} aria-hidden="true">
    <path d={SHAPES[category]} fill="currentColor" />
  </svg>
)

/** A run of slots in one row of the card. */
interface Run {
  readonly hour: number
  readonly column: number
  readonly slots: number
  /** How many slots of the task come before this run. */
  readonly before: number
}

const runsOf = (start: number, duration: number) => {
  const runs: Array<Run> = []
  const count = duration / QUARTER
  let before = 0
  while (before < count) {
    const at = start + before * QUARTER
    const column = (at % 60) / QUARTER
    const slots = Math.min(4 - column, count - before)
    runs.push({ hour: Math.floor(at / 60), column, slots, before })
    before += slots
  }
  return runs
}

const areaOf = ({ hour, column, slots }: Run, dayStart: number): CSSProperties => ({
  gridRow: hour - dayStart / 60 + 1,
  gridColumn: `${column + 2} / span ${slots}`,
})

/** How much of each slot is punched, in whole minutes, so the punch moves in hard steps. */
export const punched = (task: Task, slot: number) =>
  Math.min(QUARTER, Math.max(0, Math.floor(task.focused / 60) - slot * QUARTER)) / QUARTER

function Holes({ task, run }: { readonly task: Task; readonly run: Run }) {
  return (
    <span className={styles["holes"]} aria-hidden="true">
      {Array.from({ length: run.slots }, (_, index) => (
        <span key={index}>
          <span style={{ scale: `${punched(task, run.before + index)} 1` }} />
        </span>
      ))}
    </span>
  )
}

function Punched({
  task,
  onPointerDown,
  lifted,
}: {
  readonly task: Task & { readonly start: number }
  readonly onPointerDown: ReturnType<ReturnType<typeof useTaskDrag>["onPointerDown"]>
  readonly lifted: boolean
}) {
  const { dayStart, select, selectedId, timer, running } = usePlanner()
  const runs = runsOf(task.start, task.duration)
  const longest = Math.max(...runs.map(({ slots }) => slots))
  const main = runs.findIndex(({ slots }) => slots === longest)
  const state = {
    "data-done": task.done || undefined,
    "data-live": (running && timer?.taskId === task.id) || undefined,
    "data-chosen": selectedId === task.id || undefined,
    "data-lifted": lifted || undefined,
    "data-single": longest === 1 || undefined,
  }
  return (
    <li>
      {runs.map((run, index) => {
        const area = { ...areaOf(run, dayStart), "--before": run.before } as CSSProperties
        return index === main ? (
          <div
            key={run.hour}
            className={styles["run"]}
            style={area}
            data-task={task.id}
            onPointerDown={onPointerDown}
            {...state}
          >
            <button
              type="button"
              aria-pressed={selectedId === task.id}
              onClick={() => select(task.id)}
            >
              {task.done ? (
                <IconCheck size={14} stroke={4} aria-hidden="true" />
              ) : (
                mark(task.category)
              )}
              <span className={styles["runTitle"]}>{task.title}</span>
              <span className="sr-only">
                , {categoryLabel(task.category)}, {formatSpan(task.start, task.duration)}
              </span>
              <TaskState task={task} />
            </button>
            <Holes task={task} run={run} />
          </div>
        ) : (
          <div
            key={run.hour}
            className={styles["run"]}
            style={area}
            onPointerDown={onPointerDown}
            onPointerUp={() => select(task.id)}
            {...state}
          >
            <Holes task={task} run={run} />
          </div>
        )
      })}
    </li>
  )
}

interface Landing {
  readonly start: number
  readonly task: Task
  readonly blocker: Task | undefined
}

/** The card of the day: an hour in each row, a quarter in each column. */
export function DayCard({
  ref,
  scroller,
  taskDrag,
}: {
  readonly ref: Ref<HTMLDivElement>
  /** On a phone the card scrolls inside its frame, and opens on the present hour. */
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly taskDrag: ReturnType<typeof useTaskDrag>
}) {
  const { dayStart, minute, scheduled, placing } = usePlanner()
  const { drag } = taskDrag
  const hours = Array.from({ length: (DAY_END - dayStart) / 60 }, (_, i) => dayStart / 60 + i)
  const landing: Landing | null =
    drag?.start != null ? { start: drag.start, task: drag.task, blocker: drag.blocker } : placing
  const ghost = landing === null ? [] : runsOf(landing.start, landing.task.duration)
  const nowHour = Math.floor(minute / 60)

  useEffect(() => {
    const box = scroller.current
    if (box === null) return
    const row = box.scrollHeight / hours.length
    box.scrollTo({ top: (nowHour - dayStart / 60) * row - box.clientHeight * 0.4 })
    // The card opens on the present once, and then stays where the person left it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  return (
    <>
      <div className={styles["quarters"]} aria-hidden="true">
        <span />
        {[":00", ":15", ":30", ":45"].map((quarter) => (
          <span key={quarter}>{quarter}</span>
        ))}
      </div>
      <div className={styles["cardScroll"]} ref={scroller}>
        <div className={styles["matrix"]} style={{ "--rows": hours.length } as CSSProperties}>
          <div className={styles["layerGrid"]} aria-hidden="true">
            {hours.map((hour, row) => (
              <span
                key={hour}
                className={styles["hour"]}
                data-now={hour === nowHour || undefined}
                style={{ gridRow: row + 1 }}
              >
                {String(hour).padStart(2, "0")}
              </span>
            ))}
            {hours.flatMap((hour, row) =>
              [0, 1, 2, 3].map((column) => (
                <span
                  key={`${hour}-${column}`}
                  className={styles["cell"]}
                  style={{ gridRow: row + 1, gridColumn: column + 2 }}
                />
              )),
            )}
          </div>
          <ol className={styles["layerGrid"]} ref={ref as Ref<HTMLOListElement>}>
            {scheduled.map((task) => (
              <Punched
                key={`${task.id}-${task.start}-${task.duration}`}
                task={task}
                lifted={drag?.task.id === task.id}
                onPointerDown={taskDrag.onPointerDown(task)}
              />
            ))}
          </ol>
          <div className={styles["layerGrid"]} data-over="">
            {nowHour * 60 >= dayStart && (
              <span
                className={styles["now"]}
                aria-hidden="true"
                style={{
                  gridRow: nowHour - dayStart / 60 + 1,
                  gridColumn: "2 / -1",
                  left: `${((Math.floor(minute) % 60) / 60) * 100}%`,
                }}
              />
            )}
            {landing !== null &&
              ghost.map((run) => (
                <span
                  key={run.hour}
                  aria-hidden="true"
                  className={styles["ghost"]}
                  data-blocked={landing.blocker && ""}
                  style={areaOf(run, dayStart)}
                />
              ))}
            {placing !== null && ghost[0] !== undefined && (
              <PlacingSlot className={styles["placer"]} style={areaOf(ghost[0], dayStart)} />
            )}
          </div>
        </div>
      </div>
    </>
  )
}
