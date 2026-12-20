"use client"

import { Button } from "@base-ui/react/button"

import type { Task } from "../../../lib/tide/data"
import { clock24, countdown, durationShort } from "../../../lib/tide/format"
import { focusedMs, remainingMs, useNow, type Timer } from "../../../lib/tide/store"
import styles from "./dial.module.css"

export interface Placing {
  readonly id: string
  readonly title: string
  readonly start: number
  readonly duration: number
  readonly via: "key" | "pointer"
  readonly fresh: boolean
}

interface CentreProps {
  readonly ready: boolean
  readonly task: Task | null
  readonly timer: Timer | null
  readonly placing: Placing | null
  readonly dayStart: number
  readonly onFocus: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task, done: boolean) => void
  readonly onEdit: (task: Task) => void
}

/** The open centre of the face: the task in focus, its remaining time and its controls. */
export function Centre(props: CentreProps) {
  const { ready, task, timer, placing, dayStart } = props
  const now = useNow(1000)

  if (placing) {
    return (
      <div className={styles.centreInner}>
        <p className={styles.centreLabel}>{placing.fresh ? "place" : "move"}</p>
        <p className={styles.centreTitle}>{placing.title}</p>
        <p className={styles.bigFigure}>{clock24(placing.start)}</p>
        <p className={styles.centreSub}>until {clock24(placing.start + placing.duration)}</p>
        <p className={styles.centreHint}>
          {placing.via === "key" ? "enter to place, escape to cancel" : "release on the rim to place"}
        </p>
      </div>
    )
  }

  if (!ready || now === null) {
    return (
      <div className={styles.centreInner}>
        <p className={styles.centreLabel}>&nbsp;</p>
        <p className={styles.bigFigure}>&nbsp;</p>
      </div>
    )
  }

  if (!task || task.start === null) {
    const minute = (now - dayStart) / 60_000
    return (
      <div className={styles.centreInner}>
        <p className={styles.centreLabel}>now</p>
        <p className={styles.bigFigure}>{clock24(Math.floor(minute))}</p>
        <p className={styles.centreSub}>nothing ahead on the dial</p>
        <p className={styles.centreHint}>drag a waiting task onto the rim</p>
      </div>
    )
  }

  const inFocus = timer?.taskId === task.id
  const running = inFocus && timer.startedAt !== null
  const left = remainingMs(task, timer, now)
  const focused = focusedMs(task, timer, now)
  const end = task.start + task.duration
  const label = running
    ? "in focus"
    : inFocus
      ? "paused"
      : task.done
        ? "done"
        : `${clock24(task.start)}–${clock24(end)}`
  const sub = inFocus
    ? `left of ${durationShort(task.duration)}`
    : focused > 0
      ? `${durationShort(Math.floor(focused / 60_000))} focused of ${durationShort(task.duration)}`
      : `left of ${durationShort(task.duration)}`

  return (
    <div className={styles.centreInner}>
      <p className={styles.centreLabel} data-live={running ? "" : undefined}>
        {label}
      </p>
      <p className={styles.centreTitle}>{task.title}</p>
      <p className={styles.bigFigure} data-done={task.done ? "" : undefined}>
        <span className="sr-only">Time left: </span>
        {countdown(left)}
      </p>
      <p className={styles.centreSub}>{sub}</p>
      <div className={styles.centreActions}>
        {running ? (
          <Button className={styles.primaryAction} onClick={props.onPause}>
            pause
          </Button>
        ) : inFocus ? (
          <Button className={styles.primaryAction} onClick={props.onResume}>
            resume
          </Button>
        ) : (
          <Button className={styles.primaryAction} onClick={() => props.onFocus(task)}>
            focus
          </Button>
        )}
        {inFocus ? (
          <Button className={styles.action} onClick={props.onStop}>
            stop
          </Button>
        ) : null}
        <Button
          className={styles.action}
          aria-label={task.done ? `reopen ${task.title}` : `mark ${task.title} done`}
          onClick={() => props.onDone(task, !task.done)}
        >
          {task.done ? "reopen" : "done"}
        </Button>
        <Button className={styles.action} onClick={() => props.onEdit(task)}>
          edit
        </Button>
      </div>
    </div>
  )
}
