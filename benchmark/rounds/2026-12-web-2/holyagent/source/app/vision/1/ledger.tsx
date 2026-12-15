"use client"

/** Today's timeline, set as a ruled ledger: hour rules, half-hour hairlines and entries. */

import { useEffect, useRef, type RefObject } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  type FocusSession,
  type Task,
} from "../../_tide/data"
import { usePrefersReducedMotion } from "../../_tide/hooks"
import {
  layoutLanes,
  liveStretch,
  taskFocusedSec,
  taskProgress,
  taskRemainingSec,
  type LaidOutTask,
} from "../../_tide/store"
import { formatClock, formatDuration, formatTimer, hoursBetween, minuteOfDay } from "../../_tide/time"
import styles from "./ledger.module.css"
import { useDesk, type Desk } from "./desk"
import { FocusButton, GripButton, TaskMenu, TaskTick, startDragFromBody } from "./task-controls"
import { TagLabel } from "./ui"
import { LEDGER_HEIGHT, PX_PER_MIN, minuteToY, type CssVars } from "./lib"

interface LedgerProps {
  /** The ledger with its hour gutter, for finding where a pointer is over the timeline. */
  readonly frameRef: RefObject<HTMLDivElement | null>
  /** The ruled field the entries sit on; its top edge is 07:00. */
  readonly fieldRef: RefObject<HTMLDivElement | null>
  /** Where a drag or a keyboard move would put its task, if one is under way. */
  readonly preview: { readonly taskId: string; readonly minute: number; readonly keyboard: boolean } | null
}

export function Ledger({ frameRef, fieldRef, preview }: LedgerProps) {
  const desk = useDesk()
  const { tide, now } = desk
  const entries = layoutLanes(tide.scheduled)
  const planned = tide.scheduled.reduce((sum, task) => sum + task.durationMin, 0)
  const done = tide.scheduled.filter((task) => task.done).length
  const hours = hoursBetween()
  const nowMin = now === null ? null : minuteOfDay(now)

  return (
    <section className={styles.ledgerSection} aria-labelledby="ledger-heading">
      <header className={styles.heading}>
        <h2 id="ledger-heading" className={styles.headline}>
          Today’s ledger
        </h2>
        <p className={styles.tally}>
          {tide.scheduled.length === 0
            ? "Nothing scheduled yet"
            : `${tide.scheduled.length} ${tide.scheduled.length === 1 ? "entry" : "entries"}, ${formatDuration(planned)} planned, ${done} done`}
        </p>
      </header>

      <div className={styles.frame} ref={frameRef}>
        <div className={styles.gutter} aria-hidden="true">
          {hours.map((minute) => (
            <span
              key={minute}
              className={styles.hourLabel}
              data-hidden={
                nowMin !== null && Math.abs(nowMin - minute) * PX_PER_MIN < 14 ? "" : undefined
              }
              style={{ "--y": `${minuteToY(minute)}px` } as CssVars}
            >
              {formatClock(minute)}
            </span>
          ))}
        </div>

        <div className={styles.field} ref={fieldRef} style={{ "--height": `${LEDGER_HEIGHT}px` } as CssVars}>
          <div className={styles.rules} aria-hidden="true">
            {hours.map((minute) => (
              <span key={minute} className={styles.hourRule} style={{ "--y": `${minuteToY(minute)}px` } as CssVars} />
            ))}
            {hours.slice(0, -1).map((minute) => (
              <span
                key={minute}
                className={styles.halfRule}
                style={{ "--y": `${minuteToY(minute + 30)}px` } as CssVars}
              />
            ))}
          </div>

          <Trail sessions={tide.sessions} now={now} timerState={tide.timer} />

          <ol className={styles.entries} aria-label="Today’s schedule, in time order">
            {entries.map((entry, index) => (
              <Block key={entry.task.id} entry={entry} index={index} desk={desk} />
            ))}
          </ol>

          {tide.scheduled.length === 0 ? (
            <p className={styles.empty}>
              The ledger is clear. Drag a notice in from the margin, or press the grip on one and use
              the arrow keys.
            </p>
          ) : null}

          {preview === null ? null : (
            <DropSlot
              minute={preview.minute}
              task={tide.tasks.find((task) => task.id === preview.taskId)}
              keyboard={preview.keyboard}
            />
          )}

          {nowMin !== null && nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN ? (
            <div className={styles.nowRule} style={{ "--y": `${minuteToY(nowMin)}px` } as CssVars}>
              <span className={styles.nowChip}>
                <span className={styles.srOnly}>Now, </span>
                {formatClock(Math.floor(nowMin))}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}

/** Finished focus sessions as a thin trail beside the entries; a live one grows in vermilion. */
function Trail({
  sessions,
  now,
  timerState,
}: {
  readonly sessions: readonly FocusSession[]
  readonly now: number | null
  readonly timerState: Desk["tide"]["timer"]
}) {
  const live = liveStretch(timerState, now)
  return (
    <div className={styles.trail} aria-hidden="true">
      {sessions.map((session) => (
        <TrailBar
          key={session.id}
          startMin={session.startMin}
          endMin={session.startMin + session.durationSec / 60}
        />
      ))}
      {live !== null && live.endMin > live.startMin ? (
        <TrailBar startMin={live.startMin} endMin={live.endMin} live />
      ) : null}
    </div>
  )
}

function TrailBar({
  startMin,
  endMin,
  live = false,
}: {
  readonly startMin: number
  readonly endMin: number
  readonly live?: boolean
}) {
  const start = Math.max(startMin, DAY_START_MIN)
  const end = Math.min(endMin, DAY_END_MIN)
  if (end <= start) return null
  return (
    <span
      className={styles.trailBar}
      data-live={live ? "" : undefined}
      style={
        { "--y": `${minuteToY(start)}px`, "--h": `${Math.max(3, (end - start) * PX_PER_MIN)}px` } as CssVars
      }
    />
  )
}

function Block({
  entry,
  index,
  desk,
}: {
  readonly entry: LaidOutTask
  readonly index: number
  readonly desk: Desk
}) {
  const { task, lane, lanes } = entry
  const { tide, now } = desk
  const { timer } = tide
  const height = task.durationMin * PX_PER_MIN
  const compact = height < 30
  const active = timer.status !== "idle" && timer.taskId === task.id
  const running = active && timer.status === "running"
  const progress = taskProgress(task, timer, now)
  const remaining = taskRemainingSec(task, timer, now)
  const end = (task.start ?? 0) + task.durationMin
  const range = `${formatClock(task.start ?? 0)}–${formatClock(end)}`
  const focusedSec = taskFocusedSec(task, timer, now)
  const dragging = desk.draggingId === task.id
  const placing = desk.placement?.taskId === task.id
  const pointer = desk.dragProps(task.id)

  let status: string | null = null
  let statusTone: "live" | "paused" | "quiet" = "quiet"
  if (active && now !== null) {
    status = remaining < 0 ? `${formatTimer(-remaining)} over` : `${formatTimer(remaining)} left`
    statusTone = running ? "live" : "paused"
  } else if (task.done) {
    status = "Done"
  } else if (focusedSec >= 60) {
    status = `${formatDuration(focusedSec / 60)} focused`
  }

  return (
    <li
      className={styles.block}
      data-compact={compact ? "" : undefined}
      data-active={active ? "" : undefined}
      data-running={running ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      data-placing={placing ? "" : undefined}
      style={
        {
          "--y": `${minuteToY(task.start ?? DAY_START_MIN)}px`,
          "--h": `${height}px`,
          "--lane": lane,
          "--lanes": lanes,
          "--p": progress,
          "--i": Math.min(index, 8),
        } as CssVars
      }
      onPointerDown={(event) => startDragFromBody(event, pointer.onPointerDown)}
    >
      <span className={styles.hatch} aria-hidden="true" />
      <GripButton task={task} />
      <TaskTick task={task} />
      <div className={styles.body}>
        <p className={styles.title} data-done={task.done ? "" : undefined}>
          {task.title}
        </p>
        {compact ? null : (
          <p className={styles.meta} data-status={status !== null ? "" : undefined}>
            <span className={styles.range}>{range}</span>
            <span className={styles.metaTag}>
              <TagLabel tag={task.tag} />
            </span>
            {status === null ? null : (
              <span className={styles.metaStatus} data-tone={statusTone}>
                {status}
              </span>
            )}
          </p>
        )}
        {!compact && height >= 85 && task.notes !== "" ? (
          <p className={styles.notes}>{task.notes}</p>
        ) : null}
      </div>
      <div className={styles.aside}>
        {status !== null ? (
          <span className={styles.status} data-tone={statusTone}>
            {status}
          </span>
        ) : compact ? (
          <span className={styles.range}>{range}</span>
        ) : null}
      </div>
      <div className={styles.tools}>
        <FocusButton task={task} />
        <TaskMenu task={task} />
      </div>
    </li>
  )
}

/** Where a task would land: a dashed outline with its time span, over the entries. */
function DropSlot({
  minute,
  task,
  keyboard,
}: {
  readonly minute: number
  readonly task: Task | undefined
  readonly keyboard: boolean
}) {
  const reducedMotion = usePrefersReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // A keyboard move can leave the slot off screen, so follow it; a pointer drag scrolls itself.
    if (keyboard) {
      ref.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" })
    }
  }, [minute, keyboard, reducedMotion])
  if (task === undefined) return null
  const height = task.durationMin * PX_PER_MIN
  return (
    <div
      ref={ref}
      className={styles.slot}
      data-keyboard={keyboard ? "" : undefined}
      aria-hidden="true"
      style={{ "--y": `${minuteToY(minute)}px`, "--h": `${height}px` } as CssVars}
    >
      <span className={styles.slotLabel}>
        {formatClock(minute)}–{formatClock(minute + task.durationMin)}
      </span>
    </div>
  )
}
