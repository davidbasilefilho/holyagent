"use client"

import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconTrain } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import {
  findTask,
  focusedMs,
  formatClock,
  formatDuration,
  minuteOfDay,
  remainingMs,
  sessionMs,
  speakTimer,
  type Task,
  type TideState,
} from "../../../lib/tide"
import { FlapCountdown } from "./flap"
import styles from "./signal.module.css"
import { TRACK_BY_ID } from "./tracks"

interface FocusPanelProps {
  readonly state: TideState
  readonly now: number | null
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task) => void
}

/**
 * The next train to time: the first unfinished scheduled task that has not yet ended, or, once the
 * day's trains have all had their slot, the latest one still unfinished.
 */
function nextDeparture(state: TideState, now: number | null): { task: Task; late: boolean } | undefined {
  const scheduled = state.tasks
    .filter((task): task is Task & { start: number } => task.start !== null && !task.done)
    .toSorted((a, b) => a.start - b.start)
  const minute = now === null ? 0 : minuteOfDay(now)
  const upcoming = scheduled.find((task) => task.start + task.duration > minute)
  if (upcoming) return { task: upcoming, late: false }
  const last = scheduled.at(-1)
  return last ? { task: last, late: true } : undefined
}

/** The focus panel: the timed train with its countdown and controls, and today's sessions. */
export function FocusPanel({ state, now, onStart, onPause, onResume, onStop, onDone }: FocusPanelProps) {
  const { timer } = state
  const task = findTask(state, timer.taskId)
  const next = task ? undefined : nextDeparture(state, now)
  const totalSec =
    state.sessions.reduce((sum, session) => sum + session.seconds, 0) + Math.floor(sessionMs(timer, now) / 1000)

  return (
    <section className={styles.focusSection} aria-labelledby="v5-focus-title">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="v5-focus-title" className={styles.sectionTitle}>
            Focus
          </h2>
          <p className={styles.sectionNote}>Time one train at a time. Its run is drawn under its track.</p>
        </div>
      </div>

      <div className={styles.focusCard} data-active={task ? "" : undefined}>
        {task ? (
          <TimedTrain
            task={task}
            state={state}
            now={now}
            onPause={onPause}
            onResume={onResume}
            onStop={onStop}
            onDone={onDone}
          />
        ) : (
          <div className={styles.focusIdle}>
            <IconTrain aria-hidden="true" size={32} stroke={1.75} className={styles.focusIdleIcon} />
            <div className={styles.focusIdleText}>
              <p className={styles.focusIdleTitle}>No train is being timed.</p>
              {next && !next.late ? (
                <p className={styles.focusIdleNote}>
                  Next departure: <strong>{next.task.title}</strong>
                  {next.task.start !== null ? (
                    <>
                      {" at "}
                      <time>{formatClock(next.task.start)}</time>
                    </>
                  ) : null}
                  .
                </p>
              ) : next ? (
                <p className={styles.focusIdleNote}>
                  Every train has had its slot today. Still running late: <strong>{next.task.title}</strong>.
                </p>
              ) : (
                <p className={styles.focusIdleNote}>Start focus from any train’s menu.</p>
              )}
            </div>
            {next ? (
              <button type="button" className={styles.primaryButton} onClick={() => onStart(next.task)}>
                <IconPlayerPlay aria-hidden="true" size={18} stroke={2.5} />
                Start focus
              </button>
            ) : null}
          </div>
        )}
      </div>

      <div className={styles.sessions}>
        <h3 className={styles.sessionsTitle}>
          Sessions today
          <span className={styles.sessionsTotal}>{formatDuration(totalSec / 60)} focused</span>
        </h3>
        {state.sessions.length === 0 ? (
          <p className={styles.sectionNote}>No sessions yet. Finished sessions appear here and on the diagram.</p>
        ) : (
          <ol className={styles.sessionList}>
            {state.sessions.map((session) => {
              const sessionTask = findTask(state, session.taskId)
              const end = session.startMin + session.seconds / 60
              return (
                <li key={session.id} className={styles.sessionRow}>
                  <span className={styles.sessionTimes}>
                    <time>{formatClock(Math.floor(session.startMin))}</time>
                    <span aria-hidden="true">–</span>
                    <span className={styles.srOnly}> to </span>
                    <time>{formatClock(Math.floor(end))}</time>
                  </span>
                  <span className={styles.sessionTitle}>{sessionTask?.title ?? "Removed task"}</span>
                  <span className={styles.sessionLength}>{formatDuration(session.seconds / 60)}</span>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}

function TimedTrain({
  task,
  state,
  now,
  onPause,
  onResume,
  onStop,
  onDone,
}: {
  readonly task: Task
  readonly state: TideState
  readonly now: number | null
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task) => void
}) {
  const { timer } = state
  const remaining = remainingMs(task, timer, now)
  const focused = focusedMs(task, timer, now)
  const progress = Math.min(1, Math.max(0, focused / (task.duration * 60_000)))
  const over = remaining < 0
  const paused = timer.status === "paused"
  const track = TRACK_BY_ID[task.tag]

  return (
    <div className={styles.timed}>
      <p className={styles.timedTrack}>
        <span className={styles.boardTrackNo} aria-hidden="true">
          {track.number}
        </span>
        Track {track.number}, {track.name}
        {paused ? <span className={styles.timedPaused}>Paused</span> : null}
      </p>
      <h3 className={styles.timedTitle}>{task.title}</h3>
      <div className={styles.timedCountdown} data-over={over ? "" : undefined}>
        <p className={styles.timedLabel}>{over ? "Running late by" : "Arrives in"}</p>
        <FlapCountdown ms={remaining} />
        <p className={styles.srOnly}>
          {over ? "Running late by" : "Arrives in"} {speakTimer(remaining)}
        </p>
      </div>
      <div className={styles.timedRun} aria-hidden="true" style={{ "--p": progress } as CSSProperties}>
        <span className={styles.timedRunFill} />
        <span className={styles.timedRunCar}>
          <IconTrain size={20} stroke={2.25} />
        </span>
      </div>
      <p className={styles.timedStats}>
        {formatDuration(focused / 60_000)} of {formatDuration(task.duration)} travelled. This session{" "}
        {formatDuration(sessionMs(timer, now) / 60_000)}.
      </p>
      <div className={styles.timedControls}>
        {paused ? (
          <button type="button" className={styles.primaryButton} onClick={onResume}>
            <IconPlayerPlay aria-hidden="true" size={18} stroke={2.5} />
            Resume
          </button>
        ) : (
          <button type="button" className={styles.primaryButton} onClick={onPause}>
            <IconPlayerPause aria-hidden="true" size={18} stroke={2.5} />
            Pause
          </button>
        )}
        <button type="button" className={styles.secondaryButton} onClick={onStop}>
          <IconPlayerStop aria-hidden="true" size={18} stroke={2.5} />
          Stop
        </button>
        <button type="button" className={styles.doneButton} onClick={() => onDone(task)}>
          <IconCheck aria-hidden="true" size={18} stroke={2.5} />
          Mark done
        </button>
      </div>
    </div>
  )
}
