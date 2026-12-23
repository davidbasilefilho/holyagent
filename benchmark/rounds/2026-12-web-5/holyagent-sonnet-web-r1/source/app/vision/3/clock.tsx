"use client"

import { Button } from "@base-ui/react/button"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import type { CSSProperties, RefObject } from "react"

import {
  clockText,
  conflictAt,
  DAY_END,
  DAY_START,
  HOURS,
  progressOf,
  remainingSeconds,
  scheduledTasks,
  spanText,
  timerText,
} from "../../tide/model"
import type { TaskDrag } from "../../tide/use-task-drag"
import type { Tide } from "../../tide/use-tide"
import { angleOf, arcPath, BAND, CENTRE, MARGIN, RING, sectorPath, SIZE } from "./geometry"

import styles from "./nocturne.module.css"

const INNER = RING - BAND / 2
const OUTER = RING + BAND / 2
/** The sliver kept free between two neighbouring arcs, in degrees. */
const GAP = 0.45

interface Reading {
  readonly key: string
  readonly label: string
  readonly value: string
  readonly note: string
  readonly alert?: boolean
}

/** What the middle of the ring says: the drag first, then the timer, the selection and the hour. */
const readingOf = (tide: Tide, drag: TaskDrag["drag"]): Reading => {
  if (drag !== null) {
    const { target, task } = drag
    if (target === null)
      return {
        key: "drag",
        label: task.title,
        value: `${task.minutes}`,
        note: "minutes. Let go over the ring.",
      }
    if (target.kind === "waiting")
      return { key: "drag", label: task.title, value: `${task.minutes}`, note: "Back to the list" }
    return {
      key: "drag",
      label: target.blocker === undefined ? "Would start at" : "Taken",
      value: clockText(target.start),
      note:
        target.blocker === undefined
          ? `and end at ${clockText(target.start + task.minutes)}`
          : `${target.blocker.title} is there`,
      alert: target.blocker !== undefined,
    }
  }
  const { placing, placingTask, timer, timed, selected, current, upcoming } = tide
  if (placing !== null && placingTask !== undefined) {
    const blocker = conflictAt(tide.tasks, placingTask.id, placing.start, placingTask.minutes)
    return {
      key: "place",
      label: blocker === undefined ? "Would start at" : "Taken",
      value: clockText(placing.start),
      note:
        blocker === undefined
          ? `and end at ${clockText(placing.start + placingTask.minutes)}`
          : `${blocker.title} is there`,
      alert: blocker !== undefined,
    }
  }
  if (timer !== null && timed !== undefined)
    return {
      key: "timer",
      label:
        timer.status === "running"
          ? "Time left"
          : timer.status === "paused"
            ? "Paused"
            : "Time is up",
      value: timerText(remainingSeconds(timed)),
      note: timed.title,
    }
  if (selected !== undefined)
    return {
      key: `task-${selected.id}`,
      label: selected.done ? "Done" : "Time left",
      value: timerText(remainingSeconds(selected)),
      note: selected.title,
    }
  return {
    key: "now",
    label: "Now",
    value: clockText(tide.now),
    note:
      current !== undefined
        ? current.title
        : upcoming !== undefined
          ? `${upcoming.title} at ${clockText(upcoming.start ?? 0)}`
          : "Nothing more today",
  }
}

interface ClockProps {
  readonly tide: Tide
  readonly drag: TaskDrag["drag"]
  readonly begin: TaskDrag["begin"]
  readonly face: RefObject<HTMLDivElement | null>
  /** How far the ring is turned, in degrees. */
  readonly turn: number
}

/** The ring of the day: arcs for tasks, a white tick for the present and the readout inside. */
export const Clock = ({ tide, drag, begin, face, turn }: ClockProps) => {
  const { placing, placingTask, timer, timed, focusTask } = tide
  const reading = readingOf(tide, drag)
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
  const scheduled = scheduledTasks(tide.tasks)
  const busy = drag !== null || placing !== null
  const status = timer !== null && timed?.id === focusTask?.id ? timer.status : null

  return (
    <div
      ref={face}
      className={styles.clock}
      data-running={tide.running || undefined}
      style={{ "--turn": `${turn}deg`, "--now": `${angleOf(tide.now)}deg` } as CSSProperties}
    >
      <svg
        viewBox={`${MARGIN} ${MARGIN} ${SIZE - 2 * MARGIN} ${SIZE - 2 * MARGIN}`}
        className={styles.face}
        aria-hidden="true"
      >
        <g className={styles.turning}>
          <path
            className={styles.track}
            d={arcPath(angleOf(DAY_START), angleOf(DAY_END), RING)}
            strokeWidth={BAND}
          />
          {HOURS.map((hour) => (
            <g key={hour} data-minor={hour % 3 !== 0 || undefined}>
              <line
                className={styles.mark}
                x1={CENTRE}
                x2={CENTRE}
                y1={CENTRE - INNER + 4}
                y2={CENTRE - INNER + 12}
                transform={`rotate(${angleOf(hour * 60)} ${CENTRE} ${CENTRE})`}
              />
              <text
                className={styles.hour}
                style={{ "--at": `${angleOf(hour * 60)}deg` } as CSSProperties}
              >
                {hour}
              </text>
            </g>
          ))}
          {tide.sessions.map((session) => (
            <path
              key={`${session.taskId}-${session.start}`}
              className={styles.session}
              d={arcPath(
                angleOf(session.start / 60),
                Math.max(angleOf(session.end / 60), angleOf(session.start / 60) + 0.1),
                OUTER + 9,
              )}
            />
          ))}
          {scheduled.map((task, index) => {
            const path = arcPath(
              angleOf(task.start) + GAP,
              angleOf(task.start + task.minutes) - GAP,
              RING,
            )
            return (
              <g
                key={`${task.id}-${task.start}-${task.minutes}`}
                className={styles.arc}
                data-category={task.category}
                data-lifted={lifted === task.id || undefined}
                data-selected={tide.selectedId === task.id || undefined}
                data-running={(tide.running && timed?.id === task.id) || undefined}
                data-done={task.done || undefined}
                style={{ "--order": index } as CSSProperties}
                onPointerDown={(event) => begin(event, task)}
                onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
              >
                <path className={styles.arcPlan} d={path} pathLength={1} strokeWidth={BAND} />
                <path
                  className={styles.arcDone}
                  d={path}
                  pathLength={1}
                  strokeWidth={BAND}
                  style={{ strokeDashoffset: 1 - (task.done ? 1 : progressOf(task)) }}
                />
              </g>
            )
          })}
          {ghost === null ? null : (
            <path
              className={styles.ghost}
              data-blocked={ghost.blocked || undefined}
              d={sectorPath(
                angleOf(ghost.start) + GAP,
                angleOf(ghost.start + ghost.minutes) - GAP,
                INNER - 5,
                OUTER + 5,
              )}
            />
          )}
          <g className={styles.hand}>
            <line
              className={styles.handArm}
              x1={CENTRE}
              x2={CENTRE}
              y1={CENTRE - 184}
              y2={CENTRE - OUTER - 14}
            />
            <circle className={styles.handTip} cx={CENTRE} cy={CENTRE - 184} r="6" />
            <line
              className={styles.tick}
              x1={CENTRE}
              x2={CENTRE}
              y1={CENTRE - INNER + 6}
              y2={CENTRE - OUTER - 6}
            />
          </g>
        </g>
      </svg>

      <ol className={styles.beads} aria-label="Tasks on the ring">
        {scheduled.map((task, index) => (
          <li key={task.id}>
            <button
              type="button"
              className={styles.bead}
              data-task-block={task.id}
              data-category={task.category}
              data-lifted={lifted === task.id || undefined}
              aria-pressed={tide.selectedId === task.id}
              aria-label={`${index + 1}: ${task.title}, ${spanText(task.start, task.minutes)}`}
              style={{ "--at": `${angleOf(task.start + task.minutes / 2)}deg` } as CSSProperties}
              onPointerDown={(event) => begin(event, task)}
              onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
            >
              {task.done ? <IconCheck size={16} stroke={2.5} aria-hidden="true" /> : index + 1}
            </button>
          </li>
        ))}
      </ol>

      <div className={styles.readout} data-alert={reading.alert === true || undefined}>
        <div key={reading.key} className={styles.reading}>
          <p className={styles.readLabel}>{reading.label}</p>
          <p className={styles.readValue} role={reading.key === "timer" ? "timer" : undefined}>
            {reading.value}
          </p>
          <p className={styles.readNote}>{reading.note}</p>
        </div>
        <div className={styles.readControls} data-hidden={busy || undefined}>
          {focusTask === undefined || busy ? null : status === "running" ? (
            <Button className={styles.primary} onClick={tide.pause}>
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
              <span>Pause</span>
            </Button>
          ) : status === "finished" ? (
            <Button className={styles.primary} onClick={tide.extend}>
              <IconPlus size={18} aria-hidden="true" />
              <span>Add 15 min</span>
            </Button>
          ) : (
            <Button
              className={styles.primary}
              onClick={() => tide.start(focusTask.id)}
              disabled={focusTask.done}
              focusableWhenDisabled
            >
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
              <span>{status === "paused" ? "Resume" : "Start focus"}</span>
            </Button>
          )}
          {status === null || busy ? null : (
            <Button className={styles.round} aria-label="Stop focus" onClick={tide.stop}>
              <IconPlayerStopFilled size={18} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
