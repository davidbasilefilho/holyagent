"use client"

import { IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconWaveSine } from "@tabler/icons-react"

import { formatClock, formatDuration, formatTimer, type Task } from "../../tide/data"
import { useFocusProgress, type TimerState } from "../../tide/use-tide"
import { CategoryIcon } from "./category-icon"
import { TideFill } from "./tide-fill"

import controls from "./controls.module.css"
import styles from "./focus.module.css"

interface FocusProps {
  /** The task the timer runs on, or the one it would start on. */
  readonly task: Task | null
  /** Why `task` is shown while the timer is idle: "Selected" or "Next up". */
  readonly reason: string
  readonly timer: TimerState
  readonly onStart: (id: string) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
}

/** The focus band: the active block's tide at full width, and large numerals counting down. */
export function Focus({ task, reason, timer, onStart, onPause, onResume, onStop }: FocusProps) {
  const progress = useFocusProgress(task, timer)
  const active = task !== null && timer.taskId === task.id && timer.status !== "idle"
  const running = active && timer.status === "running"
  const over = active && progress.overMs > 0
  const state = !active ? "idle" : timer.status

  const text = over ? `+${formatTimer(progress.overMs)}` : formatTimer(progress.remainingMs)
  const focusedMinutes = Math.floor(progress.focusedMs / 60_000)
  const label = !active ? reason : over ? "Over plan" : running ? "Running" : "Paused"

  let caption = ""
  if (task) {
    if (over)
      caption = `Planned ${formatDuration(task.minutes)}. You are past it, and the timer keeps counting.`
    else if (active) {
      caption = `${formatDuration(focusedMinutes)} focused of ${formatDuration(task.minutes)} planned.`
    } else if (focusedMinutes > 0) {
      caption = `${formatDuration(task.minutes - focusedMinutes)} left of ${formatDuration(task.minutes)} planned.`
    } else caption = `${formatDuration(task.minutes)} planned.`
  }

  return (
    <section
      className={styles.focus}
      data-state={state}
      data-over={over || undefined}
      aria-labelledby="focus-heading"
    >
      <div className={styles.head}>
        <h2 id="focus-heading" className={styles.heading}>
          Focus
        </h2>
        <p className={styles.state}>
          <IconWaveSine size={18} stroke={2} aria-hidden="true" />
          {label}
        </p>
      </div>

      {task ? (
        <>
          <p className={styles.name}>{task.title}</p>

          <div className={styles.lane}>
            <progress
              className={controls.srOnly}
              aria-label="Planned time used"
              max={100}
              value={Math.round(progress.fraction * 100)}
            />
            <div className={styles.block} data-category={task.category} aria-hidden="true">
              <TideFill
                fraction={progress.fraction}
                tone={over ? "coral" : "kelp"}
                lapping={running}
              />
              <span className={styles.blockLabel}>
                <CategoryIcon category={task.category} size={18} />
                {formatDuration(task.minutes)}
              </span>
            </div>
            <p className={styles.ends}>
              {task.start === null ? (
                <span>Not on the timeline yet</span>
              ) : (
                <>
                  <span>{formatClock(task.start)}</span>
                  <span>{formatClock(task.start + task.minutes)}</span>
                </>
              )}
            </p>
          </div>

          <div
            className={styles.numerals}
            role="timer"
            aria-label={over ? "Time over plan" : "Time left"}
          >
            <span className={controls.srOnly}>{text}</span>
            <span aria-hidden="true">
              {text.split("").map((char, index) => (
                <span key={index} className={/\d/.test(char) ? styles.digit : styles.mark}>
                  {char}
                </span>
              ))}
            </span>
          </div>
          <p className={styles.caption}>{caption}</p>
          <output className={controls.srOnly}>
            {over ? "Planned time is used up. The timer keeps counting overtime." : ""}
          </output>

          <div className={styles.actions}>
            {!active ? (
              <button
                type="button"
                className={`${controls.button} ${controls.primary} ${controls.large}`}
                onClick={() => onStart(task.id)}
              >
                <IconPlayerPlay size={22} stroke={2.25} aria-hidden="true" />
                Start focus
              </button>
            ) : running ? (
              <button
                type="button"
                className={`${controls.button} ${controls.large}`}
                onClick={onPause}
              >
                <IconPlayerPause size={22} stroke={2.25} aria-hidden="true" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                className={`${controls.button} ${controls.primary} ${controls.large}`}
                onClick={onResume}
              >
                <IconPlayerPlay size={22} stroke={2.25} aria-hidden="true" />
                Resume
              </button>
            )}
            {active ? (
              <button
                type="button"
                className={`${controls.button} ${controls.large}`}
                onClick={onStop}
              >
                <IconPlayerStop size={22} stroke={2.25} aria-hidden="true" />
                Stop
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className={styles.caption}>
          Nothing to focus on yet. Add a task to the shelf, then start the timer on it.
        </p>
      )}
    </section>
  )
}
