"use client"

/**
 * The Moonpool dial: the day window as a ring, hour ticks around it, today's tasks as arcs,
 * a sweep that grows while the timer runs, a "now" hand and a trail of finished sessions.
 */

import { IconMoon } from "@tabler/icons-react"
import { useState } from "react"
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  RefObject,
} from "react"

import { DAY_END_MIN, DAY_START_MIN, TAG_LABELS, type FocusSession, type Task } from "../../_tide/data"
import {
  layoutLanes,
  liveStretch,
  taskProgress,
  type LaidOutTask,
  type Timer,
} from "../../_tide/store"
import { clamp, formatClock, hoursBetween, minuteOfDay, speakDuration } from "../../_tide/time"
import styles from "./dial.module.css"
import {
  ACTIVE_COLOR,
  BAND,
  CENTER,
  RADIUS,
  TAG_COLOR,
  VIEW,
  arcPath,
  arcShare,
  laneRing,
  minuteToDeg,
  polar,
  ringArc,
} from "./geometry"

/** A task shown where it would land: under a dragged pointer or while placing with the keys. */
export interface DialPreview {
  readonly task: Task
  readonly start: number
  /** True when the keyboard placement owns it, which makes it a focusable slider. */
  readonly keyboard: boolean
}

interface DialProps {
  readonly tasks: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: Timer
  readonly now: number | null
  readonly selectedId: string | null
  readonly draggingId: string | null
  readonly preview: DialPreview | null
  readonly svgRef: RefObject<SVGSVGElement | null>
  readonly onSelect: (id: string) => void
  readonly onArcPointerDown: (id: string, event: ReactPointerEvent<SVGGElement>) => void
  readonly onArcKeyDown: (id: string, event: ReactKeyboardEvent<SVGGElement>) => void
  readonly onGhostKeyDown: (event: ReactKeyboardEvent<SVGGElement>) => void
  /** The timer and its controls, which sit in the middle of the ring. */
  readonly center: ReactNode
}

// The ticks never change, so their paths are built once.
const HOURS = hoursBetween()
const MINOR_TICKS = (() => {
  let d = ""
  for (let minute = DAY_START_MIN; minute <= DAY_END_MIN; minute += 15) {
    if (minute % 60 === 0) continue
    const deg = minuteToDeg(minute)
    const a = polar(RADIUS.tickOuter - 3, deg)
    const b = polar(RADIUS.tickInner + 3, deg)
    d += `M${a.x.toFixed(2)} ${a.y.toFixed(2)}L${b.x.toFixed(2)} ${b.y.toFixed(2)}`
  }
  return d
})()
const HOUR_TICKS = (() => {
  let d = ""
  for (const minute of HOURS) {
    const deg = minuteToDeg(minute)
    const a = polar(RADIUS.tickOuter, deg)
    const b = polar(RADIUS.tickInner - 2, deg)
    d += `M${a.x.toFixed(2)} ${a.y.toFixed(2)}L${b.x.toFixed(2)} ${b.y.toFixed(2)}`
  }
  return d
})()
const WINDOW_TRACK = arcPath(RADIUS.tasks, DAY_START_MIN, DAY_END_MIN)
const TRAIL_TRACK = arcPath(RADIUS.trail, DAY_START_MIN, DAY_END_MIN)
const SWEEP_TRACK = arcPath(RADIUS.sweep, DAY_START_MIN, DAY_END_MIN)

function arcLabel(task: Task, active: string | null): string {
  const start = task.start ?? 0
  const parts = [
    task.title,
    TAG_LABELS[task.tag],
    `${formatClock(start)} to ${formatClock(start + task.durationMin)}`,
    speakDuration(task.durationMin),
  ]
  const focused = Math.floor(task.focusedSec / 60)
  if (focused > 0) parts.push(`${speakDuration(focused)} focused`)
  if (task.done) parts.push("done")
  if (active !== null) parts.push(active)
  return parts.join(", ")
}

interface TaskArcProps {
  readonly laid: LaidOutTask
  readonly index: number
  readonly share: number
  readonly status: "running" | "paused" | null
  readonly selected: boolean
  readonly dragging: boolean
  readonly onSelect: (id: string) => void
  readonly onPeek: (id: string | null) => void
  readonly onPointerDown: (id: string, event: ReactPointerEvent<SVGGElement>) => void
  readonly onKeyDown: (id: string, event: ReactKeyboardEvent<SVGGElement>) => void
}

/** One task as a vessel on the ring: an outline that fills like a rising tide as focus is logged. */
function TaskArc({
  laid,
  index,
  share,
  status,
  selected,
  dragging,
  onSelect,
  onPeek,
  onPointerDown,
  onKeyDown,
}: TaskArcProps) {
  const { task, start, end, lane, lanes } = laid
  const { radius, width } = laneRing(lane, lanes)
  const arc = ringArc(radius, start, end, width)
  const halo = ringArc(radius, start, end, width + 9)
  const hit = ringArc(radius, start, end, width + 8, false)
  const color = status === null ? TAG_COLOR[task.tag] : ACTIVE_COLOR
  const fillLength = arcShare(arc, task.done ? 1 : share)
  // A moved task draws in again, and flipping between two identical animations restarts it
  // without remounting the element, so keyboard focus stays on the arc.
  const [seenStart, setSeenStart] = useState(start)
  const [flip, setFlip] = useState(false)
  const [redrawn, setRedrawn] = useState(false)
  if (seenStart !== start) {
    setSeenStart(start)
    setFlip(!flip)
    setRedrawn(true)
  }
  const drawClass = flip ? styles.drawB : styles.drawA
  const delay = redrawn ? "0ms" : `${index * 80}ms`
  const common = {
    cx: CENTER,
    cy: CENTER,
    r: radius,
    transform: `rotate(${arc.rotate} ${CENTER} ${CENTER})`,
    fill: "none",
  } as const
  const dash = (length: number) => `${length} ${arc.gap}`
  const drawVars = {
    "--hidden": arc.hidden,
    "--shown": arc.shown,
    "--delay": delay,
  } as CSSProperties
  const statusText =
    status === "running" ? "focus running" : status === "paused" ? "focus paused" : null
  return (
    <g
      className={styles.arc}
      // An SVG group cannot be a <button>, so the role is what makes the arc a control.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="button"
      tabIndex={0}
      aria-label={arcLabel(task, statusText)}
      aria-describedby="mp-dial-help"
      aria-current={selected ? "true" : undefined}
      data-arc={task.id}
      data-selected={selected ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-active={status ?? undefined}
      data-dragging={dragging ? "" : undefined}
      onClick={() => onSelect(task.id)}
      onFocus={() => onSelect(task.id)}
      onKeyDown={(event) => onKeyDown(task.id, event)}
      onPointerDown={(event) => onPointerDown(task.id, event)}
      onPointerEnter={(event) => onPeek(event.pointerType === "mouse" ? task.id : null)}
      onPointerLeave={() => onPeek(null)}
    >
      <circle
        {...common}
        className={styles.hit}
        transform={`rotate(${hit.rotate} ${CENTER} ${CENTER})`}
        strokeWidth={width + 8}
        strokeDasharray={`${hit.length} ${hit.gap}`}
        strokeDashoffset={hit.shown}
      />
      <circle
        {...common}
        transform={`rotate(${halo.rotate} ${CENTER} ${CENTER})`}
        className={styles.halo}
        strokeWidth={width + 9}
        strokeDasharray={dash(halo.length)}
        strokeDashoffset={halo.shown}
        strokeLinecap="round"
      />
      {status === null ? null : (
        <circle
          {...common}
          className={`${styles.glow} ${status === "running" ? styles.pulse : ""}`}
          stroke={ACTIVE_COLOR}
          strokeWidth={width}
          strokeDasharray={dash(arc.length)}
          strokeDashoffset={arc.shown}
          strokeLinecap="round"
          filter="url(#mp-glow)"
        />
      )}
      <circle
        {...common}
        className={`${styles.vessel} ${drawClass}`}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dash(arc.length)}
        style={{ ...drawVars, strokeDashoffset: arc.shown }}
      />
      <circle
        {...common}
        className={`${styles.hollow} ${drawClass}`}
        strokeWidth={width - 3.2}
        strokeLinecap="round"
        strokeDasharray={dash(arc.length)}
        style={{ ...drawVars, strokeDashoffset: arc.shown }}
      />
      <circle
        {...common}
        className={`${styles.tint} ${drawClass}`}
        stroke={color}
        strokeWidth={width - 3.2}
        strokeLinecap="round"
        strokeDasharray={dash(arc.length)}
        style={{ ...drawVars, strokeDashoffset: arc.shown }}
      />
      {fillLength > 0 ? (
        <circle
          {...common}
          className={`${styles.tide} ${drawClass}`}
          stroke={color}
          strokeWidth={width - 3.2}
          strokeLinecap="round"
          style={{
            ...drawVars,
            strokeDasharray: dash(fillLength),
            strokeDashoffset: arc.shown,
          }}
        />
      ) : null}
    </g>
  )
}

export function Dial({
  tasks,
  sessions,
  timer,
  now,
  selectedId,
  draggingId,
  preview,
  svgRef,
  onSelect,
  onArcPointerDown,
  onArcKeyDown,
  onGhostKeyDown,
  center,
}: DialProps) {
  const laid = layoutLanes(tasks)
  const [peekId, setPeekId] = useState<string | null>(null)
  const peeked = draggingId === null ? (laid.find((item) => item.task.id === peekId) ?? null) : null
  const peekPoint =
    peeked === null
      ? null
      : polar(RADIUS.tickOuter, minuteToDeg(peeked.start + peeked.task.durationMin / 2))
  const selected = laid.find((item) => item.task.id === selectedId) ?? null
  const beamDeg = selected === null ? 0 : minuteToDeg(selected.start + selected.task.durationMin / 2)
  const nowMin = now === null ? null : minuteOfDay(now)
  const nowOutside = nowMin !== null && (nowMin < DAY_START_MIN || nowMin > DAY_END_MIN)
  const handDeg = nowMin === null ? 0 : minuteToDeg(nowMin)
  const stretch = liveStretch(timer, now)
  const sweepFrom = stretch === null ? 0 : clamp(stretch.startMin, DAY_START_MIN, DAY_END_MIN)
  const sweepTo = stretch === null ? 0 : clamp(stretch.endMin, DAY_START_MIN, DAY_END_MIN)
  const sweep = stretch !== null && sweepTo >= sweepFrom ? ringArc(RADIUS.sweep, sweepFrom, sweepTo, 5) : null
  const previewTask = preview === null ? null : preview.task
  const previewArc =
    preview === null || previewTask === null
      ? null
      : ringArc(RADIUS.tasks, preview.start, preview.start + previewTask.durationMin, BAND)
  const previewHalo =
    preview === null || previewTask === null
      ? null
      : ringArc(RADIUS.tasks, preview.start, preview.start + previewTask.durationMin, BAND + 9)

  return (
    <div className={styles.box} data-dragging={draggingId === null ? undefined : ""}>
      <svg
        ref={svgRef}
        className={styles.svg}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="group"
        aria-label={`Today's tide, ${formatClock(DAY_START_MIN)} to ${formatClock(DAY_END_MIN)}`}
      >
        <defs>
          <filter id="mp-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <radialGradient id="mp-pool" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#12465a" stopOpacity="0.55" />
            <stop offset="62%" stopColor="#0b2a3b" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#06131f" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="mp-beam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#7ff3ff" stopOpacity="0" />
            <stop offset="62%" stopColor="#7ff3ff" stopOpacity="0.17" />
            <stop offset="100%" stopColor="#7ff3ff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g aria-hidden="true">
          <circle cx={CENTER} cy={CENTER} r={RADIUS.tasks + BAND / 2 + 6} fill="url(#mp-pool)" />
          <circle className={styles.ripple} cx={CENTER} cy={CENTER} r={152} />
          <circle className={styles.ripple} cx={CENTER} cy={CENTER} r={128} />
          <path className={styles.track} d={SWEEP_TRACK} strokeWidth={5} />
          <path className={styles.track} d={WINDOW_TRACK} strokeWidth={BAND + 8} />
          <path className={styles.trailTrack} d={TRAIL_TRACK} strokeWidth={7} />
          <path className={styles.minorTicks} d={MINOR_TICKS} />
          <path className={styles.hourTicks} d={HOUR_TICKS} />
          {HOURS.map((minute) => {
            const point = polar(RADIUS.hourLabel, minuteToDeg(minute))
            const hour = minute / 60
            return (
              <text
                key={minute}
                className={styles.hourLabel}
                data-keep={(hour - 7) % 3 === 0 ? "" : undefined}
                x={point.x}
                y={point.y}
              >
                {String(hour).padStart(2, "0")}
              </text>
            )
          })}
          <g className={styles.beam} style={{ transform: `rotate(${beamDeg}deg)`, opacity: selected === null ? 0 : 1 }}>
            <path d={`M${CENTER} ${CENTER}L${CENTER - 30} 62L${CENTER + 30} 62Z`} fill="url(#mp-beam)" />
          </g>
          {sessions.map((session, index) => {
            const startMin = session.startMin
            const endMin = startMin + session.durationSec / 60
            if (endMin < DAY_START_MIN || startMin > DAY_END_MIN) return null
            const arc = ringArc(
              RADIUS.trail,
              clamp(startMin, DAY_START_MIN, DAY_END_MIN),
              clamp(endMin, DAY_START_MIN, DAY_END_MIN),
              7,
            )
            return (
              <circle
                key={session.id}
                className={`${styles.trail} ${styles.drawA}`}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS.trail}
                fill="none"
                transform={`rotate(${arc.rotate} ${CENTER} ${CENTER})`}
                strokeWidth={7}
                strokeLinecap="round"
                strokeDasharray={`${arc.length} ${arc.gap}`}
                style={
                  {
                    "--hidden": arc.hidden,
                    "--shown": arc.shown,
                    "--delay": `${300 + index * 80}ms`,
                    strokeDashoffset: arc.shown,
                  } as CSSProperties
                }
              />
            )
          })}
        </g>

        {laid.map((item, index) => {
          const status =
            timer.status !== "idle" && timer.taskId === item.task.id ? timer.status : null
          return (
            <TaskArc
              key={item.task.id}
              laid={item}
              index={index}
              share={taskProgress(item.task, timer, now)}
              status={status}
              selected={item.task.id === selectedId}
              dragging={item.task.id === draggingId}
              onSelect={onSelect}
              onPeek={setPeekId}
              onPointerDown={onArcPointerDown}
              onKeyDown={onArcKeyDown}
            />
          )
        })}

        {preview === null || previewTask === null || previewArc === null || previewHalo === null ? null : (
          <g
            className={styles.ghost}
            role={preview.keyboard ? "slider" : undefined}
            tabIndex={preview.keyboard ? 0 : undefined}
            aria-hidden={preview.keyboard ? undefined : true}
            aria-label={preview.keyboard ? `Start time of ${previewTask.title}` : undefined}
            aria-orientation={preview.keyboard ? "horizontal" : undefined}
            aria-valuemin={preview.keyboard ? DAY_START_MIN : undefined}
            aria-valuemax={preview.keyboard ? DAY_END_MIN - previewTask.durationMin : undefined}
            aria-valuenow={preview.keyboard ? preview.start : undefined}
            aria-valuetext={
              preview.keyboard
                ? `${formatClock(preview.start)} to ${formatClock(preview.start + previewTask.durationMin)}`
                : undefined
            }
            data-ghost=""
            onKeyDown={preview.keyboard ? onGhostKeyDown : undefined}
          >
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS.tasks}
              fill="none"
              transform={`rotate(${previewHalo.rotate} ${CENTER} ${CENTER})`}
              className={styles.ghostHalo}
              strokeWidth={BAND + 9}
              strokeLinecap="round"
              strokeDasharray={`${previewHalo.length} ${previewHalo.gap}`}
              strokeDashoffset={previewHalo.shown}
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS.tasks}
              fill="none"
              transform={`rotate(${previewArc.rotate} ${CENTER} ${CENTER})`}
              className={styles.ghostBody}
              stroke={TAG_COLOR[previewTask.tag]}
              strokeWidth={BAND}
              strokeLinecap="round"
              strokeDasharray={`${previewArc.length} ${previewArc.gap}`}
              strokeDashoffset={previewArc.shown}
            />
          </g>
        )}

        <g aria-hidden="true">
          {sweep === null ? null : (
            <g key={timer.status === "running" ? timer.stretchStartedAt : "idle"}>
              <circle
                className={`${styles.sweepGlow} ${styles.pulse}`}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS.sweep}
                fill="none"
                transform={`rotate(${sweep.rotate} ${CENTER} ${CENTER})`}
                strokeWidth={9}
                strokeLinecap="round"
                style={{
                  strokeDasharray: `${sweep.length} ${sweep.gap}`,
                  strokeDashoffset: sweep.shown,
                }}
                filter="url(#mp-glow)"
              />
              <circle
                className={styles.sweep}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS.sweep}
                fill="none"
                transform={`rotate(${sweep.rotate} ${CENTER} ${CENTER})`}
                strokeWidth={5}
                strokeLinecap="round"
                style={
                  {
                    strokeDasharray: `${sweep.length} ${sweep.gap}`,
                    "--hidden": sweep.hidden,
                    "--shown": sweep.shown,
                    "--delay": "0ms",
                    strokeDashoffset: sweep.shown,
                  } as CSSProperties
                }
              />
            </g>
          )}
          <g
            className={styles.hand}
            data-outside={nowOutside ? "" : undefined}
            style={{ transform: `rotate(${handDeg}deg)`, opacity: nowMin === null ? 0 : undefined }}
          >
            <line x1={CENTER} y1={CENTER - RADIUS.handInner} x2={CENTER} y2={CENTER - RADIUS.tickOuter + 2} />
            <circle cx={CENTER} cy={CENTER - RADIUS.sweep} r={6} />
          </g>
          <IconMoon className={styles.moonMark} x={CENTER - 10} y={17} size={20} stroke={1.5} />
        </g>
      </svg>
      <p id="mp-dial-help" className={styles.srOnly}>
        Each arc is a task placed around the clock face. Press Enter on an arc to move it with the
        arrow keys, Page Up or Page Down for an hour, Enter to place and Escape to cancel.
      </p>
      <div className={styles.center}>{center}</div>
      {peeked === null || peekPoint === null ? null : (
        <div
          className={styles.peek}
          style={
            {
              "--x": `${(peekPoint.x / VIEW) * 100}%`,
              "--y": `${(peekPoint.y / VIEW) * 100}%`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <span className={styles.peekTitle}>{peeked.task.title}</span>
          <span className={styles.peekTime}>
            {formatClock(peeked.start)} to {formatClock(peeked.end)}
          </span>
        </div>
      )}
    </div>
  )
}
