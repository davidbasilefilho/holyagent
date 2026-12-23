"use client"

import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties, Ref } from "react"

import { DAY_START, STEP, type Task } from "../../tide/data"
import type { Placement } from "../../tide/placement"
import type { Tide } from "../../tide/store"
import { clockTime, span } from "../../tide/time"
import { Shape } from "./shape"
import { COLUMNS, ROWS, type Run, runsOf, widest } from "./slots"

import styles from "./card.module.css"

const placeRun = (run: Run) =>
  ({ "--at-row": run.row, "--column": run.column, "--slots": run.slots }) as CSSProperties

interface CardProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly ref: Ref<HTMLDivElement>
}

/** The day as a card: a row for each hour, a column for each quarter, a task a run of slots. */
export function Card({ tide, placement, ref }: CardProps) {
  const { draft } = placement
  const now = tide.now - DAY_START
  return (
    <section className={styles["card"]} aria-labelledby="punch-card">
      <h2 id="punch-card" className={styles["spoken"]}>
        Today&apos;s card
      </h2>
      <div className={styles["quarters"]} aria-hidden="true">
        <span />
        {Array.from({ length: COLUMNS }, (_, column) => (
          <span key={column}>:{String(column * STEP).padStart(2, "0")}</span>
        ))}
      </div>
      <div className={styles["body"]}>
        <div className={styles["hours"]} aria-hidden="true">
          {Array.from({ length: ROWS }, (_, row) => (
            <span key={row} data-now={Math.floor(now / 60) === row ? "" : undefined}>
              {String(row + DAY_START / 60).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div ref={ref} className={styles["matrix"]}>
          <div className={styles["cells"]} aria-hidden="true">
            {Array.from({ length: ROWS * COLUMNS }, (_, cell) => (
              <i key={cell} />
            ))}
          </div>
          <ol aria-label="Scheduled tasks">
            {tide.scheduled.map((task) => (
              <Job key={task.id} task={task} tide={tide} placement={placement} />
            ))}
          </ol>
          {draft === null || draft.start === null
            ? null
            : runsOf(draft.start, draft.task.duration).map((run) => (
                <span
                  key={run.row}
                  className={styles["draft"]}
                  style={placeRun(run)}
                  data-taken={draft.conflict === null ? undefined : ""}
                  aria-hidden="true"
                >
                  {run.before === 0 ? clockTime(draft.start ?? 0) : ""}
                </span>
              ))}
          <i
            className={styles["now"]}
            style={
              { "--at-row": Math.floor(now / 60), "--column": (now % 60) / STEP } as CSSProperties
            }
            aria-hidden="true"
          />
        </div>
      </div>
    </section>
  )
}

interface JobProps {
  readonly task: Task
  readonly tide: Tide
  readonly placement: Placement
}

/** A scheduled task: its runs of yellow slots, with a hole punched for each quarter focused. */
function Job({ task, tide, placement }: JobProps) {
  const start = task.start ?? DAY_START
  const runs = runsOf(start, task.duration)
  const main = widest(runs)
  const minutes = tide.focusedOn(task) / 60
  const chosen = tide.selected?.id === task.id
  return (
    <li
      data-selected={chosen ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-moving={placement.draft?.task.id === task.id ? "" : undefined}
      onPointerDown={(event) => placement.carry(event, task)}
      onPointerUp={() => (placement.draft === null ? tide.select(task.id) : undefined)}
    >
      {runs.map((run) => {
        const holes = Array.from({ length: run.slots }, (_, index) => {
          const spent = Math.min(STEP, Math.max(0, minutes - (run.before + index) * STEP))
          return (
            <i
              key={index}
              data-out={spent >= STEP ? "" : undefined}
              style={{ "--spent": Math.floor(spent) / STEP } as CSSProperties}
            />
          )
        })
        return run === main ? (
          <button
            key={`${start}-${run.row}`}
            type="button"
            className={styles["run"]}
            style={placeRun(run)}
            data-lift={task.id}
            aria-pressed={chosen}
            aria-label={`${task.title}, ${span(start, task.duration)}${task.done ? ", done" : ""}`}
            title={run.slots === 1 ? task.title : undefined}
            onClick={() => tide.select(task.id)}
          >
            <span className={styles["name"]}>
              {task.done ? (
                <IconCheck aria-hidden="true" size={16} stroke={4} />
              ) : (
                <Shape category={task.category} />
              )}
              <strong>{task.title}</strong>
            </span>
            <span className={styles["holes"]}>{holes}</span>
          </button>
        ) : (
          <span
            key={`${start}-${run.row}`}
            className={styles["run"]}
            style={placeRun(run)}
            aria-hidden="true"
          >
            <span className={styles["holes"]}>{holes}</span>
          </span>
        )
      })}
    </li>
  )
}
