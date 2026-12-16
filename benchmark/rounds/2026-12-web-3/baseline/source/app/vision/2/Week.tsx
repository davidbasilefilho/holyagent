"use client"

import { type CSSProperties, useState } from "react"

import {
  PREVIOUS_WEEK,
  REVIEW_FIRST_HOUR,
  REVIEW_WEEK,
  TAGS,
  formatClock,
  formatDuration,
  formatDurationShort,
} from "../../../lib/tide"
import { R, angleOf, moonPath, polar, sectorPath } from "./geometry"
import { TAG_COLOR } from "./kinds"
import styles from "./vision.module.css"

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

const TOTALS = {
  plannedMin: sum(REVIEW_WEEK.map((day) => day.plannedMin)),
  focusedMin: sum(REVIEW_WEEK.map((day) => day.focusedMin)),
  tasksPlanned: sum(REVIEW_WEEK.map((day) => day.tasksPlanned)),
  tasksDone: sum(REVIEW_WEEK.map((day) => day.tasksDone)),
  sessions: sum(REVIEW_WEEK.map((day) => day.sessions)),
}

const BY_TAG = TAGS.map((tag) => ({ ...tag, minutes: sum(REVIEW_WEEK.map((day) => day.byTag[tag.id])) }))
const BY_TAG_TOTAL = sum(BY_TAG.map((tag) => tag.minutes))

const HOURS = REVIEW_WEEK[0]?.hourly.map((_, index) => REVIEW_FIRST_HOUR + index) ?? []
const HOUR_TOTALS = HOURS.map((_, index) => sum(REVIEW_WEEK.map((day) => day.hourly[index] ?? 0)))
const PEAK_INDEX = HOUR_TOTALS.indexOf(Math.max(...HOUR_TOTALS))
const PEAK_HOUR = REVIEW_FIRST_HOUR + PEAK_INDEX
const BEST_DAY = REVIEW_WEEK.toSorted((a, b) => b.focusedMin / b.plannedMin - a.focusedMin / a.plannedMin)[0]
const LONGEST_DAY = REVIEW_WEEK.toSorted((a, b) => b.focusedMin - a.focusedMin)[0]

/** The bar scale: whole hours, starting at zero, a little past the longest plan. */
const SCALE_MAX = Math.ceil(Math.max(...REVIEW_WEEK.map((day) => day.plannedMin)) / 120) * 120
const SCALE_TICKS = Array.from({ length: SCALE_MAX / 120 + 1 }, (_, index) => index * 120)

const percent = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100)

function headline(): string {
  const diff = TOTALS.focusedMin - PREVIOUS_WEEK.focusedMin
  const comparison =
    Math.abs(diff) < 5
      ? "about the same as the week before"
      : `${formatDuration(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the week before`
  return `You focused ${formatDuration(TOTALS.focusedMin)} of ${formatDuration(TOTALS.plannedMin)} planned, ${comparison}.`
}

/** One day as a small dial: focus at the hours it happened, and a moon lit by focused ÷ planned. */
function DayDial({ hourly, fraction }: { readonly hourly: readonly number[]; readonly fraction: number }) {
  const lit = moonPath(500, 500, R.moon + 54, fraction)
  return (
    <svg viewBox="0 0 1000 1000" className={styles.dayDialSvg} aria-hidden="true">
      <circle cx="500" cy="500" r="420" className={styles.dayTrack} />
      {[0, 6, 12, 18].map((hour) => {
        const [x0, y0] = polar(472, angleOf(hour * 60))
        const [x1, y1] = polar(498, angleOf(hour * 60))
        return <line key={hour} x1={x0} y1={y0} x2={x1} y2={y1} className={styles.dayTick} />
      })}
      {hourly.map((minutes, index) => {
        if (minutes <= 0) return null
        const start = (REVIEW_FIRST_HOUR + index) * 60
        return (
          <path
            key={index}
            d={sectorPath(366, 474, start + 3, start + 57, 8)}
            fill="#5ED6C3"
            fillOpacity={0.25 + 0.75 * Math.min(1, minutes / 60)}
          />
        )
      })}
      <circle cx="500" cy="500" r={R.moon + 54} className={styles.moonDark} />
      {lit ? <path d={lit} className={styles.moonLit} /> : null}
    </svg>
  )
}

export function Week() {
  const [hover, setHover] = useState<{ day: number; hour: number } | null>(null)
  const hovered = hover ? REVIEW_WEEK[hover.day] : undefined
  const hoveredMinutes = hover && hovered ? (hovered.hourly[hover.hour] ?? 0) : 0

  return (
    <div className={styles.week}>
      <header className={styles.weekHead}>
        <h1 className={styles.weekTitle}>Last week</h1>
        <p className={styles.weekHeadline}>{headline()}</p>
        <dl className={styles.weekStats}>
          <div>
            <dt>Focused</dt>
            <dd>
              {formatDurationShort(TOTALS.focusedMin)}
              <span>was {formatDurationShort(PREVIOUS_WEEK.focusedMin)}</span>
            </dd>
          </div>
          <div>
            <dt>Planned</dt>
            <dd>
              {formatDurationShort(TOTALS.plannedMin)}
              <span>was {formatDurationShort(PREVIOUS_WEEK.plannedMin)}</span>
            </dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {TOTALS.tasksDone} of {TOTALS.tasksPlanned}
              <span>was {PREVIOUS_WEEK.tasksDone} of {PREVIOUS_WEEK.tasksPlanned}</span>
            </dd>
          </div>
          <div>
            <dt>Focus sessions</dt>
            <dd>
              {TOTALS.sessions}
              <span>was {PREVIOUS_WEEK.sessions}</span>
            </dd>
          </div>
        </dl>
      </header>

      <section className={styles.weekSection} aria-labelledby="v2-days">
        <h2 id="v2-days" className={styles.sectionTitle}>
          Day by day
        </h2>
        <p className={styles.sectionNote}>
          Each ring shows when you focused; the moon fills with focused time against the plan.
        </p>
        <ol className={styles.dayDials}>
          {REVIEW_WEEK.map((day, index) => (
            <li key={day.short} className={styles.dayDial} style={{ "--i": index } as CSSProperties}>
              <DayDial hourly={day.hourly} fraction={day.focusedMin / day.plannedMin} />
              <span className={styles.dayName}>
                <abbr title={day.name}>{day.short}</abbr>
              </span>
              <span className={styles.dayFocus}>{formatDurationShort(day.focusedMin)}</span>
              <span className={styles.dayPlan}>of {formatDurationShort(day.plannedMin)}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className={styles.weekGrid}>
        <section className={styles.weekSection} aria-labelledby="v2-bars">
          <h2 id="v2-bars" className={styles.sectionTitle}>
            Focused against planned
          </h2>
          <p className={styles.sectionNote}>
            {BEST_DAY ? `${BEST_DAY.name} kept closest to plan, at ${percent(BEST_DAY.focusedMin, BEST_DAY.plannedMin)}%. ` : ""}
            {LONGEST_DAY ? `${LONGEST_DAY.name} had the most focus.` : ""}
          </p>
          <div className={styles.barLegend} aria-hidden="true">
            <span>
              <i className={styles.legendPlanned} /> Planned
            </span>
            <span>
              <i className={styles.legendFocused} /> Focused
            </span>
          </div>
          <div className={styles.bars} aria-hidden="true">
            <div className={styles.barAxis}>
              {SCALE_TICKS.map((tick) => (
                <span key={tick} style={{ left: `${(tick / SCALE_MAX) * 100}%` }}>
                  {tick / 60}h
                </span>
              ))}
            </div>
            {REVIEW_WEEK.map((day) => (
              <div key={day.short} className={styles.barRow}>
                <span className={styles.barDay}>{day.short}</span>
                <div className={styles.barTrack}>
                  {SCALE_TICKS.map((tick) => (
                    <i key={tick} className={styles.barGrid} style={{ left: `${(tick / SCALE_MAX) * 100}%` }} />
                  ))}
                  <span className={styles.barPlanned} style={{ width: `${(day.plannedMin / SCALE_MAX) * 100}%` }} />
                  <span className={styles.barFocused} style={{ width: `${(day.focusedMin / SCALE_MAX) * 100}%` }} />
                </div>
                <span className={styles.barValue}>
                  {formatDurationShort(day.focusedMin)}
                  <span> of {formatDurationShort(day.plannedMin)}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.weekSection} aria-labelledby="v2-kinds">
          <h2 id="v2-kinds" className={styles.sectionTitle}>
            Where the focus went
          </h2>
          <div className={styles.kindBar} aria-hidden="true">
            {BY_TAG.filter((tag) => tag.minutes > 0).map((tag) => (
              <span
                key={tag.id}
                style={{ flexGrow: tag.minutes, background: TAG_COLOR[tag.id] }}
                title={`${tag.label}: ${formatDuration(tag.minutes)}`}
              />
            ))}
          </div>
          <ul className={styles.kindList}>
            {BY_TAG.map((tag) => (
              <li key={tag.id}>
                <span className={styles.kindDot} style={{ background: TAG_COLOR[tag.id] }} aria-hidden />
                <span className={styles.kindName}>{tag.label}</span>
                <span className={styles.kindValue}>
                  {formatDurationShort(tag.minutes)}
                  <span> {percent(tag.minutes, BY_TAG_TOTAL)}%</span>
                </span>
              </li>
            ))}
          </ul>

          <h2 id="v2-heat" className={`${styles.sectionTitle} ${styles.heatTitle}`}>
            Hour by hour
          </h2>
          <p className={styles.sectionNote}>
            Focus peaked between {formatClock(PEAK_HOUR * 60)} and {formatClock((PEAK_HOUR + 1) * 60)}, with{" "}
            {formatDuration(HOUR_TOTALS[PEAK_INDEX] ?? 0)} across the week.
          </p>
          <div className={styles.heat} aria-hidden="true" onPointerLeave={() => setHover(null)}>
            <span />
            {HOURS.map((hour) => (
              <span key={hour} className={styles.heatHour}>
                {hour % 3 === 0 ? hour : ""}
              </span>
            ))}
            {REVIEW_WEEK.map((day, dayIndex) => [
              <span key={`${day.short}-label`} className={styles.heatDay}>
                {day.short.slice(0, 2)}
              </span>,
              ...day.hourly.map((minutes, hourIndex) => (
                <span
                  key={`${day.short}-${hourIndex}`}
                  className={`${styles.heatCell} ${hover?.day === dayIndex && hover.hour === hourIndex ? styles.heatCellOn : ""}`}
                  style={{ "--heat": Math.min(1, minutes / 60) } as CSSProperties}
                  data-empty={minutes === 0 ? "" : undefined}
                  onPointerEnter={() => setHover({ day: dayIndex, hour: hourIndex })}
                />
              )),
            ])}
          </div>
          <p className={styles.heatReadout} aria-hidden="true">
            {hover && hovered
              ? `${hovered.name}, ${formatClock((REVIEW_FIRST_HOUR + hover.hour) * 60)}: ${hoveredMinutes} min focused`
              : "Brighter teal means more focus in that hour. Point at a square for its minutes."}
          </p>
        </section>
      </div>

      <section className={styles.weekSection} aria-labelledby="v2-notes">
        <h2 id="v2-notes" className={styles.sectionTitle}>
          The week as a table
        </h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Last week, day by day</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Of plan</th>
                <th scope="col">Tasks done</th>
                <th scope="col">Sessions</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {REVIEW_WEEK.map((day) => (
                <tr key={day.short}>
                  <th scope="row">{day.name}</th>
                  <td>{formatDurationShort(day.focusedMin)}</td>
                  <td>{formatDurationShort(day.plannedMin)}</td>
                  <td>{percent(day.focusedMin, day.plannedMin)}%</td>
                  <td>
                    {day.tasksDone} of {day.tasksPlanned}
                  </td>
                  <td>{day.sessions}</td>
                  <td className={styles.noteCell}>{day.note}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{formatDurationShort(TOTALS.focusedMin)}</td>
                <td>{formatDurationShort(TOTALS.plannedMin)}</td>
                <td>{percent(TOTALS.focusedMin, TOTALS.plannedMin)}%</td>
                <td>
                  {TOTALS.tasksDone} of {TOTALS.tasksPlanned}
                </td>
                <td>{TOTALS.sessions}</td>
                <td className={styles.noteCell}>
                  The week before: {formatDurationShort(PREVIOUS_WEEK.focusedMin)} focused of{" "}
                  {formatDurationShort(PREVIOUS_WEEK.plannedMin)}.
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <details className={styles.details}>
          <summary>Focus by hour, as a table</summary>
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.tableDense}`}>
              <caption className={styles.srOnly}>Minutes focused in each hour, last week</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  {HOURS.map((hour) => (
                    <th key={hour} scope="col">
                      {formatClock(hour * 60)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {REVIEW_WEEK.map((day) => (
                  <tr key={day.short}>
                    <th scope="row">{day.short}</th>
                    {day.hourly.map((minutes, index) => (
                      <td key={index}>{minutes || ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  )
}
