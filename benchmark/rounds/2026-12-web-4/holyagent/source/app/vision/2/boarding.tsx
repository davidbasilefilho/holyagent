"use client"

import { Progress } from "@base-ui/react/progress"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"

import { useNow, minutesOfDay } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { progress, remainingMs, spentMs, type Focus } from "../../tide/store"
import { formatClockPadded, speakDuration } from "../../tide/time"
import { TaskMenu, type MenuAction } from "./controls"
import { Flaps } from "./flaps"
import { cx, durationCode } from "./format"

import styles from "./departures.module.css"

const SEGMENTS = 20

interface BandProps {
  readonly focus: Focus | null
  readonly focusTask: Task | null
  /** The next service to call when nothing is boarding. */
  readonly next: Task | null
  readonly onCall: (id: string) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDepart: (id: string) => void
  readonly onAdd: () => void
  /** The boarding task's actions menu: edit, remove, unschedule. */
  readonly actions: readonly MenuAction[]
}

/**
 * The boarding band, held at the top of the board. While a task is boarding it shows the minutes
 * left in amber flaps that turn once a minute, the focus progress, and how the expected departure
 * compares with the slot on the timeline. Otherwise it shows the next departure.
 */
export function BoardingBand(props: BandProps) {
  const { focus, focusTask } = props
  const active = focus !== null && focusTask !== null
  return (
    <section
      className={styles.band}
      data-boarding={active ? "" : undefined}
      aria-labelledby="band-heading"
    >
      {active ? <Active {...props} focus={focus} task={focusTask} /> : <Idle {...props} />}
    </section>
  )
}

function Active({
  focus,
  task,
  onPause,
  onResume,
  onStop,
  onDepart,
  actions,
}: BandProps & { readonly focus: Focus; readonly task: Task }) {
  const now = useNow(1000)
  const running = focus.status === "running"
  const left = now === null ? null : Math.ceil(remainingMs(task, focus, now) / 60_000)
  const focused = now === null ? 0 : Math.floor(spentMs(task, focus, now) / 60_000)
  const share = now === null ? 0 : progress(task, focus, now)
  const filled = Math.floor(share * SEGMENTS)
  const nowMinutes = now === null ? null : Math.floor(minutesOfDay(now))
  const expected = nowMinutes === null || left === null ? null : nowMinutes + left
  const slotEnd = task.start === null ? null : task.start + task.minutes
  const late = expected !== null && slotEnd !== null ? expected - slotEnd : null
  const dueOut = running && left === 0
  return (
    <>
      <div className={styles.bandInfo}>
        <h2 id="band-heading" className={styles.bandLabel}>
          {dueOut ? "Due out" : running ? "Now boarding" : "Boarding held"}
        </h2>
        <p className={styles.bandTitle}>
          <Flaps text={task.title} />
        </p>
        <dl className={styles.facts}>
          <div>
            <dt>Slot</dt>
            <dd className={styles.mono}>
              {task.start === null || slotEnd === null ? (
                "No slot"
              ) : (
                <Flaps
                  text={`${formatClockPadded(task.start)}-${formatClockPadded(slotEnd)}`}
                  label={`${formatClockPadded(task.start)} to ${formatClockPadded(slotEnd)}`}
                />
              )}
            </dd>
          </div>
          <div>
            <dt>Expected out</dt>
            <dd className={styles.mono}>
              <Flaps text={expected === null ? "--:--" : formatClockPadded(expected)} />
            </dd>
          </div>
          {late === null ? null : (
            <div>
              <dt className={styles.sr}>Against the timeline</dt>
              <dd className={styles.status} data-tone={late > 0 ? "late" : "go"}>
                <Flaps text={late > 0 ? `Late ${durationCode(late)}` : "On time"} />
              </dd>
            </div>
          )}
        </dl>
      </div>
      <div className={styles.bandClock}>
        <p className={styles.countdown}>
          <Flaps
            text={left === null ? "--" : String(left)}
            tiles
            className={styles.countdownDigits}
            label={left === null ? "" : `${speakDuration(left)} left`}
          />
          <span className={styles.countdownUnit} aria-hidden="true">
            Min left
          </span>
        </p>
        <Progress.Root
          className={styles.segments}
          value={Math.round(share * 100)}
          aria-label="Focus progress"
          getAriaValueText={() => `${focused} of ${task.minutes} minutes focused`}
        >
          {Array.from({ length: SEGMENTS }, (_, index) => (
            <span
              key={index}
              className={styles.segment}
              data-filled={index < filled ? "" : undefined}
              aria-hidden="true"
            />
          ))}
        </Progress.Root>
      </div>
      <div className={styles.bandActions}>
        {running ? (
          <button
            type="button"
            className={cx(styles.button, styles.primary)}
            onClick={onPause}
            data-band-primary=""
          >
            <IconPlayerPauseFilled aria-hidden="true" size={18} />
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={cx(styles.button, styles.primary)}
            onClick={onResume}
            data-band-primary=""
          >
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            Resume
          </button>
        )}
        <button type="button" className={styles.button} onClick={onStop}>
          <IconPlayerStopFilled aria-hidden="true" size={18} />
          Stop
        </button>
        <button type="button" className={styles.button} onClick={() => onDepart(task.id)}>
          <IconCheck aria-hidden="true" size={18} stroke={2.5} />
          Depart
        </button>
        <TaskMenu title={task.title} actions={actions} />
      </div>
      <p className={styles.sr} aria-live="polite">
        {dueOut ? `Focus time for ${task.title} is complete. It is due out.` : ""}
      </p>
    </>
  )
}

function Idle({ next, onCall, onAdd }: BandProps) {
  const now = useNow(1000)
  const nowMinutes = now === null ? null : Math.floor(minutesOfDay(now))
  const wait = next?.start == null || nowMinutes === null ? null : next.start - nowMinutes
  return (
    <>
      <div className={styles.bandInfo}>
        <h2 id="band-heading" className={styles.bandLabel}>
          Next departure
        </h2>
        <p className={styles.bandTitle}>
          <Flaps text={next === null ? "No more departures" : next.title} />
        </p>
        <dl className={styles.facts}>
          <div>
            <dt>Departs</dt>
            <dd className={styles.mono}>
              <Flaps text={next?.start == null ? "--:--" : formatClockPadded(next.start)} />
            </dd>
          </div>
          <div>
            <dt>Length</dt>
            <dd className={styles.mono}>
              <Flaps
                text={next === null ? "--" : durationCode(next.minutes)}
                label={next === null ? "none" : speakDuration(next.minutes)}
              />
            </dd>
          </div>
        </dl>
      </div>
      <div className={styles.bandClock}>
        <p className={styles.countdown} data-tone={wait !== null && wait < -5 ? "late" : "idle"}>
          <Flaps
            text={wait === null ? "--" : String(Math.abs(wait))}
            tiles
            className={styles.countdownDigits}
            label={
              wait === null
                ? ""
                : wait >= 0
                  ? `Due in ${speakDuration(wait)}`
                  : `Running ${speakDuration(-wait)} late`
            }
          />
          <span className={styles.countdownUnit} aria-hidden="true">
            {wait !== null && wait < 0 ? "Min late" : "Min to go"}
          </span>
        </p>
        <div className={styles.segments} aria-hidden="true">
          {Array.from({ length: SEGMENTS }, (_, index) => (
            <span key={index} className={styles.segment} />
          ))}
        </div>
      </div>
      <div className={styles.bandActions}>
        {next === null ? (
          <button
            type="button"
            className={cx(styles.button, styles.primary)}
            onClick={onAdd}
            data-band-primary=""
          >
            <IconPlus aria-hidden="true" size={18} stroke={2.5} />
            Add task
          </button>
        ) : (
          <button
            type="button"
            className={cx(styles.button, styles.primary)}
            onClick={() => onCall(next.id)}
            data-band-primary=""
          >
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            Call to board
          </button>
        )}
      </div>
    </>
  )
}
