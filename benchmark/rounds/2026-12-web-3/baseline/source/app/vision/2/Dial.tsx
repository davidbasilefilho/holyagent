"use client"

import type { PointerEvent, RefObject } from "react"
import { useEffect, useId } from "react"

import {
  type FocusSession,
  type Lane,
  type Placement,
  type Task,
  type TimerState,
  DAY_END,
  DAY_START,
  focusedMs,
  minuteOfDay,
  sessionMs,
} from "../../../lib/tide"
import { C, R, angleOf, arcPath, degreesOf, laneRadii, moonPath, polar, sectorPath } from "./geometry"
import styles from "./vision.module.css"
import { TAG_COLOR } from "./kinds"

const HOURS = Array.from({ length: 24 }, (_, hour) => {
  const angle = angleOf(hour * 60)
  const major = hour % 6 === 0
  const [x0, y0] = polar(major ? R.tickMajor : R.tickInner, angle)
  const [x1, y1] = polar(R.tickOuter, angle)
  const [nx, ny] = polar(R.numerals, angle)
  return { hour, major, x0, y0, x1, y1, nx, ny }
})

const QUARTERS = Array.from({ length: 96 }, (_, index) => index)
  .filter((index) => index % 4 !== 0)
  .map((index) => {
    const angle = angleOf(index * 15)
    const [x0, y0] = polar(R.tickOuter - 5, angle)
    const [x1, y1] = polar(R.tickOuter, angle)
    return { index, x0, y0, x1, y1 }
  })

const DAY_BAND = sectorPath(R.bandInner, R.bandOuter, DAY_START, DAY_END, 0)
const NIGHT_BAND_LATE = sectorPath(R.bandInner, R.bandOuter, DAY_END, 24 * 60, 0)
const NIGHT_BAND_EARLY = sectorPath(R.bandInner, R.bandOuter, 0, DAY_START, 0)

export interface MoonText {
  readonly top: string
  readonly digits: string
  readonly sub: string
  /** Hide the digits (before hydration) while keeping the layout. */
  readonly digitsHidden?: boolean
}

export interface DialProps {
  readonly tasks: readonly (Task & { start: number })[]
  readonly lanes: ReadonlyMap<string, Lane>
  readonly sessions: readonly FocusSession[]
  readonly timer: TimerState
  readonly now: number | null
  readonly placement: Placement | null
  readonly selectedId: string | null
  readonly svgRef: RefObject<SVGSVGElement | null>
  readonly label: string
  /** Lit fraction of the moon, already eased. */
  readonly moonFraction: number
  readonly moonOver: boolean
  readonly moonText: MoonText
  /** Changes when a focus session starts, to replay the glow. */
  readonly pulseKey: string | null
  readonly onArcPointerDown: (taskId: string, event: PointerEvent<HTMLElement>) => void
  readonly onArcSelect: (taskId: string) => void
}

const safe = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "")

function taskIdFrom(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  const holder = target.closest("[data-task]")
  return holder?.getAttribute("data-task") ?? null
}

/** The 24-hour dial: tasks as arcs, the now hand, focus traces and the moon in the middle. */
export function Dial(props: DialProps) {
  const {
    tasks,
    lanes,
    sessions,
    timer,
    now,
    placement,
    selectedId,
    svgRef,
    label,
    moonFraction,
    moonOver,
    moonText,
    pulseKey,
  } = props
  const uid = safe(useId())
  const textId = `${uid}-moon-text`
  const litClipId = `${uid}-moon-lit`

  // A touch that lands on an arc drags it instead of scrolling the page; elsewhere the dial scrolls.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onTouchStart = (event: TouchEvent) => {
      if (taskIdFrom(event.target)) event.preventDefault()
    }
    svg.addEventListener("touchstart", onTouchStart, { passive: false })
    return () => svg.removeEventListener("touchstart", onTouchStart)
  }, [svgRef])

  const nowMin = now === null ? null : minuteOfDay(now)
  const lit = moonPath(C, C, R.moon, moonFraction)

  // Pressing an arc starts a drag (moved past a few pixels) or, released in place, selects its row.
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const id = taskIdFrom(event.target)
    if (!id) return
    const { clientX, clientY, pointerId } = event
    const onUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== pointerId) return
      window.removeEventListener("pointerup", onUp)
      if (Math.hypot(up.clientX - clientX, up.clientY - clientY) < 4) props.onArcSelect(id)
    }
    window.addEventListener("pointerup", onUp)
    props.onArcPointerDown(id, event as unknown as PointerEvent<HTMLElement>)
  }

  const running = timer.status !== "idle" && timer.sessionStartMin !== null
  const liveSessionMin = running ? sessionMs(timer, now) / 60_000 : 0

  const previewRadii = placement ? { inner: R.bandInner - 6, outer: R.bandOuter + 6 } : null

  return (
    <svg
      ref={svgRef}
      className={styles.dialSvg}
      viewBox="0 0 1000 1000"
      role="img"
      aria-label={label}
      onPointerDown={onPointerDown}
    >
      <defs>
        <clipPath id={litClipId}>{lit ? <path d={lit} /> : <rect width="0" height="0" />}</clipPath>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="55%" stopColor="#ECE9F7" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ECE9F7" stopOpacity="0" />
        </radialGradient>
        <g id={textId}>
          <text className={styles.moonTop} x={C} y={C - 78} textAnchor="middle">
            {moonText.top}
          </text>
          <text
            className={`${styles.moonDigits} ${moonText.digits.length > 6 ? styles.moonDigitsLong : ""}`}
            x={C}
            y={C + 30}
            textAnchor="middle"
            opacity={moonText.digitsHidden ? 0 : 1}
          >
            {moonText.digits}
          </text>
          <text className={styles.moonSub} x={C} y={C + 76} textAnchor="middle">
            {moonText.sub}
          </text>
        </g>
      </defs>

      <g aria-hidden="true">
        {/* The band: the planner's day (06:00 to 23:00) a shade lighter than the night. */}
        <path d={NIGHT_BAND_EARLY} className={styles.bandNight} />
        <path d={NIGHT_BAND_LATE} className={styles.bandNight} />
        <path d={DAY_BAND} className={styles.bandDay} />
        <circle cx={C} cy={C} r={R.bandOuter} className={styles.bandEdge} />
        <circle cx={C} cy={C} r={R.bandInner} className={styles.bandEdge} />

        {QUARTERS.map((tick) => (
          <line key={tick.index} x1={tick.x0} y1={tick.y0} x2={tick.x1} y2={tick.y1} className={styles.tickQuarter} />
        ))}
        {HOURS.map((tick) => (
          <line
            key={tick.hour}
            x1={tick.x0}
            y1={tick.y0}
            x2={tick.x1}
            y2={tick.y1}
            className={tick.major ? styles.tickMajor : styles.tickHour}
          />
        ))}
        {HOURS.map((tick) => (
          <text
            key={tick.hour}
            x={tick.nx}
            y={tick.ny}
            dy="0.35em"
            textAnchor="middle"
            className={`${styles.numeral} ${tick.hour % 3 === 0 ? styles.numeralThird : ""} ${tick.major ? styles.numeralMajor : ""}`}
          >
            {tick.hour}
          </text>
        ))}

        {/* Finished focus sessions, a thin trace inside the band where they happened. */}
        {sessions.map((session) => (
          <path
            key={session.id}
            d={arcPath(R.trace, session.startMin, session.startMin + Math.max(1, session.seconds / 60))}
            className={styles.trace}
          />
        ))}
        {running && timer.sessionStartMin !== null ? (
          <path
            d={arcPath(R.trace, timer.sessionStartMin, timer.sessionStartMin + Math.max(0.5, liveSessionMin))}
            className={styles.traceLive}
          />
        ) : null}

        {/* Tasks */}
        {tasks.map((task) => {
          const lane = lanes.get(task.id) ?? { lane: 0, lanes: 1 }
          const { inner, outer } = laneRadii(lane.lane, lane.lanes)
          const focusedMin = focusedMs(task, timer, now) / 60_000
          const progress = Math.min(task.duration, focusedMin)
          const over = Math.max(0, focusedMin - task.duration)
          const timed = timer.taskId === task.id
          const maskId = `${uid}-grow-${safe(task.id)}`
          const mid = (inner + outer) / 2
          const maskWidth = 2 * (outer + 22 - mid)
          const dragging = placement?.taskId === task.id
          return (
            <g
              key={`${task.id}@${task.start}`}
              data-task={task.id}
              mask={`url(#${maskId})`}
              className={`${styles.arc} ${task.done ? styles.arcDone : ""} ${dragging ? styles.arcLifted : ""}`}
              style={{ color: TAG_COLOR[task.tag] }}
            >
              <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
                <path
                  d={arcPath(mid, task.start - 3, task.start + task.duration + Math.min(over, 1400) + 3)}
                  className={styles.growMask}
                  strokeWidth={maskWidth}
                  pathLength={1}
                />
              </mask>
              <path d={sectorPath(inner, outer, task.start, task.start + task.duration)} className={styles.arcTrack} />
              {progress > 0.2 ? (
                <path
                  d={sectorPath(inner, outer, task.start, task.start + progress)}
                  className={styles.arcFocused}
                />
              ) : null}
              {timed && progress < task.duration ? (
                <line
                  x1={polar(inner - 2, angleOf(task.start + progress))[0]}
                  y1={polar(inner - 2, angleOf(task.start + progress))[1]}
                  x2={polar(outer + 2, angleOf(task.start + progress))[0]}
                  y2={polar(outer + 2, angleOf(task.start + progress))[1]}
                  className={styles.arcEdge}
                />
              ) : null}
              {over > 0.2 ? (
                <path
                  d={arcPath(outer + 11, task.start + task.duration, task.start + task.duration + Math.min(over, 1400))}
                  className={styles.overTrace}
                />
              ) : null}
              {task.done ? (
                <g
                  transform={`translate(${polar(mid, angleOf(task.start + task.duration / 2)).join(" ")})`}
                  className={styles.doneMark}
                >
                  <circle r={15} />
                  <path d="M -6.5 0.5 L -2 5 L 7 -5" />
                </g>
              ) : null}
              {selectedId === task.id ? (
                <path
                  d={sectorPath(inner - 5, outer + 5, task.start - 1.2, task.start + task.duration + 1.2, 12)}
                  className={styles.arcSelected}
                />
              ) : null}
            </g>
          )
        })}

        {/* The drag preview, drawn at midnight and turned into place so it rotates as it moves. */}
        {placement && previewRadii ? (
          <g
            className={`${styles.preview} ${placement.mode === "keyboard" ? styles.previewKeyboard : ""} ${placement.overTimeline ? "" : styles.previewAway}`}
            style={{ transform: `rotate(${(placement.minute / 1440) * 360}deg)` }}
          >
            <path
              d={sectorPath(previewRadii.inner, previewRadii.outer, 0, placement.duration, 14)}
              className={styles.previewArc}
            />
          </g>
        ) : null}

        {/* The moon */}
        {pulseKey ? <circle key={pulseKey} cx={C} cy={C} r={R.moon + 70} fill={`url(#${uid}-glow)`} className={styles.pulse} /> : null}
        <circle cx={C} cy={C} r={R.moon} className={styles.moonDark} />
        {lit ? <path d={lit} className={styles.moonLit} /> : null}
        {moonOver ? <circle cx={C} cy={C} r={R.moon + 13} className={styles.moonHalo} /> : null}
        <use href={`#${textId}`} className={styles.moonInkLight} />
        <use href={`#${textId}`} className={styles.moonInkDark} clipPath={`url(#${litClipId})`} />

        {/* Now */}
        {nowMin !== null ? (
          <g className={styles.hand} style={{ transform: `rotate(${degreesOf(nowMin) + 180}deg)` }}>
            <line x1={C} y1={C + R.moon + 16} x2={C} y2={C + R.tickOuter + 6} className={styles.handLine} />
            <circle cx={C} cy={C + R.tickOuter + 6} r={9} className={styles.handTip} />
          </g>
        ) : null}
      </g>
    </svg>
  )
}
