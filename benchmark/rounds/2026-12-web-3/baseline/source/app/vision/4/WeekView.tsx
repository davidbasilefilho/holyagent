"use client"

import { type CSSProperties, useEffect, useId, useRef, useState } from "react"

import {
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  type ReviewDay,
  TAGS,
  type TagId,
  formatDuration,
  useNow,
} from "../../../lib/tide"
import { monotonePath } from "./shared"
import styles from "./week.module.css"

const sum = (pick: (day: ReviewDay) => number) => REVIEW_WEEK.reduce((total, day) => total + pick(day), 0)

const WEEK = {
  plannedMin: sum((day) => day.plannedMin),
  focusedMin: sum((day) => day.focusedMin),
  tasksPlanned: sum((day) => day.tasksPlanned),
  tasksDone: sum((day) => day.tasksDone),
  sessions: sum((day) => day.sessions),
}

const BY_TAG = TAGS.map((tag) => ({ ...tag, minutes: sum((day) => day.byTag[tag.id]) }))

const HIGH = REVIEW_WEEK.reduce((best, day) => (day.focusedMin > best.focusedMin ? day : best))
const LOW = REVIEW_WEEK.reduce((least, day) => (day.focusedMin < least.focusedMin ? day : least))

const percent = (part: number, whole: number) => Math.round((part / whole) * 100)

/** "2 h 37 min more" or "1 h less", against the week before. */
function compare(now: number, before: number, unit: (value: number) => string): string {
  const delta = now - before
  if (delta === 0) return "the same as the week before"
  return `${unit(Math.abs(delta))} ${delta > 0 ? "more" : "fewer"} than the week before`
}

const rangeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" })

/** Monday to Sunday of the week before the one containing `now`. */
function lastWeekRange(now: number): string {
  const today = new Date(now)
  const weekday = (today.getDay() + 6) % 7
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekday - 7)
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  return `${rangeFormat.format(monday)} to ${rangeFormat.format(sunday)}`
}

export function WeekView() {
  const now = useNow("minute")
  const focusShare = percent(WEEK.focusedMin, WEEK.plannedMin)
  const previousShare = percent(PREVIOUS_WEEK.focusedMin, PREVIOUS_WEEK.plannedMin)
  const focusDelta = WEEK.focusedMin - PREVIOUS_WEEK.focusedMin

  return (
    <div className={styles.week}>
      <header className={styles.header}>
        <h1 className={styles.h1}>Last week</h1>
        <p className={styles.range}>{now === null ? " " : lastWeekRange(now)}</p>
      </header>

      <div className={styles.grid}>
        <section className={styles.chartCard} aria-labelledby="tide-chart-heading">
          <div className={styles.chartHead}>
            <h2 id="tide-chart-heading" className={styles.h2}>
              The week’s tide
            </h2>
            <ul className={styles.legend} aria-label="Legend">
              <li>
                <span className={styles.swatchFocused} aria-hidden />
                Focused
              </li>
              <li>
                <span className={styles.swatchPlanned} aria-hidden />
                Planned
              </li>
            </ul>
          </div>
          <TideChart />
          <p className={styles.chartNote}>
            High tide on {HIGH.name} with {formatDuration(HIGH.focusedMin)} focused. Low tide on {LOW.name} with{" "}
            {formatDuration(LOW.focusedMin)}. The day by day list below has every figure.
          </p>
        </section>

        <section className={styles.totals} aria-labelledby="tide-totals-heading">
          <h2 id="tide-totals-heading" className={styles.h2}>
            Totals
          </h2>
          <dl className={styles.figures}>
            <div className={styles.figure}>
              <dt>Focused</dt>
              <dd>
                <span className={styles.big}>{formatDuration(WEEK.focusedMin)}</span>
                <span className={styles.delta} data-up={focusDelta > 0 ? "" : undefined}>
                  {compare(WEEK.focusedMin, PREVIOUS_WEEK.focusedMin, formatDuration).replace("fewer", "less")}
                </span>
              </dd>
            </div>
            <div className={styles.figure}>
              <dt>Planned</dt>
              <dd>
                <span className={styles.big}>{formatDuration(WEEK.plannedMin)}</span>
                <span className={styles.delta}>
                  {compare(WEEK.plannedMin, PREVIOUS_WEEK.plannedMin, formatDuration).replace("fewer", "less")}
                </span>
              </dd>
            </div>
            <div className={styles.figure}>
              <dt>Tasks done</dt>
              <dd>
                <span className={styles.big}>
                  {WEEK.tasksDone} of {WEEK.tasksPlanned}
                </span>
                <span className={styles.delta}>
                  {compare(WEEK.tasksDone, PREVIOUS_WEEK.tasksDone, (value) => String(value))}
                </span>
              </dd>
            </div>
            <div className={styles.figure}>
              <dt>Focus sessions</dt>
              <dd>
                <span className={styles.big}>{WEEK.sessions}</span>
                <span className={styles.delta}>
                  {compare(WEEK.sessions, PREVIOUS_WEEK.sessions, (value) => String(value))}
                </span>
              </dd>
            </div>
          </dl>
          <p className={styles.sentence}>
            You focused for {focusShare}% of the time you planned, up from {previousShare}% the week before.
          </p>

          <h3 className={styles.h3}>Where the focus went</h3>
          <div className={styles.kinds} aria-hidden>
            {BY_TAG.map((tag) => (
              <span
                key={tag.id}
                className={styles.kindBar}
                data-kind={tag.id}
                style={{ flexGrow: tag.minutes } as CSSProperties}
              />
            ))}
          </div>
          <ul className={styles.kindList}>
            {BY_TAG.map((tag) => (
              <li key={tag.id}>
                <span className={styles.kindDot} data-kind={tag.id as TagId} aria-hidden />
                <span className={styles.kindName}>{tag.label}</span>
                <span className={styles.kindValue}>
                  {formatDuration(tag.minutes)}, {percent(tag.minutes, WEEK.focusedMin)}%
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.days} aria-labelledby="tide-days-heading">
          <h2 id="tide-days-heading" className={styles.h2}>
            Day by day
          </h2>
          <ol className={styles.dayList}>
            {REVIEW_WEEK.map((day) => {
              const share = Math.min(1, day.focusedMin / Math.max(day.plannedMin, 1))
              return (
                <li key={day.name} className={styles.day}>
                  <span className={styles.dayGlass} style={{ "--level": share } as CSSProperties} aria-hidden>
                    <span className={styles.dayWater} />
                  </span>
                  <div className={styles.dayMain}>
                    <h3 className={styles.dayName}>
                      {day.name}
                      {day === HIGH ? <span className={styles.tideTag}>High tide</span> : null}
                      {day === LOW ? <span className={styles.tideTag}>Low tide</span> : null}
                    </h3>
                    <p className={styles.dayFigures}>
                      <span>
                        <strong>{formatDuration(day.focusedMin)}</strong> focused of {formatDuration(day.plannedMin)}{" "}
                        planned
                      </span>
                      <span>
                        {day.tasksDone} of {day.tasksPlanned} tasks done
                      </span>
                    </p>
                    <p className={styles.dayNote}>{day.note}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * The tide chart: focused hours as a smooth tide against a dashed planned line
 * ---------------------------------------------------------------------------------------------- */

const HEIGHT = 280
const PAD = { top: 52, right: 20, bottom: 34, left: 40 }
const LABEL_Y = 18
const MAX_HOURS = 8

function TideChart() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState<number | null>(null)
  const descriptionId = useId()

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(260, Math.round(entry.contentRect.width)))
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  const innerW = width - PAD.left - PAD.right
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const step = innerW / (REVIEW_WEEK.length - 1)
  const x = (index: number) => PAD.left + index * step
  const y = (minutes: number) => PAD.top + innerH - (minutes / 60 / MAX_HOURS) * innerH
  const focused = REVIEW_WEEK.map((day, index) => [x(index), y(day.focusedMin)] as const)
  const planned = REVIEW_WEEK.map((day, index) => [x(index), y(day.plannedMin)] as const)
  const focusLine = monotonePath(focused)
  const baseline = y(0)
  const area = `${focusLine} L${x(REVIEW_WEEK.length - 1)},${baseline} L${x(0)},${baseline} Z`
  const highIndex = REVIEW_WEEK.indexOf(HIGH)
  const lowIndex = REVIEW_WEEK.indexOf(LOW)
  const hovered = hover === null ? undefined : REVIEW_WEEK[hover]

  return (
    <div ref={wrapRef} className={styles.chartWrap} onPointerLeave={() => setHover(null)}>
      <svg
        className={styles.chart}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-labelledby={descriptionId}
      >
        <title id={descriptionId}>
          {`Focused hours each day of last week against planned hours. Highest on ${HIGH.name}, ${formatDuration(HIGH.focusedMin)}; lowest on ${LOW.name}, ${formatDuration(LOW.focusedMin)}.`}
        </title>
        {[0, 2, 4, 6, 8].map((hours) => (
          <g key={hours}>
            <line
              className={hours === 0 ? styles.axis : styles.gridLine}
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(hours * 60)}
              y2={y(hours * 60)}
            />
            <text className={styles.tick} x={PAD.left - 10} y={y(hours * 60)} dy="0.35em" textAnchor="end">
              {hours} h
            </text>
          </g>
        ))}
        {REVIEW_WEEK.map((day, index) => (
          <text
            key={day.short}
            className={styles.dayTick}
            data-active={hover === index ? "" : undefined}
            x={x(index)}
            y={HEIGHT - 10}
            textAnchor="middle"
          >
            {day.short}
          </text>
        ))}

        <path className={styles.area} d={area} />
        <path className={styles.planned} d={monotonePath(planned)} />
        <path className={styles.focusLine} d={focusLine} />

        {hover !== null ? (
          <line className={styles.crosshair} x1={x(hover)} x2={x(hover)} y1={PAD.top - 8} y2={baseline} />
        ) : null}

        {focused.map(([cx, cy], index) => (
          <circle
            key={index}
            className={styles.dot}
            data-active={hover === index || index === highIndex || index === lowIndex ? "" : undefined}
            cx={cx}
            cy={cy}
            r={hover === index ? 6 : 4.5}
          />
        ))}

        <TideMark
          x={x(highIndex)}
          pointY={y(HIGH.focusedMin)}
          labelY={LABEL_Y}
          label="High tide"
          value={formatDuration(HIGH.focusedMin)}
          anchor={highIndex === 0 ? "start" : highIndex === REVIEW_WEEK.length - 1 ? "end" : "middle"}
          hidden={hover === highIndex}
        />
        <TideMark
          x={x(lowIndex)}
          pointY={y(LOW.focusedMin)}
          labelY={LABEL_Y}
          label="Low tide"
          value={formatDuration(LOW.focusedMin)}
          anchor={lowIndex === 0 ? "start" : lowIndex === REVIEW_WEEK.length - 1 ? "end" : "middle"}
          hidden={hover === lowIndex}
        />

        {REVIEW_WEEK.map((day, index) => (
          <rect
            key={day.name}
            className={styles.hit}
            x={x(index) - step / 2}
            y={PAD.top - 10}
            width={step}
            height={innerH + 10}
            onPointerEnter={() => setHover(index)}
            onPointerDown={() => setHover(index)}
          />
        ))}
      </svg>
      {hovered && hover !== null ? (
        <div
          className={styles.tooltip}
          style={{
            transform: `translate(${Math.min(Math.max(x(hover) - 90, 0), width - 180)}px, 0)`,
          }}
          aria-hidden
        >
          <strong>{hovered.name}</strong>
          <span>
            {formatDuration(hovered.focusedMin)} focused of {formatDuration(hovered.plannedMin)}
          </span>
          <span>
            {hovered.tasksDone} of {hovered.tasksPlanned} tasks done
          </span>
        </div>
      ) : null}
    </div>
  )
}

function TideMark({
  x,
  pointY,
  labelY,
  label,
  value,
  anchor,
  hidden,
}: {
  readonly x: number
  readonly pointY: number
  readonly labelY: number
  readonly label: string
  readonly value: string
  readonly anchor: "start" | "middle" | "end"
  readonly hidden: boolean
}) {
  const dx = anchor === "end" ? 8 : anchor === "start" ? -8 : 0
  return (
    <g className={styles.mark} data-hidden={hidden ? "" : undefined} aria-hidden>
      <line className={styles.markStem} x1={x} x2={x} y1={labelY + 8} y2={pointY - 8} />
      <text className={styles.markLabel} x={x + dx} y={labelY} textAnchor={anchor}>
        <tspan className={styles.markName}>{label}</tspan>
        <tspan dx="6">{value}</tspan>
      </text>
    </g>
  )
}
