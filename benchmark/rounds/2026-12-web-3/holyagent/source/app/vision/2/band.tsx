"use client"

import { IconChevronLeft, IconChevronRight, IconClockHour3 } from "@tabler/icons-react"
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react"

import { DAY_END, DAY_START, formatClock, scheduledTasks, type Task } from "../../tide/data"
import type { TimerState } from "../../tide/use-tide"
import { Block } from "./block"
import { BAND_WIDTH, HOURS, PPM, describeTarget, hourLabel, xOf } from "./geometry"
import type { Origin, Session } from "./use-placement"

import styles from "./band.module.css"
import controls from "./controls.module.css"

interface BandProps {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  readonly selectedId: string | null
  readonly session: Session | null
  /** The task that was just placed, so its block glides in. */
  readonly arrivedId: string | null
  /** The current time in minutes after midnight, or `null` before the browser knows it. */
  readonly now: number | null
  readonly smooth: boolean
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly frameRef: RefObject<HTMLDivElement | null>
  readonly hintId: string
  readonly onSelect: (id: string) => void
  readonly onPointerDown: (
    event: ReactPointerEvent<HTMLElement>,
    id: string,
    origin: Origin,
  ) => void
  readonly onPickUp: (id: string, origin: Origin) => void
  /** The task bar, shown under the band. */
  readonly children: ReactNode
}

/** The timeline band: hours across, scrolling sideways inside the band, never the page. */
export function Band({
  tasks,
  timer,
  selectedId,
  session,
  arrivedId,
  now,
  smooth,
  scrollerRef,
  frameRef,
  hintId,
  onSelect,
  onPointerDown,
  onPickUp,
  children,
}: BandProps) {
  const scheduled = scheduledTasks(tasks)
  const nowInDay = now !== null && now >= DAY_START && now <= DAY_END
  const behavior = smooth ? "smooth" : "auto"
  const target = session?.target
  const preview = target?.kind === "band" ? target : null
  const blocked = preview !== null && preview.blockedBy.length > 0

  function scrollPage(direction: -1 | 1) {
    const scroller = scrollerRef.current
    if (!scroller) return
    scroller.scrollBy({ left: direction * scroller.clientWidth * 0.75, behavior })
  }

  function scrollToNow() {
    const scroller = scrollerRef.current
    if (!scroller || now === null) return
    scroller.scrollTo({ left: Math.max(0, xOf(now) - scroller.clientWidth / 3), behavior })
  }

  return (
    <section className={styles.timeline} aria-labelledby="timeline-heading">
      <div className={styles.head}>
        <h2 id="timeline-heading" className={styles.heading}>
          Timeline
        </h2>
        <p className={styles.span}>
          {formatClock(DAY_START)} to {formatClock(DAY_END)}
        </p>
        <div className={styles.nav}>
          <button type="button" className={controls.button} onClick={() => scrollPage(-1)}>
            <IconChevronLeft size={18} stroke={2} aria-hidden="true" />
            Earlier
          </button>
          <button type="button" className={controls.button} onClick={() => scrollPage(1)}>
            Later
            <IconChevronRight size={18} stroke={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={!nowInDay}
            onClick={scrollToNow}
          >
            <IconClockHour3 size={18} stroke={2} aria-hidden="true" />
            Now
          </button>
        </div>
      </div>

      <div className={styles.frame} ref={frameRef} data-active={session ? "" : undefined}>
        <div className={styles.waves} aria-hidden="true">
          <span className={styles.waveBack} />
          <span className={styles.waveFront} />
        </div>
        <section
          className={styles.scroller}
          ref={scrollerRef}
          aria-label="Today's timeline, scrolls sideways"
          // A scrolling region must be reachable by keyboard, or its far end cannot be read.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
        >
          <div className={styles.track} style={{ width: BAND_WIDTH }}>
            <div className={styles.ruler} aria-hidden="true">
              {HOURS.map((hour) => (
                <span key={hour} className={styles.tick} style={{ left: xOf(hour) }}>
                  <span className={styles.tickLabel}>{hourLabel(hour)}</span>
                </span>
              ))}
            </div>
            <div className={styles.lane}>
              {scheduled.map((task) => (
                <Block
                  key={task.id}
                  task={task}
                  start={task.start ?? DAY_START}
                  timer={timer}
                  selected={selectedId === task.id}
                  lifted={session?.id === task.id}
                  arrived={arrivedId === task.id}
                  hintId={hintId}
                  onSelect={onSelect}
                  onPointerDown={onPointerDown}
                  onPickUp={onPickUp}
                />
              ))}
              {preview && session ? (
                <div
                  className={styles.preview}
                  data-blocked={blocked || undefined}
                  style={{ translate: `${xOf(preview.start)}px 0`, width: session.minutes * PPM }}
                  aria-hidden="true"
                >
                  {session.minutes * PPM >= 80 ? (
                    <span className={styles.previewTime}>{formatClock(preview.start)}</span>
                  ) : null}
                </div>
              ) : null}
              {nowInDay ? (
                <div className={styles.now} style={{ translate: `${xOf(now)}px 0` }}>
                  <span className={controls.srOnly}>Now, {formatClock(now)}</span>
                  <span className={styles.nowTag} aria-hidden="true">
                    Now
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </section>
        {session && target && target.kind !== "none" ? (
          <p className={styles.status} aria-hidden="true">
            {describeTarget(target, session.minutes)}
          </p>
        ) : null}
        {!session && scheduled.length === 0 ? (
          <p className={styles.empty}>The band is clear. Drag a chip up from the shelf.</p>
        ) : null}
      </div>

      {children}
    </section>
  )
}
