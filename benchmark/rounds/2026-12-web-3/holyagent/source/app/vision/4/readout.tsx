"use client"

import { Progress } from "@base-ui/react/progress"
import {
  IconCornerUpLeft,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconTrash,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import {
  SLOT_MINUTES,
  categoryLabel,
  formatClock,
  formatDuration,
  formatTimer,
  type Task,
} from "../../tide/data"
import type { FocusProgress, TimerState } from "../../tide/use-tide"
import { cellCount, cellFill } from "./model"
import { Check, Glyph, cx } from "./ui"

import styles from "./readout.module.css"
import ui from "./ui.module.css"

interface ReadoutProps {
  /** The task picked on the card or in the queue. */
  readonly selected: Task | null
  /** The task the timer runs on, if any. */
  readonly active: Task | null
  readonly timer: TimerState
  readonly progress: FocusProgress
  readonly onStart: (id: string) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onToggleDone: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
  readonly onUnschedule: (id: string) => void
  readonly onPlace: (id: string) => void
}

/** Width of a digit string in em, for sizing the readout to its column. */
function digitWidth(text: string): number {
  let width = 0
  for (const char of text) width += char === ":" ? 0.4 : char === "+" ? 0.8 : 0.82
  return Math.max(width, 3)
}

/** The countdown for the task on show: time left, or time over the plan with a plus sign. */
export function timerFace(shown: Task | null, active: Task | null, progress: FocusProgress) {
  const planned = (shown?.minutes ?? 0) * 60_000
  const focusedMs = active ? progress.focusedMs : (shown?.focusedMs ?? 0)
  const remainingMs = active ? progress.remainingMs : Math.max(0, planned - focusedMs)
  const overMs = active ? progress.overMs : Math.max(0, focusedMs - planned)
  const digits = shown
    ? overMs > 0
      ? `+${formatTimer(overMs)}`
      : formatTimer(remainingMs)
    : "0:00"
  return { planned, focusedMs, overMs, digits }
}

/** The focus readout: a huge expanded countdown, the timer buttons and the selected task. */
export function Readout(props: ReadoutProps) {
  const { selected, active, timer, progress } = props
  const shown = active ?? selected
  const running = timer.status === "running"
  const paused = timer.status === "paused"

  const { planned, focusedMs, overMs, digits } = timerFace(shown, active, progress)
  const cells = shown ? cellCount(shown.minutes) : 0
  const punched = Math.floor(focusedMs / 60_000 / SLOT_MINUTES)
  const state = running ? "Running" : paused ? "Paused" : shown ? "Ready" : "No task"

  return (
    <div className={styles.readout}>
      <section
        className={styles.focus}
        aria-labelledby="punch-focus-title"
        data-state={state.toLowerCase()}
      >
        <header className={styles.head}>
          <h2 id="punch-focus-title" className={styles.title}>
            Focus
          </h2>
          <p className={styles.state} data-state={state.toLowerCase()}>
            {state}
          </p>
        </header>

        <div className={styles.face}>
          <p id="punch-timer-label" className={ui.sr}>
            {overMs > 0 ? "Time over the plan" : "Time left"}
          </p>
          <div
            role="timer"
            aria-labelledby="punch-timer-label"
            className={styles.digits}
            data-over={overMs > 0 || undefined}
            style={{ ["--em" as string]: digitWidth(digits) } as CSSProperties}
          >
            {digits}
          </div>
        </div>

        <p className={styles.task}>
          {shown ? shown.title : "Pick a task on the card or in the queue, then start."}
        </p>

        {shown && (
          <Progress.Root
            value={Math.min(100, Math.round((focusedMs / Math.max(planned, 1)) * 100))}
            aria-label="Slots punched"
            getAriaValueText={() =>
              `${punched} of ${cells} slots punched, ${formatDuration(Math.round(focusedMs / 60_000))} focused`
            }
            className={styles.strip}
            data-over={overMs > 0 || undefined}
            style={{ ["--cells" as string]: cells } as CSSProperties}
          >
            {Array.from({ length: cells }, (_, index) => {
              const fill = cellFill(focusedMs / 60_000, index)
              return (
                <span className={styles.slot} key={index}>
                  {fill > 0 && (
                    <span
                      className={styles.slotFill}
                      style={{ ["--f" as string]: fill } as CSSProperties}
                    />
                  )}
                </span>
              )
            })}
          </Progress.Root>
        )}
        {shown && (
          <p className={styles.punched}>
            {punched} of {cells} slots punched
          </p>
        )}

        <div className={styles.controls}>
          {running ? (
            <button
              type="button"
              className={cx(ui.button, ui.primary, styles.big)}
              onClick={props.onPause}
            >
              <IconPlayerPauseFilled size={20} aria-hidden="true" />
              Pause
            </button>
          ) : paused ? (
            <button
              type="button"
              className={cx(ui.button, ui.primary, styles.big)}
              onClick={props.onResume}
            >
              <IconPlayerPlayFilled size={20} aria-hidden="true" />
              Resume
            </button>
          ) : (
            <button
              type="button"
              className={cx(ui.button, ui.primary, styles.big)}
              disabled={!shown}
              onClick={() => shown && props.onStart(shown.id)}
            >
              <IconPlayerPlayFilled size={20} aria-hidden="true" />
              Start focus
            </button>
          )}
          <button
            type="button"
            className={cx(ui.button, styles.big)}
            disabled={timer.status === "idle"}
            onClick={props.onStop}
          >
            <IconPlayerStopFilled size={20} aria-hidden="true" />
            Stop
          </button>
        </div>
      </section>

      <section className={styles.selected} aria-labelledby="punch-selected-title">
        <header className={styles.head}>
          <h2 id="punch-selected-title" className={styles.title}>
            Selected task
          </h2>
          {selected && (
            <label className={styles.done} htmlFor="punch-selected-done">
              <span>Done</span>
              <Check
                id="punch-selected-done"
                checked={selected.done}
                onCheckedChange={() => props.onToggleDone(selected.id)}
                label={`${selected.title}, done`}
              />
            </label>
          )}
        </header>
        {selected ? (
          <>
            <p className={styles.selectedName}>{selected.title}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Category</dt>
                <dd>
                  <Glyph category={selected.category} size={11} />{" "}
                  {categoryLabel(selected.category)}
                </dd>
              </div>
              <div>
                <dt>Plan</dt>
                <dd>
                  {selected.start === null
                    ? `In the queue, ${formatDuration(selected.minutes)}`
                    : `${formatClock(selected.start)}, ${formatDuration(selected.minutes)}`}
                </dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>
                  {formatDuration(
                    Math.round(
                      (active?.id === selected.id ? progress.focusedMs : selected.focusedMs) /
                        60_000,
                    ),
                  )}
                </dd>
              </div>
            </dl>
            {selected.notes && <p className={styles.notes}>{selected.notes}</p>}
            <div className={styles.actions}>
              {timer.status !== "idle" && active?.id !== selected.id && (
                <button
                  type="button"
                  className={cx(ui.button, styles.small)}
                  onClick={() => props.onStart(selected.id)}
                >
                  <IconPlayerPlayFilled size={16} aria-hidden="true" />
                  Switch focus here
                </button>
              )}
              <button
                type="button"
                className={cx(ui.button, styles.small)}
                onClick={() => props.onEdit(selected.id)}
              >
                <IconPencil size={16} stroke={2.5} aria-hidden="true" />
                Edit
              </button>
              {selected.start === null ? (
                <button
                  type="button"
                  className={cx(ui.button, styles.small)}
                  onClick={() => props.onPlace(selected.id)}
                >
                  Place in next free slot
                </button>
              ) : (
                <button
                  type="button"
                  className={cx(ui.button, styles.small)}
                  onClick={() => props.onUnschedule(selected.id)}
                >
                  <IconCornerUpLeft size={16} stroke={2.5} aria-hidden="true" />
                  Back to queue
                </button>
              )}
              <button
                type="button"
                className={cx(ui.button, styles.small)}
                onClick={() => props.onRemove(selected.id)}
              >
                <IconTrash size={16} stroke={2.5} aria-hidden="true" />
                Remove
              </button>
            </div>
          </>
        ) : (
          <p className={styles.none}>
            Nothing selected. Click a task, or move the cursor onto one.
          </p>
        )}
      </section>
    </div>
  )
}
