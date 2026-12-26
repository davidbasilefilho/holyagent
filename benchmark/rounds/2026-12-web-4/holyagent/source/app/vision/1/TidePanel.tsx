"use client"

import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef } from "react"

import { minutesOfDay } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { type Focus, remainingMs, spentMs } from "../../tide/store"
import { formatClock, formatDuration } from "../../tide/time"

import css from "./shoreline.module.css"

/** The remaining time, the one large figure on the page: easy numerals with quiet units. */
function Remaining({ ms }: { readonly ms: number }) {
  if (ms > 0 && ms < 60_000) {
    return (
      <>
        <span className={css.big}>{Math.ceil(ms / 1000)}</span>
        <span className={css.unit}>sec</span>
      </>
    )
  }
  const total = Math.ceil(ms / 60_000)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return (
    <>
      {hours > 0 ? (
        <>
          <span className={css.big}>{hours}</span>
          <span className={css.unit}>h</span>
        </>
      ) : null}
      {minutes > 0 || hours === 0 ? (
        <>
          <span className={css.big}>{minutes}</span>
          <span className={css.unit}>min</span>
        </>
      ) : null}
    </>
  )
}

/** "12 min left" for the small readout; seconds only in the last minute. */
function leftText(ms: number): string {
  if (ms <= 0) return "covered"
  if (ms < 60_000) return `${Math.ceil(ms / 1000)} sec left`
  return `${formatDuration(Math.ceil(ms / 60_000))} left`
}

/**
 * A small readout of the remaining time, for when the large figure is out of sight (scrolled
 * below the fold, or the Last week tab is open). It is text only, so it never blocks a touch.
 */
export function TideReadout({
  focus,
  focusTask,
  now,
}: {
  readonly focus: Focus | null
  readonly focusTask: Task | null
  readonly now: number | null
}) {
  if (focus === null || focusTask === null || now === null) return null
  const running = focus.status === "running"
  return (
    <aside className={css.readout} aria-label="Tide in progress">
      {running ? (
        <IconPlayerPlay aria-hidden="true" size={16} stroke={1.75} />
      ) : (
        <IconPlayerPause aria-hidden="true" size={16} stroke={1.75} />
      )}
      <span className={css.readoutTask}>{focusTask.title}</span>
      <span className={css.readoutTime}>
        {running ? "" : "paused, "}
        {leftText(remainingMs(focusTask, focus, now))}
      </span>
    </aside>
  )
}

/** The focus timer: the tide that rises over one stone while you work on it. */
export function TidePanel({
  tasks,
  scheduled,
  focus,
  focusTask,
  now,
  reduced,
  onStart,
  onPause,
  onResume,
  onStop,
  onDone,
  onFigureSeen,
  announce,
}: {
  readonly tasks: readonly Task[]
  readonly scheduled: readonly Task[]
  readonly focus: Focus | null
  readonly focusTask: Task | null
  readonly now: number | null
  readonly reduced: boolean
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onDone: (task: Task) => void
  /** Tells the page whether the large figure is on screen, so it can show the small readout. */
  readonly onFigureSeen: (seen: boolean) => void
  readonly announce: (text: string) => void
}) {
  const announced = useRef<string | null>(null)
  const at = now ?? 0
  const remaining = focusTask === null ? 0 : remainingMs(focusTask, focus, at)
  const coveredId =
    focus?.status === "running" && focusTask !== null && remaining === 0 ? focusTask.id : null
  const coveredTitle = focusTask?.title ?? ""
  const idle = focus === null
  const primary = useRef<HTMLButtonElement>(null)
  const settledIn = useRef(false)
  const figureRef = useRef<HTMLParagraphElement>(null)
  const watching = focus !== null && focusTask !== null

  // Report whether the large figure is on screen; once it is gone, the page owns the readout.
  useEffect(() => {
    const figure = figureRef.current
    if (!watching || figure === null || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1]
      if (latest !== undefined) onFigureSeen(latest.isIntersecting)
    })
    observer.observe(figure)
    return () => {
      observer.disconnect()
      onFigureSeen(true)
    }
  }, [watching, onFigureSeen])

  // Starting or ending the tide swaps the controls; keep keyboard focus on the main one.
  useEffect(() => {
    if (!settledIn.current) {
      settledIn.current = true
      return
    }
    const active = document.activeElement
    if (active === null || active === document.body) primary.current?.focus()
  }, [idle])

  // Say once, politely, when the water has covered the whole stone.
  useEffect(() => {
    if (idle) announced.current = null
    if (coveredId === null || announced.current === coveredId) return
    announced.current = coveredId
    announce(`${coveredTitle} is covered: the estimate is spent. Stop the tide or keep going.`)
  }, [coveredId, coveredTitle, idle, announce])

  if (focus === null || focusTask === null) {
    const nowMinute = now === null ? null : minutesOfDay(now)
    const open = scheduled.filter((task) => !task.done)
    const next =
      open.find((task) => nowMinute !== null && (task.start ?? 0) + task.minutes > nowMinute) ??
      open[0] ??
      tasks.find((task) => !task.done)
    return (
      <section className={css.tide} aria-labelledby="shoreline-tide">
        <h2 id="shoreline-tide" className={css.tideHeading}>
          The tide is out
        </h2>
        {next === undefined ? (
          <p className={css.tideLine}>Every stone is done. Add one to begin again.</p>
        ) : (
          <>
            <p className={css.tideLine}>
              Next on the sand: <span className={css.tideTask}>{next.title}</span>
              {next.start === null
                ? ", still above the waterline"
                : `, at ${formatClock(next.start)}`}
              . {formatDuration(Math.ceil(remainingMs(next, null, at) / 60_000))} of it is dry.
            </p>
            <div className={css.controls}>
              <button
                ref={primary}
                type="button"
                className={css.primary}
                onClick={() => onStart(next)}
                aria-label={`Start the tide on ${next.title}`}
              >
                <IconPlayerPlay aria-hidden="true" size={20} stroke={1.75} />
                Start the tide
              </button>
            </div>
          </>
        )}
      </section>
    )
  }

  const running = focus.status === "running"
  const spentMinutes = Math.floor(spentMs(focusTask, focus, at) / 60_000)
  const share = Math.min(1, spentMs(focusTask, focus, at) / (focusTask.minutes * 60_000))
  const shown = reduced ? Math.floor(share * focusTask.minutes) / focusTask.minutes : share
  const coveredAt =
    running && now !== null && remaining > 0 ? formatClock(minutesOfDay(now + remaining)) : null

  return (
    <section className={css.tide} aria-labelledby="shoreline-tide">
      <h2 id="shoreline-tide" className={css.tideHeading}>
        {running ? "The tide is rising on " : "The tide is paused on "}
        <span className={css.tideTask}>{focusTask.title}</span>
      </h2>
      <p ref={figureRef} className={css.figure} aria-live="off">
        <Remaining ms={remaining} />
        <span className={css.left}>{remaining === 0 ? "covered" : "left"}</span>
      </p>
      <div className={css.reach} aria-hidden="true">
        <span className={css.reachWater} style={{ "--fill": shown } as CSSProperties} />
      </div>
      <p className={css.tideLine}>
        {formatDuration(spentMinutes)} of {formatDuration(focusTask.minutes)} spent
        {coveredAt === null ? "" : `, covered around ${coveredAt}`}
      </p>
      <div className={css.controls}>
        <button
          ref={primary}
          type="button"
          className={css.primary}
          onClick={running ? onPause : onResume}
        >
          {running ? (
            <IconPlayerPause aria-hidden="true" size={20} stroke={1.75} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} stroke={1.75} />
          )}
          {running ? "Pause" : "Resume"}
        </button>
        <button type="button" className={css.secondary} onClick={onStop}>
          <IconPlayerStop aria-hidden="true" size={20} stroke={1.75} />
          Stop
        </button>
        <button type="button" className={css.secondary} onClick={() => onDone(focusTask)}>
          <IconCheck aria-hidden="true" size={20} stroke={1.75} />
          Mark done
        </button>
      </div>
    </section>
  )
}
