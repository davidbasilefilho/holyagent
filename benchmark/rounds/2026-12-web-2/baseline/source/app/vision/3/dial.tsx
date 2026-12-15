"use client"

import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, ReactNode, Ref } from "react"

import {
  DAY_END,
  DAY_START,
  TAG_LABEL,
  formatSpan,
  layoutLanes,
  minuteOfDay,
  taskProgress,
  type FocusSegment,
  type FocusState,
  type HandleProps,
  type ReviewDay,
  type ScheduleDrag,
  type Task,
} from "../../../lib/tide"
import { C, FULL, GOLD, TAG_COLOR, arcPath, laneGeometry, minuteToDeg, polar, ringRotation } from "./geometry"
import styles from "./orbit.module.css"

/** The drag hook types its handle props for HTML; the dial's arcs are SVG paths. */
function svgHandle(props: HandleProps) {
  return {
    onPointerDown: (event: PointerEvent<SVGPathElement>) =>
      props.onPointerDown(event as unknown as PointerEvent<HTMLElement>),
    onKeyDown: (event: KeyboardEvent<SVGPathElement>) =>
      props.onKeyDown(event as unknown as KeyboardEvent<HTMLElement>),
    onBlur: (event: FocusEvent<SVGPathElement>) => props.onBlur(event as unknown as FocusEvent<HTMLElement>),
    "aria-describedby": props["aria-describedby"],
    "aria-pressed": props["aria-pressed"],
    "data-drag-handle": props["data-drag-handle"],
  }
}

/** A stroke along a circle from `start` to `end` minutes, positioned by rotation so moves glide. */
function Ring({
  r,
  start,
  end,
  width,
  color,
  className,
  style,
  ...rest
}: {
  readonly r: number
  readonly start: number
  readonly end: number
  readonly width: number
  readonly color: string
  readonly className?: string
  readonly style?: CSSProperties
  readonly "data-drag-preview"?: string
}) {
  const length = Math.max(0, Math.min(FULL, end - start))
  return (
    <circle
      cx={C}
      cy={C}
      r={r}
      pathLength={FULL}
      fill="none"
      stroke={color}
      strokeWidth={width}
      className={`${styles.ring} ${className ?? ""}`}
      style={{
        transform: `rotate(${ringRotation(start)}deg)`,
        strokeDasharray: `${length} ${FULL}`,
        ...style,
      }}
      aria-hidden="true"
      {...rest}
    />
  )
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/** Ticks, hour numerals and the night sector shared by both dials. */
function DialFace({ nowMin }: { readonly nowMin: number | null }) {
  return (
    <g aria-hidden="true">
      <circle cx={C} cy={C} r={492} className={styles.rim} />
      <path d={arcPath(424, 0, DAY_START)} className={styles.nightBand} />
      <path d={arcPath(424, DAY_START, DAY_END - 0.5)} className={styles.dayBand} />
      {nowMin !== null && nowMin > DAY_START && (
        <path d={arcPath(424, DAY_START, Math.min(nowMin, DAY_END))} className={styles.dayPassed} />
      )}
      {HOURS.map((hour) => {
        const deg = minuteToDeg(hour * 60)
        const major = hour % 3 === 0
        const [x1, y1] = polar(major ? 404 : 412, deg)
        const [x2, y2] = polar(436, deg)
        const [tx, ty] = polar(463, deg)
        const night = hour < 6
        return (
          <g key={hour} className={night ? styles.nightHour : undefined}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} className={major ? styles.tickMajor : styles.tick} />
            <text
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              className={major ? styles.hourMajor : styles.hourMinor}
            >
              {String(hour).padStart(2, "0")}
            </text>
          </g>
        )
      })}
      {HOURS.map((hour) => {
        const [x1, y1] = polar(426, minuteToDeg(hour * 60 + 30))
        const [x2, y2] = polar(434, minuteToDeg(hour * 60 + 30))
        return <line key={`h${hour}`} x1={x1} y1={y1} x2={x2} y2={y2} className={styles.tickHalf} />
      })}
    </g>
  )
}

export interface DayDialProps {
  readonly scheduled: readonly Task[]
  readonly selectedId: string | null
  readonly onSelect: (id: string) => void
  readonly drag: ScheduleDrag
  readonly now: number | null
  readonly focus: FocusState | null
  readonly segments: readonly FocusSegment[]
  readonly getTask: (id: string) => Task | undefined
  readonly svgRef: Ref<SVGSVGElement>
  readonly center: ReactNode
}

/** Today as one revolution: tasks as arcs, focus as a gold trace, a hand for now. */
export function DayDial({
  scheduled,
  selectedId,
  onSelect,
  drag,
  now,
  focus,
  segments,
  getTask,
  svgRef,
  center,
}: DayDialProps) {
  const nowMin = now === null ? null : minuteOfDay(now)
  const lanes = layoutLanes(scheduled)
  const session = drag.drag
  const dragged = session ? getTask(session.taskId) : undefined
  const preview =
    session?.target?.kind === "timeline" && dragged
      ? { start: session.target.minute, end: session.target.minute + dragged.durationMin, tag: dragged.tag }
      : null
  const running =
    focus?.status === "running" && focus.segmentStartMin !== null && nowMin !== null
      ? { start: focus.segmentStartMin, end: Math.max(focus.segmentStartMin + 0.5, nowMin) }
      : null
  const progressRadius = 300
  const focusTask = focus ? getTask(focus.taskId) : undefined
  const focusProgress = focusTask ? taskProgress(focusTask, focus, now) : 0

  return (
    <section
      className={styles.dial}
      aria-label="Today's dial. Tasks are arcs placed by time of day; noon is at the top, midnight at the bottom."
    >
      <svg ref={svgRef} viewBox="0 0 1000 1000" className={styles.dialSvg}>
        <defs>
          <radialGradient id="orbit-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1b1d4f" />
            <stop offset="70%" stopColor="#12143a" />
            <stop offset="100%" stopColor="#0d0f2e" />
          </radialGradient>
          <filter id="orbit-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="7" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx={C} cy={C} r={448} fill="url(#orbit-core)" aria-hidden="true" />
        <DialFace nowMin={nowMin} />

        {/* The focus trace: finished segments and the one that is running now. */}
        <circle cx={C} cy={C} r={progressRadius - 38} className={styles.traceTrack} aria-hidden="true" />
        {segments.map((segment, index) => (
          <Ring
            key={`${segment.taskId}-${index}`}
            r={progressRadius - 38}
            start={segment.startMin}
            end={segment.endMin}
            width={8}
            color={GOLD}
            className={styles.segment}
          />
        ))}
        {running && (
          <Ring
            r={progressRadius - 38}
            start={running.start}
            end={running.end}
            width={10}
            color={GOLD}
            className={styles.segmentLive}
          />
        )}

        {focusTask && (
          <g aria-hidden="true" className={styles.focusRing}>
            <circle cx={C} cy={C} r={234} className={styles.focusTrack} />
            <Ring
              r={234}
              start={720}
              end={720 + FULL * focusProgress}
              width={5}
              color={GOLD}
              className={styles.focusProgress}
            />
          </g>
        )}

        {/* Hit targets sit under the drawn arcs so a focus halo can show around them. */}
        {lanes.map(({ task, lane, lanes: count }) => {
          const { r, width } = laneGeometry(lane, count)
          const start = task.startMin ?? DAY_START
          const handle = svgHandle(drag.getHandleProps(task))
          const focusing = focus?.taskId === task.id
          const label = `${task.title}, ${formatSpan(start, start + task.durationMin)}, ${TAG_LABEL[task.tag]}${
            task.done ? ", done" : ""
          }${focusing ? ", focusing now" : ""}`
          return (
            <path
              key={`hit-${task.id}`}
              d={arcPath(r, start, start + task.durationMin)}
              className={styles.arcHit}
              strokeWidth={width + 14}
              // SVG has no <button>; a focusable path with the button role is the accessible pattern here.
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
              role="button"
              tabIndex={0}
              aria-label={label}
              {...handle}
              onFocus={() => onSelect(task.id)}
              onClick={() => onSelect(task.id)}
            />
          )
        })}
        {lanes.map(({ task, lane, lanes: count }) => {
          const { r, width } = laneGeometry(lane, count)
          const start = task.startMin ?? DAY_START
          const progress = taskProgress(task, focus, now)
          const lifted = session?.taskId === task.id
          return (
            <g
              key={`arc-${task.id}`}
              className={styles.arcGroup}
              data-selected={selectedId === task.id || undefined}
              data-done={task.done || undefined}
              data-lifted={lifted || undefined}
              aria-hidden="true"
            >
              <Ring
                r={r}
                start={start}
                end={start + task.durationMin}
                width={width}
                color={TAG_COLOR[task.tag]}
                className={styles.arc}
              />
              {progress > 0 && (
                <Ring
                  r={r + width / 2 - 3}
                  start={start}
                  end={start + task.durationMin * progress}
                  width={5}
                  color={GOLD}
                  className={styles.arcProgress}
                />
              )}
            </g>
          )
        })}

        {preview && (
          <Ring
            r={laneGeometry(0, 1).r}
            start={preview.start}
            end={preview.end}
            width={40}
            color={TAG_COLOR[preview.tag]}
            className={styles.preview}
            style={{ filter: "url(#orbit-glow)" }}
            data-drag-preview=""
          />
        )}

        {nowMin !== null && nowMin >= DAY_START && (
          <g
            className={styles.hand}
            style={{ transform: `rotate(${minuteToDeg(nowMin)}deg)` }}
            aria-hidden="true"
          >
            <line x1={C} y1={C - 236} x2={C} y2={C - 446} className={styles.handLine} />
            <circle cx={C} cy={C - 452} r={9} className={styles.handTip} filter="url(#orbit-glow)" />
          </g>
        )}
      </svg>
      <div className={styles.center}>{center}</div>
    </section>
  )
}

export interface WeekDialProps {
  readonly days: readonly ReviewDay[]
  readonly highlight: number | null
  readonly center: ReactNode
}

/** The past week as seven concentric orbits, Monday inside, Sunday outside. */
export function WeekDial({ days, highlight, center }: WeekDialProps) {
  const radius = (index: number) => 176 + index * 36
  return (
    <div className={styles.dial}>
      <svg
        viewBox="0 0 1000 1000"
        className={styles.dialSvg}
        role="img"
        aria-label={`Focus blocks of the past week, one ring per day from ${days[0]?.dayLong ?? ""} inside to ${days.at(-1)?.dayLong ?? ""} outside. Details follow in the day list.`}
      >
        <defs>
          <radialGradient id="orbit-core-week" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1b1d4f" />
            <stop offset="70%" stopColor="#12143a" />
            <stop offset="100%" stopColor="#0d0f2e" />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={448} fill="url(#orbit-core-week)" />
        <DialFace nowMin={null} />
        {days.map((day, index) => {
          const r = radius(index)
          const dim = highlight !== null && highlight !== index
          const [lx, ly] = polar(r, minuteToDeg(180))
          return (
            <g
              key={day.day}
              className={styles.weekDay}
              data-dim={dim || undefined}
              style={{ "--i": index } as CSSProperties}
            >
              <circle cx={C} cy={C} r={r} className={styles.weekTrack} />
              {day.blocks.map((block) => (
                <Ring
                  key={`${day.day}-${block.startMin}`}
                  r={r}
                  start={block.startMin}
                  end={block.endMin}
                  width={22}
                  color={TAG_COLOR[block.tag]}
                  className={styles.weekBlock}
                />
              ))}
              <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central" className={styles.weekLabel}>
                {day.day}
              </text>
            </g>
          )
        })}
      </svg>
      <div className={`${styles.center} ${styles.centerWeek}`}>{center}</div>
    </div>
  )
}
