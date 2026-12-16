"use client"

import { Meter } from "@base-ui/react/meter"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { useState } from "react"
import type { CSSProperties } from "react"

import {
  CATEGORIES,
  PAST_WEEK,
  formatDuration,
  todaySummary,
  weekTotals,
  type ReviewDay,
  type Task,
} from "../../tide/data"

import theme from "./theme.module.css"
import styles from "./week.module.css"

const TOTALS = weekTotals()
const RING_R = 38
const RING_C = 2 * Math.PI * RING_R
const WEEKDAYS: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
}

function ratioOf(day: ReviewDay): number {
  return day.plannedMinutes === 0 ? 0 : day.focusedMinutes / day.plannedMinutes
}

/** "7th", "8th", "9th", "11th", "22nd" for a day of the month. */
function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13
  const suffix = teen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th")
  return `${day}${suffix}`
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}

const BY_RATIO = PAST_WEEK.toSorted((a, b) => ratioOf(b) - ratioOf(a))
const STRONGEST = BY_RATIO[0] ?? PAST_WEEK[0]!
const WEAKEST = BY_RATIO.at(-1) ?? PAST_WEEK[0]!

/** "Wednesday the 9th: 5 h 40 min focused of 6 h 30 min planned, 87%." */
function describeDay(day: ReviewDay): string {
  return `${WEEKDAYS[day.weekday] ?? day.weekday} the ${ordinal(day.date)}, ${formatDuration(day.focusedMinutes)} focused of ${formatDuration(day.plannedMinutes)} planned, ${percent(ratioOf(day))}. ${day.tasksDone} of ${day.tasksPlanned} tasks done.`
}

function weekSummary(): string {
  const ratio = TOTALS.focusRatio
  const mood = ratio >= 0.8 ? "A strong week" : ratio >= 0.7 ? "A steady week" : "A lighter week"
  const deep = TOTALS.focusedMinutes === 0 ? 0 : TOTALS.byCategory.deep / TOTALS.focusedMinutes
  return `${mood}. You focused ${formatDuration(TOTALS.focusedMinutes)} of the ${formatDuration(TOTALS.plannedMinutes)} you planned, ${percent(ratio)}, and finished ${TOTALS.tasksDone} of ${TOTALS.tasksPlanned} tasks. ${WEEKDAYS[STRONGEST.weekday]} was the strongest day at ${percent(ratioOf(STRONGEST))} across ${STRONGEST.sessions} focus sessions. ${WEEKDAYS[WEAKEST.weekday]} was the weakest at ${percent(ratioOf(WEAKEST))}. ${WEAKEST.note} Deep work took ${percent(deep)} of your focused time.`
}

/** One day as a small dial: the ring fills with focused time out of planned, colored by category. */
function DayRing({ day }: { readonly day: ReviewDay }) {
  const scale = day.plannedMinutes === 0 ? 0 : RING_C / day.plannedMinutes
  const lengths = CATEGORIES.map((category) => day.byCategory[category.id] * scale)
  const segments = CATEGORIES.map((category, index) => ({
    id: category.id,
    length: lengths[index] ?? 0,
    offset: lengths.slice(0, index).reduce((sum, length) => sum + length, 0),
  })).filter((segment) => segment.length > 0)

  return (
    <svg viewBox="0 0 100 100" className={styles.ring} aria-hidden="true">
      <circle cx="50" cy="50" r={RING_R} className={styles.track} />
      <g className={styles.fills}>
        {segments.map((segment) => (
          <circle
            key={segment.id}
            cx="50"
            cy="50"
            r={RING_R}
            transform="rotate(-90 50 50)"
            className={`${theme.cat} ${styles.segment}`}
            data-category={segment.id}
            style={
              {
                strokeDasharray: `${Math.max(0, segment.length - 0.8)} ${RING_C}`,
                strokeDashoffset: -segment.offset,
              } as CSSProperties
            }
          />
        ))}
      </g>
    </svg>
  )
}

interface WeekProps {
  readonly tasks: readonly Task[]
  readonly announce: (text: string) => void
}

/** The weekly review: seven small dials, a day's details and a short written summary. */
export function Week({ tasks, announce }: WeekProps) {
  const [selected, setSelected] = useState(STRONGEST.weekday)
  const day = PAST_WEEK.find((item) => item.weekday === selected) ?? STRONGEST
  const ratio = ratioOf(day)
  const rank = BY_RATIO.findIndex((item) => item.weekday === day.weekday)
  const difference = Math.round((ratio - TOTALS.focusRatio) * 100)
  const today = todaySummary(tasks)
  const scheduled = tasks.filter((task) => task.start !== null)
  const doneToday = scheduled.filter((task) => task.done).length
  const longest = Math.max(...CATEGORIES.map((category) => day.byCategory[category.id]), 1)

  function select(weekday: string) {
    if (weekday === selected) return
    setSelected(weekday)
    const next = PAST_WEEK.find((item) => item.weekday === weekday)
    if (next) announce(describeDay(next))
  }

  return (
    <div className={styles.week}>
      <header className={styles.head}>
        <h2 className={styles.heading}>The past week</h2>
        <p className={styles.range}>
          Monday 7 to Sunday 13. Each ring fills with focused time out of planned time.
        </p>
      </header>

      <ToggleGroup
        className={styles.days}
        value={[selected]}
        onValueChange={(value) => {
          const next = value[0]
          if (next) select(next)
        }}
        aria-label="Days of the past week"
      >
        {PAST_WEEK.map((item) => (
          <Toggle
            key={item.weekday}
            value={item.weekday}
            className={styles.day}
            aria-label={describeDay(item)}
            onFocus={() => select(item.weekday)}
          >
            <span className={styles.dial}>
              <DayRing day={item} />
              <span className={styles.pct}>{percent(ratioOf(item))}</span>
            </span>
            <span className={styles.dayName}>{item.weekday}</span>
            <span className={styles.dayDate}>{item.date}</span>
            <span className={styles.dayPct}>{percent(ratioOf(item))}</span>
          </Toggle>
        ))}
      </ToggleGroup>

      <div className={styles.columns}>
        <section className={styles.detail} aria-labelledby="nocturne-day-title">
          <h3 id="nocturne-day-title" className={styles.subhead}>
            {WEEKDAYS[day.weekday]} the {ordinal(day.date)}
          </h3>
          <p className={styles.lead}>
            {formatDuration(day.focusedMinutes)} focused of {formatDuration(day.plannedMinutes)}{" "}
            planned, {percent(ratio)}.
          </p>
          <p className={styles.text}>
            {difference === 0
              ? `Right on the week's average of ${percent(TOTALS.focusRatio)}.`
              : `${Math.abs(difference)} ${Math.abs(difference) === 1 ? "point" : "points"} ${difference > 0 ? "above" : "below"} the week's average of ${percent(TOTALS.focusRatio)}.`}{" "}
            Ranked {ordinal(rank + 1)} of {PAST_WEEK.length} days by focus. {day.note}
          </p>
          <dl className={styles.facts}>
            <div>
              <dt>Tasks done</dt>
              <dd>
                {day.tasksDone} of {day.tasksPlanned}
              </dd>
            </div>
            <div>
              <dt>Focus sessions</dt>
              <dd>{day.sessions}</dd>
            </div>
          </dl>
          {/* The explicit role keeps list semantics in Safari, which drops them for `list-style: none`. */}
          {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles */}
          <ul className={styles.breakdown} role="list" aria-label="Focused time by category">
            {CATEGORIES.map((category) => {
              const minutes = day.byCategory[category.id]
              return (
                <li
                  key={category.id}
                  className={`${theme.cat} ${styles.line}`}
                  data-category={category.id}
                >
                  <Meter.Root
                    value={minutes}
                    max={longest}
                    aria-label={`${category.label}, ${formatDuration(minutes)}`}
                    className={styles.meter}
                  >
                    <span className={styles.lineLabel}>
                      <span className={theme.swatch} aria-hidden="true" />
                      {category.label}
                    </span>
                    <span className={styles.lineValue}>
                      {minutes === 0 ? "None" : formatDuration(minutes)}
                    </span>
                    <Meter.Track className={styles.meterTrack}>
                      <Meter.Indicator className={styles.meterFill} />
                    </Meter.Track>
                  </Meter.Root>
                </li>
              )
            })}
          </ul>
        </section>

        <section className={styles.summary} aria-labelledby="nocturne-summary-title">
          <h3 id="nocturne-summary-title" className={styles.subhead}>
            The week in a few lines
          </h3>
          <p className={styles.text}>{weekSummary()}</p>
          <p className={styles.today}>
            Today so far: {formatDuration(today.focusedMinutes)} focused of{" "}
            {formatDuration(today.plannedMinutes)} planned, {doneToday} of {scheduled.length}{" "}
            scheduled {scheduled.length === 1 ? "task" : "tasks"} done.
          </p>
        </section>
      </div>
    </div>
  )
}
