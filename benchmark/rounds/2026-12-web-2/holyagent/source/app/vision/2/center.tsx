"use client"

/** The middle of the dial: the focus timer for the selected task, or the controls for placing one. */

import {
  IconArrowLeft,
  IconArrowRight,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
} from "@tabler/icons-react"

import { TAG_LABELS, type Task } from "../../_tide/data"
import { taskFocusedSec, taskRemainingSec, type Timer } from "../../_tide/store"
import { formatClock, formatDuration, formatTimer, speakDuration } from "../../_tide/time"
import styles from "./center.module.css"
import { Hint, TagGlyph } from "./ui"

interface TimerCenterProps {
  /** The task the dial is pointing at, or null when there is none. */
  readonly task: Task | null
  readonly timer: Timer
  readonly now: number | null
  /** The task the timer is on, when it is not the pointed-at one. */
  readonly otherTask: Task | null
  readonly onStart: () => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onShowRunning: () => void
}

function spokenRemaining(seconds: number): string {
  const abs = Math.floor(Math.abs(seconds))
  const text = speakDuration(Math.floor(abs / 60))
  const rest = abs % 60
  const spoken = `${text} ${rest} ${rest === 1 ? "second" : "seconds"}`
  return seconds < 0 ? `${spoken} over the plan` : `${spoken} remaining`
}

export function TimerCenter({
  task,
  timer,
  now,
  otherTask,
  onStart,
  onPause,
  onResume,
  onStop,
  onShowRunning,
}: TimerCenterProps) {
  if (task === null) {
    return (
      <div className={styles.panel}>
        <p className={styles.quiet}>Still water</p>
        <p className={styles.quietHint}>Add a task to give the day its first ripple.</p>
      </div>
    )
  }
  const own = timer.status !== "idle" && timer.taskId === task.id ? timer.status : "idle"
  const remaining = taskRemainingSec(task, timer, now)
  const focusedMin = Math.floor(taskFocusedSec(task, timer, now) / 60)
  let caption = "planned"
  if (task.done) caption = "done"
  else if (remaining < 0) caption = "past the plan"
  else if (own === "running") caption = "remaining"
  else if (own === "paused") caption = "paused"
  else if (focusedMin > 0) caption = "remaining"
  const window =
    task.start === null
      ? "On the shore"
      : `${formatClock(task.start)} to ${formatClock(task.start + task.durationMin)}`
  return (
    <div className={styles.panel} data-status={own} data-over={remaining < 0 ? "" : undefined}>
      <p className={styles.taskTitle}>{task.title}</p>
      <p className={styles.taskMeta}>
        <span className={styles.mono}>{window}</span>
        <span className={styles.tag}>
          <TagGlyph tag={task.tag} size={13} />
          {TAG_LABELS[task.tag]}
        </span>
      </p>
      <p
        className={styles.readout}
        role="timer"
        aria-label={`${task.title}: ${spokenRemaining(remaining)}`}
      >
        {formatTimer(remaining)}
      </p>
      <p className={styles.caption}>
        {caption}
        {focusedMin > 0 ? <span className={styles.logged}>{formatDuration(focusedMin)} logged</span> : null}
      </p>
      <div className={styles.controls}>
        {own === "idle" ? (
          <button type="button" className={styles.primary} onClick={onStart}>
            <IconPlayerPlay size={18} aria-hidden="true" />
            {otherTask === null ? (task.done ? "Focus again" : "Start focus") : "Switch focus here"}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={styles.primary}
              data-state={own}
              onClick={own === "running" ? onPause : onResume}
            >
              {own === "running" ? (
                <IconPlayerPause size={18} aria-hidden="true" />
              ) : (
                <IconPlayerPlay size={18} aria-hidden="true" />
              )}
              {own === "running" ? "Pause" : "Resume"}
            </button>
            <Hint label="Stop and log the session">
              <button
                type="button"
                className={styles.stop}
                aria-label="Stop focus and log the session"
                onClick={onStop}
              >
                <IconPlayerStop size={18} aria-hidden="true" />
              </button>
            </Hint>
          </>
        )}
      </div>
      {otherTask !== null ? (
        <button type="button" className={styles.linkish} onClick={onShowRunning}>
          Focus is on {otherTask.title}
        </button>
      ) : task.start === null ? (
        <p className={styles.note}>Starting puts it on the dial at the current time.</p>
      ) : null}
    </div>
  )
}

interface PlacementCenterProps {
  readonly task: Task
  readonly start: number
  readonly onEarlier: () => void
  readonly onLater: () => void
  readonly onPlace: () => void
  readonly onCancel: () => void
}

export function PlacementCenter({
  task,
  start,
  onEarlier,
  onLater,
  onPlace,
  onCancel,
}: PlacementCenterProps) {
  return (
    <div className={styles.panel} data-status="placing">
      <p className={styles.taskTitle}>{task.title}</p>
      <p className={styles.taskMeta}>
        <span>Choose a start</span>
      </p>
      <p className={styles.readout} aria-hidden="true">
        {formatClock(start)}
      </p>
      <p className={styles.caption}>to {formatClock(start + task.durationMin)}</p>
      <div className={styles.controls}>
        <Hint label="Earlier by 15 minutes">
          <button type="button" className={styles.stop} aria-label="Earlier by 15 minutes" onClick={onEarlier}>
            <IconArrowLeft size={18} aria-hidden="true" />
          </button>
        </Hint>
        <button type="button" className={styles.primary} onClick={onPlace}>
          Place here
        </button>
        <Hint label="Later by 15 minutes">
          <button type="button" className={styles.stop} aria-label="Later by 15 minutes" onClick={onLater}>
            <IconArrowRight size={18} aria-hidden="true" />
          </button>
        </Hint>
      </div>
      <button type="button" className={styles.linkish} onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
