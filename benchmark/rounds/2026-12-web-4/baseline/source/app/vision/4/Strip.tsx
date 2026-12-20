"use client"

import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"

import type { Task } from "../../../lib/tide/data"
import { countdown } from "../../../lib/tide/format"
import { remainingMs, type Timer } from "../../../lib/tide/store"
import { capital, hueIndex, hueStyle, ofWords, span, taskTiles } from "./model"
import s from "./mosaic.module.css"
import { Tiles } from "./Tiles"

/** The bold strip under the grid: the block in focus and its count of tiles still to go. */
export function Strip({
  ready,
  task,
  next,
  timer,
  now,
  onStart,
  onPause,
  onResume,
  onStop,
  onDone,
}: {
  readonly ready: boolean
  readonly task: Task | null
  readonly next: Task | null
  readonly timer: Timer | null
  readonly now: number | null
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task) => void
}) {
  if (!task || !timer) {
    return (
      <section className={s.strip} data-state="idle" aria-label="Focus timer">
        <div className={s.stripIdle}>
          <p className={s.stripLead}>Nothing in focus</p>
          <p className={s.stripMeta}>
            {!ready
              ? "\u00a0"
              : next
                ? `Up next: ${next.title}${next.start === null ? "" : `, ${span(next.start, next.duration)}`}`
                : "Lay a block in the grid, then start focus on it."}
          </p>
        </div>
        {next ? (
          <button
            type="button"
            className={s.button}
            data-tone="ink"
            onClick={() => onStart(next)}
          >
            <IconPlayerPlay size={18} stroke={3} aria-hidden="true" />
            <span>
              Start <span className={s.hideNarrow}>{next.title}</span>
              <span className={s.showNarrow}>next</span>
            </span>
          </button>
        ) : null}
      </section>
    )
  }

  const run = taskTiles(task, timer, now)
  const running = timer.startedAt !== null
  const left = now === null ? 0 : remainingMs(task, timer, now)

  return (
    <section
      className={s.strip}
      data-state={running ? "running" : "paused"}
      style={hueStyle(hueIndex(task.id))}
      aria-label="Focus timer"
    >
      <div className={s.stripTiles}>
        <Tiles run={run} hue={hueIndex(task.id)} size="s" columns={8} />
      </div>
      <div className={s.stripText}>
        <p className={s.stripTitle}>{task.title}</p>
        <p className={s.stripMeta}>
          {running ? "In focus" : "Paused"}
          {task.start === null ? "" : `, ${span(task.start, task.duration)}`}
        </p>
      </div>
      <p className={s.stripCount}>{capital(ofWords(run.left, run.total))} left</p>
      <p className={s.stripClock}>
        {countdown(left)}
        <span className="sr-only"> to go</span>
      </p>
      <div className={s.stripActions}>
        {running ? (
          <button type="button" className={s.button} data-tone="ink" onClick={onPause}>
            <IconPlayerPause size={18} stroke={3} aria-hidden="true" />
            <span className={s.buttonText}>Pause</span>
          </button>
        ) : (
          <button type="button" className={s.button} data-tone="ink" onClick={onResume}>
            <IconPlayerPlay size={18} stroke={3} aria-hidden="true" />
            <span className={s.buttonText}>Resume</span>
          </button>
        )}
        <button type="button" className={s.button} data-tone="paper" onClick={onStop}>
          <IconPlayerStop size={18} stroke={3} aria-hidden="true" />
          <span className={s.buttonText}>Stop</span>
        </button>
        <button
          type="button"
          className={s.button}
          data-tone="paper"
          onClick={() => onDone(task)}
        >
          <IconCheck size={18} stroke={3} aria-hidden="true" />
          <span className={s.buttonText}>Done</span>
        </button>
      </div>
    </section>
  )
}
