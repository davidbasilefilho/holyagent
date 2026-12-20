"use client"

import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { useEffect, useRef } from "react"

import { useNow } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { type Focus, remainingMs, spentMs } from "../../tide/store"
import { formatCountdown, numberWords } from "../../tide/time"
import { capitalize, filledTiles, leftText, tileCount, tilesText } from "./tiles"
import { TipButton } from "./TipButton"

import styles from "./mosaic.module.css"

interface Actions {
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task) => void
  readonly announce: (message: string) => void
}

interface RunningProps extends Actions {
  readonly task: Task
  readonly focus: Focus
}

function RunningStrip({ task, focus, onPause, onResume, onStop, onDone, announce }: RunningProps) {
  const now = useNow(1000)
  const at = now ?? 0
  const spentMinutes = spentMs(task, focus, at) / 60_000
  const remaining = remainingMs(task, focus, at)
  const count = tileCount(task.minutes)
  const filled = filledTiles(task.minutes, spentMinutes)
  const left = count - filled
  const minutesLeft = Math.ceil(remaining / 60_000)
  const running = focus.status === "running"

  const last = useRef<{ readonly id: string; readonly filled: number } | null>(null)
  useEffect(() => {
    const previous = last.current
    last.current = { id: task.id, filled }
    if (previous === null || previous.id !== task.id || filled <= previous.filled) return
    announce(
      filled >= count
        ? `All ${numberWords(count)} tiles of ${task.title} are filled. Time is up.`
        : `A tile filled. ${capitalize(leftText(count - filled, count))} on ${task.title}.`,
    )
  }, [announce, count, filled, task.id, task.title])

  return (
    <div className={`${styles.strip} ${styles[task.kind]}`} data-state={focus.status}>
      <div className={styles.stripText}>
        <p className={styles.stripTitle}>
          {running ? (
            <IconPlayerPlay aria-hidden="true" size={16} stroke={2.5} />
          ) : (
            <IconPlayerPause aria-hidden="true" size={16} stroke={2.5} />
          )}
          <span className={styles.stripName}>
            <span className={styles.srOnly}>{running ? "Focusing on " : "Paused on "}</span>
            {task.title}
          </span>
        </p>
        <div className={styles.stripMeta}>
          <p className={styles.stripCount}>{capitalize(leftText(left, count))}</p>
          <p className={styles.countdown}>
            <span aria-hidden="true">{formatCountdown(remaining)}</span>
            <span className={styles.srOnly}>
              {remaining === 0
                ? "Time is up"
                : `About ${minutesLeft} ${minutesLeft === 1 ? "minute" : "minutes"} to go`}
            </span>
          </p>
        </div>
      </div>
      <div className={styles.stripActions}>
        {running ? (
          <TipButton label="Pause" className={styles.stripButton} onClick={onPause}>
            <IconPlayerPause aria-hidden="true" size={20} stroke={2.5} />
          </TipButton>
        ) : (
          <TipButton label="Resume" className={styles.stripButton} onClick={onResume}>
            <IconPlayerPlay aria-hidden="true" size={20} stroke={2.5} />
          </TipButton>
        )}
        <TipButton label="Stop" className={styles.stripButton} onClick={onStop}>
          <IconPlayerStop aria-hidden="true" size={20} stroke={2.5} />
        </TipButton>
        <TipButton
          label="Mark done"
          className={`${styles.stripButton} ${styles.stripDone}`}
          onClick={() => onDone(task)}
        >
          <IconCheck aria-hidden="true" size={20} stroke={3} />
        </TipButton>
      </div>
    </div>
  )
}

interface StripProps extends Actions {
  readonly focus: Focus | null
  readonly focusTask: Task | null
  readonly selected: Task | null
}

/** The bold strip beneath the grid: the running task and its count of tiles left. */
export function FocusStrip(props: StripProps) {
  const { focus, focusTask, selected, onStart } = props
  return (
    <section className={styles.stripCol} aria-labelledby="mosaic-focus-heading">
      <h2 id="mosaic-focus-heading" className={styles.srOnly}>
        Focus timer
      </h2>
      {focus !== null && focusTask !== null ? (
        <RunningStrip {...props} task={focusTask} focus={focus} />
      ) : (
        <div className={styles.strip} data-state="idle">
          {selected === null ? (
            <p className={styles.stripHint}>Nothing in focus. Pick a block, then start focus.</p>
          ) : (
            <>
              <div className={styles.stripText}>
                <p className={styles.stripTitle}>
                  <span className={styles.stripName}>{selected.title}</span>
                </p>
                <p className={styles.stripCount}>
                  {capitalize(tilesText(tileCount(selected.minutes)))}, ready to fill
                </p>
              </div>
              <button
                type="button"
                className={`${styles.button} ${styles.primary} ${styles.stripStart}`}
                onClick={() => onStart(selected)}
              >
                <IconPlayerPlay aria-hidden="true" size={18} stroke={2.5} />
                Start focus
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
