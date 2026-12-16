"use client"

import { IconAlertTriangle } from "@tabler/icons-react"
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode, RefObject } from "react"

import {
  DAY_END,
  DAY_START,
  SLOT_MINUTES,
  categoryLabel,
  formatClock,
  formatTimer,
  type Task,
} from "../../tide/data"
import {
  useFocusProgress,
  useNowMinutes,
  type FocusProgress,
  type TimerState,
} from "../../tide/use-tide"
import {
  ARC_GAP,
  CENTER,
  CIRCUMFERENCE,
  MIN_HIT,
  RING_R,
  SIZE,
  SPAN,
  describeConflicts,
  describeSlot,
  minutesToAngle,
} from "./geometry"
import type { Preview } from "./use-dial-drag"

import styles from "./dial.module.css"
import theme from "./theme.module.css"

const GAP_DEG = (ARC_GAP / CIRCUMFERENCE) * 360
/** Radius of the progress channel inside an active arc, and its inset from the arc's ends. */
const CHANNEL_R = RING_R + 13
/** Radius of the hour numerals, outside the ticks. */
const LABEL_R = 300
const CHANNEL_INSET_DEG = (7 / CIRCUMFERENCE) * 360

const HOURS = Array.from({ length: SPAN / 60 }, (_, index) => DAY_START / 60 + index)
const LABELLED_HOURS = [6, 9, 12, 15, 18, 21]
const QUARTERS = Array.from({ length: SPAN / SLOT_MINUTES }, (_, index) => {
  return DAY_START + index * SLOT_MINUTES
}).filter((minutes) => minutes % 60 !== 0)

function hourText(hour: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? "AM" : "PM"}`
}

interface ShapeProps {
  readonly r?: number
  readonly rot: number
  readonly len: number
  readonly index: number
  readonly className: string
}

/** One stretch of the ring, drawn as a dashed circle that is turned into place. */
function Shape({ r = RING_R, rot, len, index, className }: ShapeProps) {
  const style = { "--rot": rot, "--len": len, "--i": index } as CSSProperties
  return <circle cx={CENTER} cy={CENTER} r={r} className={className} style={style} />
}

function arcGeometry(radius: number, startDeg: number, spanDeg: number) {
  return { r: radius, rot: startDeg - 90, len: (spanDeg / 360) * 2 * Math.PI * radius }
}

/** Keeps its children upright while the dial turns, at a fixed place on the ring. */
function Upright({
  angle,
  radius,
  rotation,
  children,
}: {
  readonly angle: number
  readonly radius: number
  readonly rotation: number
  readonly children: ReactNode
}) {
  return (
    <g className={styles.orbit} style={{ transform: `rotate(${angle}deg)` }}>
      <g transform={`translate(${CENTER} ${CENTER - radius})`}>
        <g className={styles.upright} style={{ transform: `rotate(${-(angle + rotation)}deg)` }}>
          {children}
        </g>
      </g>
    </g>
  )
}

interface ArcProps {
  readonly task: Task
  readonly index: number
  readonly selected: boolean
  readonly moving: boolean
  readonly focusing: boolean
  readonly progress: FocusProgress
  readonly rotation: number
  readonly describedBy: string
  readonly onSelect: (id: string) => void
  readonly onPointerDown: (event: PointerEvent, id: string) => void
  readonly onKeyDown: (event: KeyboardEvent, task: Task) => void
  readonly onKeyUp: (event: KeyboardEvent) => void
  readonly onBlur: (task: Task) => void
}

function Arc({
  task,
  index,
  selected,
  moving,
  focusing,
  progress,
  rotation,
  describedBy,
  onSelect,
  onPointerDown,
  onKeyDown,
  onKeyUp,
  onBlur,
}: ArcProps) {
  if (task.start === null) return null
  const startDeg = minutesToAngle(task.start) + GAP_DEG / 2
  const spanDeg = (task.minutes / SPAN) * 360 - GAP_DEG
  const body = arcGeometry(RING_R, startDeg, spanDeg)
  const hitLen = Math.max(body.len, MIN_HIT)
  const hit = {
    ...body,
    len: hitLen,
    rot: body.rot - ((hitLen - body.len) / 2 / CIRCUMFERENCE) * 360,
  }
  const channel = arcGeometry(
    CHANNEL_R,
    startDeg + CHANNEL_INSET_DEG,
    spanDeg - CHANNEL_INSET_DEG * 2,
  )
  const filled = arcGeometry(
    CHANNEL_R,
    startDeg + CHANNEL_INSET_DEG,
    (spanDeg - CHANNEL_INSET_DEG * 2) * progress.fraction,
  )
  const midAngle = startDeg + spanDeg / 2

  return (
    <g
      className={`${styles.arc} ${theme.cat}`}
      data-category={task.category}
      data-arc={task.id}
      data-selected={selected || undefined}
      data-moving={moving || undefined}
      data-done={task.done || undefined}
      // An arc is drawn in SVG, where a group can be a button only through its role.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-describedby={describedBy}
      aria-label={`${index + 1}. ${task.title}, ${describeSlot(task.start, task.minutes)}, ${categoryLabel(task.category)}${task.done ? ", done" : ""}${focusing ? ", focus session open" : ""}`}
      onClick={() => onSelect(task.id)}
      onPointerDown={(event) => onPointerDown(event, task.id)}
      onKeyDown={(event) => {
        onKeyDown(event, task)
        if (!event.defaultPrevented && event.key === "Enter") onSelect(task.id)
      }}
      onKeyUp={onKeyUp}
      onBlur={() => onBlur(task)}
    >
      <Shape {...body} index={index} className={`${styles.shape} ${styles.focusOuter}`} />
      <Shape {...body} index={index} className={`${styles.shape} ${styles.focusGap}`} />
      <Shape {...body} index={index} className={`${styles.shape} ${styles.draw} ${styles.halo}`} />
      <Shape {...body} index={index} className={`${styles.shape} ${styles.draw} ${styles.body}`} />
      {task.done && (
        <Shape
          {...body}
          index={index}
          className={`${styles.shape} ${styles.draw} ${styles.hollow}`}
        />
      )}
      {focusing && (
        <>
          <Shape {...channel} index={index} className={`${styles.shape} ${styles.groove}`} />
          <Shape {...filled} index={index} className={`${styles.shape} ${styles.filled}`} />
        </>
      )}
      <Shape {...hit} index={index} className={`${styles.shape} ${styles.hit}`} />
      <Upright angle={midAngle} radius={RING_R - 3} rotation={rotation}>
        <text className={styles.badge}>{index + 1}</text>
      </Upright>
    </g>
  )
}

interface DialProps {
  readonly dialRef: RefObject<HTMLDivElement | null>
  readonly tasks: readonly Task[]
  /** The scheduled tasks in the order of the agenda. */
  readonly scheduled: readonly Task[]
  readonly timer: TimerState
  readonly activeTask: Task | null
  readonly selected: Task | null
  readonly rotation: number
  readonly preview: Preview | null
  readonly movingId: string | null
  readonly dragging: boolean
  readonly describedBy: string
  readonly onSelect: (id: string) => void
  readonly onPointerDown: (event: PointerEvent, id: string) => void
  readonly onKeyDown: (event: KeyboardEvent, task: Task) => void
  readonly onKeyUp: (event: KeyboardEvent) => void
  readonly onBlur: (task: Task) => void
}

/** The day as a clock face at night: tasks are arcs on the ring, the moon rides the now position. */
export function Dial({
  dialRef,
  tasks,
  scheduled,
  timer,
  activeTask,
  selected,
  rotation,
  preview,
  movingId,
  dragging,
  describedBy,
  onSelect,
  onPointerDown,
  onKeyDown,
  onKeyUp,
  onBlur,
}: DialProps) {
  const now = useNowMinutes()
  const progress = useFocusProgress(activeTask, timer)
  const previewTask = preview ? tasks.find((task) => task.id === preview.id) : undefined

  const nowAngle = now !== null && now >= DAY_START && now <= DAY_END ? minutesToAngle(now) : null

  let sweepAngle: number | null = null
  if (activeTask && activeTask.start !== null) {
    const startDeg = minutesToAngle(activeTask.start) + GAP_DEG / 2 + CHANNEL_INSET_DEG
    const spanDeg = (activeTask.minutes / SPAN) * 360 - GAP_DEG - CHANNEL_INSET_DEG * 2
    sweepAngle = startDeg + spanDeg * progress.fraction
  }

  return (
    <figure
      ref={dialRef}
      className={styles.dial}
      data-dragging={dragging || undefined}
      aria-label={`Today's dial, ${hourText(DAY_START / 60)} to ${hourText(DAY_END / 60)}. ${scheduled.length} scheduled ${scheduled.length === 1 ? "task" : "tasks"}, listed in the agenda as well.`}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={styles.svg}>
        <defs>
          <pattern
            id="nocturne-hatch"
            width="9"
            height="9"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="9" height="9" className={styles.hatchBase} />
            <line x1="0" y1="0" x2="0" y2="9" className={styles.hatchLine} />
          </pattern>
        </defs>
        <g className={styles.rotor} style={{ transform: `rotate(${rotation}deg)` }}>
          <circle cx={CENTER} cy={CENTER} r={RING_R - 30} className={styles.face} />
          <circle cx={CENTER} cy={CENTER} r={RING_R} className={styles.track} />
          <g aria-hidden="true">
            {HOURS.map((hour) => {
              const angle = minutesToAngle(hour * 60)
              const major = LABELLED_HOURS.includes(hour)
              return (
                <line
                  key={hour}
                  x1={CENTER}
                  x2={CENTER}
                  y1={CENTER - 258}
                  y2={CENTER - (major ? 267 : 263)}
                  transform={`rotate(${angle} ${CENTER} ${CENTER})`}
                  className={major ? styles.tickMajor : styles.tick}
                />
              )
            })}
            {QUARTERS.map((minutes) => (
              <circle
                key={minutes}
                cx={CENTER}
                cy={CENTER - 260}
                r="1.6"
                transform={`rotate(${minutesToAngle(minutes)} ${CENTER} ${CENTER})`}
                className={styles.dot}
              />
            ))}
            {LABELLED_HOURS.map((hour) => (
              <Upright
                key={hour}
                angle={minutesToAngle(hour * 60)}
                radius={LABEL_R}
                rotation={rotation}
              >
                <text className={styles.hourLabel}>{hourText(hour)}</text>
              </Upright>
            ))}
          </g>

          {scheduled.map((task, index) => (
            <Arc
              key={task.id}
              task={task}
              index={index}
              selected={selected?.id === task.id}
              moving={movingId === task.id}
              focusing={activeTask?.id === task.id}
              progress={progress}
              rotation={rotation}
              describedBy={describedBy}
              onSelect={onSelect}
              onPointerDown={onPointerDown}
              onKeyDown={onKeyDown}
              onKeyUp={onKeyUp}
              onBlur={onBlur}
            />
          ))}

          {preview && previewTask && preview.start !== null && (
            <Ghost task={previewTask} start={preview.start} preview={preview} />
          )}

          {nowAngle !== null && (
            <g
              className={styles.hand}
              style={{ transform: `rotate(${nowAngle}deg)` }}
              aria-hidden="true"
            >
              <line
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - 168}
                y2={CENTER - 262}
                className={styles.nowLine}
              />
              <circle cx={CENTER} cy={CENTER - 262} r="6.5" className={styles.moon} />
            </g>
          )}

          {sweepAngle !== null && (
            <g
              className={`${styles.hand} ${styles.sweep}`}
              data-paused={timer.status === "paused" || undefined}
              style={{ transform: `rotate(${sweepAngle}deg)` }}
              aria-hidden="true"
            >
              <line
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - 168}
                y2={CENTER - 252}
                className={styles.sweepShadow}
              />
              <line
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - 168}
                y2={CENTER - 252}
                className={styles.sweepLine}
              />
              <circle cx={CENTER} cy={CENTER - CHANNEL_R} r="6.5" className={styles.sweepHead} />
            </g>
          )}
        </g>
      </svg>
      <DialCenter
        preview={preview}
        previewTask={previewTask}
        selected={selected}
        activeTask={activeTask}
        timer={timer}
        progress={progress}
        now={now}
      />
    </figure>
  )
}

/** Where a drop would land: the task's arc at the snapped start, hatched on an overlap. */
function Ghost({
  task,
  start,
  preview,
}: {
  readonly task: Task
  readonly start: number
  readonly preview: Preview
}) {
  const ghost = arcGeometry(
    RING_R,
    minutesToAngle(start) + GAP_DEG / 2,
    (task.minutes / SPAN) * 360 - GAP_DEG,
  )
  return (
    <g
      className={`${styles.ghost} ${theme.cat}`}
      data-category={task.category}
      data-conflict={preview.conflicts.length > 0 || undefined}
      data-mode={preview.mode}
      aria-hidden="true"
    >
      <Shape {...ghost} index={0} className={`${styles.shape} ${styles.ghostHalo}`} />
      <Shape {...ghost} index={0} className={`${styles.shape} ${styles.ghostBody}`} />
    </g>
  )
}

interface CenterProps {
  readonly preview: Preview | null
  readonly previewTask: Task | undefined
  readonly selected: Task | null
  readonly activeTask: Task | null
  readonly timer: TimerState
  readonly progress: FocusProgress
  readonly now: number | null
}

/** The big readout in the middle: the countdown, or the time a drop would pick. */
function DialCenter({
  preview,
  previewTask,
  selected,
  activeTask,
  timer,
  progress,
  now,
}: CenterProps) {
  let state = "idle"
  let label = "Pick a task"
  let value = now === null ? "" : formatClock(now)
  let kind = "clock"
  let sub: ReactNode = null

  if (preview && previewTask) {
    state = preview.conflicts.length > 0 ? "conflict" : "placing"
    label = preview.toList
      ? "Take off the dial"
      : previewTask.start === null
        ? "Place at"
        : "Move to"
    if (preview.toList) {
      value = "Unschedule"
      kind = "word"
      sub = previewTask.title
    } else if (preview.start === null) {
      value = "Pick a time"
      kind = "word"
      sub = "Move over the ring"
    } else {
      value = formatClock(preview.start)
      kind = "clock"
      sub =
        preview.conflicts.length > 0 ? (
          <span className={styles.conflict}>
            <IconAlertTriangle size={18} aria-hidden="true" />
            {describeConflicts(preview.conflicts)}
          </span>
        ) : (
          `Until ${formatClock(preview.start + previewTask.minutes)}`
        )
    }
  } else if (activeTask) {
    const paused = timer.status === "paused"
    state = paused ? "paused" : "running"
    label = paused ? "Paused" : "Focusing"
    kind = "timer"
    value =
      progress.overMs > 0 ? `+${formatTimer(progress.overMs)}` : formatTimer(progress.remainingMs)
    sub = progress.overMs > 0 ? `Past the plan: ${activeTask.title}` : activeTask.title
  } else if (selected) {
    state = "ready"
    label = selected.done ? "Done" : "Ready to focus"
    kind = "timer"
    value = formatTimer(Math.max(0, selected.minutes * 60_000 - selected.focusedMs))
    sub = selected.title
  } else if (now !== null) {
    sub = "Nothing is selected"
  }

  return (
    <div className={styles.center} aria-hidden="true">
      <div className={styles.centerInner} data-state={state}>
        <p className={styles.centerLabel}>{label}</p>
        <p className={styles.centerValue} data-kind={kind}>
          {value || " "}
        </p>
        {sub !== null && <p className={styles.centerSub}>{sub}</p>}
      </div>
    </div>
  )
}
