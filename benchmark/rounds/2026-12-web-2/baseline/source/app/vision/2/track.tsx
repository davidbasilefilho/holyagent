"use client"

import { IconCurrentLocation, IconGripVertical } from "@tabler/icons-react"
import { type RefObject, useEffect } from "react"

import {
  DAY_END,
  DAY_START,
  formatClock,
  formatDuration,
  layoutLanes,
  minuteOfDay,
  prefersReducedMotion,
  type ScheduleDrag,
  TAG_LABEL,
  taskProgress,
  taskRemainingMs,
  useTide,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { cx, LANE_H, PX, TAG_CODE, TAPE_W, tagVar, xOf } from "./signal-lib"

interface TrackProps {
  readonly className?: string
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly tapeRef: RefObject<HTMLDivElement | null>
  readonly drag: ScheduleDrag
  readonly now: number | null
  readonly selectedId: string | null
  readonly onSelect: (id: string) => void
}

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START / 60 + i)
const CH_H = 34

function scrollToNow(scroller: HTMLElement | null, smooth: boolean) {
  if (!scroller) return
  const x = xOf(minuteOfDay(Date.now()))
  scroller.scrollTo({
    left: Math.max(0, x - scroller.clientWidth * 0.3),
    behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
  })
}

/** The tape: time runs left to right, tasks sit on lanes, focus is a square wave below. */
export function Track({ className, scrollerRef, tapeRef, drag, now, selectedId, onSelect }: TrackProps) {
  const tide = useTide()
  const session = drag.drag

  useEffect(() => {
    scrollToNow(scrollerRef.current, false)
  }, [scrollerRef])

  const lanes = layoutLanes(tide.scheduled)
  const laneCount = Math.max(2, ...lanes.map((l) => l.lanes))
  const lanesH = laneCount * LANE_H + 8
  const nowMin = now === null ? null : minuteOfDay(now)
  const nowVisible = nowMin !== null && nowMin >= DAY_START && nowMin <= DAY_END

  const target = session?.target
  const dragTask = session ? tide.getTask(session.taskId) : undefined
  const overTrack = target?.kind === "timeline"

  // The focus trace: a square wave, high while focusing.
  const focus = tide.focus
  const runningStart = focus?.status === "running" ? focus.segmentStartMin : null
  const finished = tide.segments.toSorted((a, b) => a.startMin - b.startMin)
  const hi = 7
  const lo = CH_H - 7
  let wave = `M0 ${lo}`
  for (const s of finished) {
    const a = xOf(s.startMin)
    const b = Math.max(a + 1, xOf(s.endMin))
    wave += ` L${a.toFixed(1)} ${lo} L${a.toFixed(1)} ${hi} L${b.toFixed(1)} ${hi} L${b.toFixed(1)} ${lo}`
  }
  wave += ` L${TAPE_W} ${lo}`
  const runA = runningStart !== null ? xOf(runningStart) : null
  const runB = runningStart !== null && nowMin !== null ? Math.max((runA ?? 0) + 1, xOf(nowMin)) : null
  const focusedToday = finished.reduce((sum, s) => sum + s.endMin - s.startMin, 0)

  return (
    <section className={cx(styles.panel, styles.track, className)} aria-labelledby="sig-track-title">
      <div className={styles.panelHead}>
        <h2 id="sig-track-title" className={styles.panelTitle}>
          <span className={styles.panelIndex}>01</span> Track
        </h2>
        <p className={styles.panelMeta}>
          06:00—24:00 · {tide.scheduled.length} on tape · 15 min grid
        </p>
        <button
          type="button"
          className={styles.keySmall}
          onClick={() => scrollToNow(scrollerRef.current, true)}
        >
          <IconCurrentLocation size={14} aria-hidden="true" /> Now
        </button>
      </div>

      <div className={styles.trackBody}>
        <div className={styles.gutter} aria-hidden="true">
          <span style={{ height: 26 }}>T</span>
          <span style={{ height: lanesH }}>PLAN</span>
          <span style={{ height: CH_H }}>SIG</span>
        </div>
        <div
          ref={scrollerRef}
          className={styles.scroller}
          data-over={overTrack ? "" : undefined}
        >
          <div ref={tapeRef} className={styles.tape} style={{ width: TAPE_W }}>
            <div className={styles.ruler} aria-hidden="true">
              {HOURS.map((h) => (
                <span key={h} className={styles.hour} style={{ left: xOf(h * 60) }}>
                  {String(h % 24).padStart(2, "0")}
                </span>
              ))}
            </div>

            <ol className={styles.lanes} style={{ height: lanesH }} aria-label="Scheduled tasks">
              {lanes.map(({ task, lane }) => {
                const start = task.startMin ?? DAY_START
                const width = Math.max(task.durationMin * PX, 24)
                const isFocus = focus?.taskId === task.id
                const progress = taskProgress(task, focus, now)
                const over = isFocus && taskRemainingMs(task, focus, now) < 0
                const dragging = session?.taskId === task.id
                const span = `${formatClock(start, "24h")}–${formatClock(start + task.durationMin, "24h")}`
                return (
                  <li
                    key={`${task.id}@${start}`}
                    className={styles.block}
                    style={{
                      ...tagVar(task.tag),
                      left: xOf(start),
                      width,
                      top: 4 + lane * LANE_H,
                      height: LANE_H - 6,
                    }}
                    data-done={task.done ? "" : undefined}
                    data-focus={isFocus ? focus?.status : undefined}
                    data-selected={selectedId === task.id ? "" : undefined}
                    data-dragging={dragging ? "" : undefined}
                    data-narrow={width < 70 ? "" : undefined}
                    {...drag.getCardPointerProps(task)}
                  >
                    <button
                      type="button"
                      className={styles.blockGrip}
                      aria-label={`Move ${task.title}, ${span}`}
                      {...drag.getHandleProps(task)}
                    >
                      <IconGripVertical size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={styles.blockMain}
                      onClick={() => onSelect(task.id)}
                      aria-pressed={selectedId === task.id}
                      aria-label={`${task.title}, ${span}, ${TAG_LABEL[task.tag]}, ${formatDuration(task.durationMin)}${task.done ? ", done" : ""}${isFocus ? `, focus ${focus?.status}` : ""}`}
                      title={`${task.title} · ${span}`}
                    >
                      <span className={styles.blockTitle}>{task.title}</span>
                      <span className={styles.blockTime}>
                        {TAG_CODE[task.tag]} {span}
                      </span>
                    </button>
                    <span
                      className={styles.blockProgress}
                      data-over={over ? "" : undefined}
                      style={{ transform: `scaleX(${progress})` }}
                      aria-hidden="true"
                    />
                  </li>
                )
              })}
              {overTrack && dragTask ? (
                <li
                  className={styles.preview}
                  data-drag-preview=""
                  style={{
                    ...tagVar(dragTask.tag),
                    left: xOf(target.minute),
                    width: dragTask.durationMin * PX,
                  }}
                  aria-hidden="true"
                >
                  <span>
                    {formatClock(target.minute, "24h")}
                    <br />
                    {formatClock(target.minute + dragTask.durationMin, "24h")}
                  </span>
                </li>
              ) : null}
            </ol>

            <div className={styles.channel} style={{ height: CH_H }} aria-hidden="true">
              <svg width={TAPE_W} height={CH_H} viewBox={`0 0 ${TAPE_W} ${CH_H}`} className={styles.wave}>
                <path d={wave} className={styles.waveLine} />
                {runA !== null && runB !== null ? (
                  <>
                    <path
                      d={`M${runA} ${lo} L${runA} ${hi} L${runB} ${hi}`}
                      className={styles.waveLive}
                    />
                    <circle cx={runB} cy={hi} r={3} className={styles.waveHead} />
                  </>
                ) : null}
              </svg>
            </div>
            <p className={styles.srOnly}>
              Focused today: {formatDuration(focusedToday)} in {finished.length} sessions
              {focus ? `, plus a ${focus.status} session` : ""}.
            </p>

            {nowVisible && nowMin !== null ? (
              <>
                <div className={styles.elapsed} style={{ width: xOf(nowMin) }} aria-hidden="true" />
                <div
                  className={styles.nowLine}
                  style={{ transform: `translateX(${xOf(nowMin).toFixed(2)}px)` }}
                  aria-hidden="true"
                >
                  <span className={styles.nowFlag}>{formatClock(nowMin, "24h")}</span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
