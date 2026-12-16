"use client"

import type { CSSProperties } from "react"

import {
  PREVIOUS_WEEK,
  REVIEW_FIRST_HOUR,
  REVIEW_WEEK,
  type TideState,
  formatClock,
  formatDuration,
  todaySummary,
  visuallyHidden,
} from "../../../lib/tide"
import { addDays, formatShortDate, previousMonday } from "./shared"
import styles from "./vision1.module.css"

type Vars = CSSProperties & Record<`--${string}`, string | number>

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

const TOTALS = {
  plannedMin: sum(REVIEW_WEEK.map((day) => day.plannedMin)),
  focusedMin: sum(REVIEW_WEEK.map((day) => day.focusedMin)),
  tasksPlanned: sum(REVIEW_WEEK.map((day) => day.tasksPlanned)),
  tasksDone: sum(REVIEW_WEEK.map((day) => day.tasksDone)),
  sessions: sum(REVIEW_WEEK.map((day) => day.sessions)),
}

/** The bar scale: the longest planned day, rounded up to two hours. */
const SCALE_MIN = Math.ceil(Math.max(...REVIEW_WEEK.map((day) => day.plannedMin)) / 120) * 120
const SCALE_TICKS = Array.from({ length: SCALE_MIN / 120 + 1 }, (_, index) => index * 120)

const HOUR_COUNT = REVIEW_WEEK[0]?.hourly.length ?? 17
const HOURS = Array.from({ length: HOUR_COUNT }, (_, index) => REVIEW_FIRST_HOUR + index)

const hourTotals = HOURS.map((_, index) => sum(REVIEW_WEEK.map((day) => day.hourly[index] ?? 0)))
const peakIndex = hourTotals.indexOf(Math.max(...hourTotals))
const peakHour = REVIEW_FIRST_HOUR + peakIndex
const bestDay = REVIEW_WEEK.toSorted((a, b) => b.focusedMin - a.focusedMin)[0]

const level = (minutes: number) => (minutes === 0 ? 0 : minutes < 20 ? 1 : minutes < 40 ? 2 : 3)
const LEVELS = [
  { level: 0, label: "None" },
  { level: 1, label: "Under 20 min" },
  { level: 2, label: "20 to 39 min" },
  { level: 3, label: "40 min or more" },
]

function difference(current: number, previous: number, unit: (value: number) => string, noun: string) {
  const delta = current - previous
  if (delta === 0) return `Same ${noun} as the week before`
  return `${unit(Math.abs(delta))} ${delta > 0 ? "more" : "less"} ${noun} than the week before`
}

function weekRange(monday: number): string {
  const sunday = addDays(monday, 6)
  const first = new Date(monday)
  const last = new Date(sunday)
  const month = (date: Date) => new Intl.DateTimeFormat("en-GB", { month: "long" }).format(date)
  return first.getMonth() === last.getMonth()
    ? `${first.getDate()} to ${last.getDate()} ${month(last)}`
    : `${first.getDate()} ${month(first)} to ${last.getDate()} ${month(last)}`
}

/** The facing page: last week as a hand-ruled table, with the margin holding the totals. */
export function Week({ state, now }: { readonly state: TideState; readonly now: number | null }) {
  const monday = now === null ? null : previousMonday(now)
  const today = todaySummary(state, now)
  const focusShare = Math.round((TOTALS.focusedMin / TOTALS.plannedMin) * 100)

  return (
    <div className={styles.weekSheet}>
      <aside className={styles.weekMargin} aria-labelledby="week-heading">
        <h2 id="week-heading" className={styles.weekTitle}>
          {monday === null ? "Last week" : `Week of ${weekRange(monday)}`}
        </h2>
        <dl className={styles.totals}>
          <div className={styles.totalFocus}>
            <dt>Focused</dt>
            <dd>
              <span className={styles.bigFigure}>{formatDuration(TOTALS.focusedMin)}</span>
              <span className={styles.figureNote}>
                of {formatDuration(TOTALS.plannedMin)} planned, {focusShare}%
              </span>
            </dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              <span className={styles.midFigure}>{TOTALS.tasksDone}</span>
              <span className={styles.figureNote}>of {TOTALS.tasksPlanned}</span>
            </dd>
          </div>
          <div>
            <dt>Focus sessions</dt>
            <dd>
              <span className={styles.midFigure}>{TOTALS.sessions}</span>
            </dd>
          </div>
        </dl>

        <h3 className={styles.marginSubhead}>Against the week before</h3>
        <ul className={styles.compare}>
          <li>
            {difference(TOTALS.focusedMin, PREVIOUS_WEEK.focusedMin, formatDuration, "focus")}{" "}
            <span className={styles.figureNote}>({formatDuration(PREVIOUS_WEEK.focusedMin)})</span>
          </li>
          <li>
            {difference(TOTALS.tasksDone, PREVIOUS_WEEK.tasksDone, String, "tasks done")}{" "}
            <span className={styles.figureNote}>({PREVIOUS_WEEK.tasksDone})</span>
          </li>
          <li>
            {difference(TOTALS.plannedMin, PREVIOUS_WEEK.plannedMin, formatDuration, "planned")}{" "}
            <span className={styles.figureNote}>({formatDuration(PREVIOUS_WEEK.plannedMin)})</span>
          </li>
        </ul>

        <h3 className={styles.marginSubhead}>Today so far</h3>
        <p className={styles.todayNote}>
          {formatDuration(today.focusedMin)} focused of {formatDuration(today.plannedMin)} planned, {today.tasksDone}{" "}
          of {state.tasks.length} tasks done.
        </p>
      </aside>

      <div className={styles.weekMain}>
        <section aria-labelledby="days-heading" className={styles.weekSection}>
          <div className={styles.sectionHead}>
            <h3 id="days-heading" className={styles.sectionTitle}>
              Day by day
            </h3>
            <ul className={styles.legend} aria-label="Key">
              <li>
                <span className={`${styles.legendSwatch} ${styles.swatchPlanned}`} aria-hidden="true" />
                Planned
              </li>
              <li>
                <span className={`${styles.legendSwatch} ${styles.swatchFocused}`} aria-hidden="true" />
                Focused
              </li>
              <li>
                <Tally count={5} />
                Tasks done
              </li>
            </ul>
          </div>
          <table className={styles.weekTable}>
            <caption style={visuallyHidden}>
              Planned and focused time, tasks done and a note for each day of last week
            </caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className={styles.barHead}>
                  <span className={styles.barHeadLabel}>Focused of planned</span>
                  <span className={styles.scale} aria-hidden="true">
                    {SCALE_TICKS.map((tick) => (
                      <span key={tick} style={{ left: `${(tick / SCALE_MIN) * 100}%` }}>
                        {tick === 0 ? "0" : `${tick / 60} h`}
                      </span>
                    ))}
                  </span>
                </th>
                <th scope="col">Done</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {REVIEW_WEEK.map((day, index) => (
                <tr key={day.name}>
                  <th scope="row" className={styles.dayCell}>
                    <span className={styles.dayName}>{day.name}</span>
                    <span className={styles.dayDate}>
                      {monday === null ? " " : formatShortDate(addDays(monday, index))}
                    </span>
                  </th>
                  <td className={styles.barCell}>
                    <span
                      className={styles.bar}
                      style={
                        {
                          "--planned": day.plannedMin / SCALE_MIN,
                          "--focused": day.focusedMin / SCALE_MIN,
                          "--hour-share": 60 / SCALE_MIN,
                        } as Vars
                      }
                      aria-hidden="true"
                    >
                      <span className={styles.barPlanned} />
                      <span className={styles.barFocused} />
                    </span>
                    <span className={styles.barText}>
                      <strong>{formatDuration(day.focusedMin)}</strong> of {formatDuration(day.plannedMin)}
                    </span>
                  </td>
                  <td className={styles.tallyCell}>
                    <Tally count={day.tasksDone} />
                    <span className={styles.tallyText}>
                      <strong>{day.tasksDone}</strong> of {day.tasksPlanned}
                    </span>
                  </td>
                  <td className={styles.noteCell}>{day.note}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={styles.dayCell}>
                  <span className={styles.dayName}>Week</span>
                </th>
                <td className={styles.barCell}>
                  <span className={styles.barText}>
                    <strong>{formatDuration(TOTALS.focusedMin)}</strong> of {formatDuration(TOTALS.plannedMin)}
                  </span>
                </td>
                <td className={styles.tallyCell}>
                  <span className={styles.tallyText}>
                    <strong>{TOTALS.tasksDone}</strong> of {TOTALS.tasksPlanned}
                  </span>
                </td>
                <td className={styles.noteCell}>
                  {difference(TOTALS.focusedMin, PREVIOUS_WEEK.focusedMin, formatDuration, "focus")}.
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        <section aria-labelledby="hours-heading" className={styles.weekSection}>
          <div className={styles.sectionHead}>
            <h3 id="hours-heading" className={styles.sectionTitle}>
              Where the focus went
            </h3>
            <ul className={styles.legend} aria-label="Key">
              {LEVELS.map((item) => (
                <li key={item.level}>
                  <span className={styles.heatSwatch} data-level={item.level} aria-hidden="true" />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>
          <p className={styles.heatSummary}>
            Most focus landed between {formatClock(peakHour * 60)} and {formatClock((peakHour + 1) * 60)}:{" "}
            {formatDuration(hourTotals[peakIndex] ?? 0)} across the week.
            {bestDay ? ` ${bestDay.name} was the strongest day, with ${formatDuration(bestDay.focusedMin)}.` : ""}
          </p>
          <div className={styles.heatWrap}>
            <table className={styles.heat}>
              <caption style={visuallyHidden}>Focused minutes in each hour of each day, from 06:00 to 23:00</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span style={visuallyHidden}>Day</span>
                  </th>
                  {HOURS.map((hour) => (
                    <th key={hour} scope="col">
                      <span aria-hidden="true">{hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}</span>
                      <span style={visuallyHidden}>{formatClock(hour * 60)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {REVIEW_WEEK.map((day) => (
                  <tr key={day.name}>
                    <th scope="row">
                      <span aria-hidden="true">{day.short}</span>
                      <span style={visuallyHidden}>{day.name}</span>
                    </th>
                    {day.hourly.map((minutes, index) => (
                      <td
                        key={HOURS[index]}
                        data-level={level(minutes)}
                        title={`${day.name}, ${formatClock((REVIEW_FIRST_HOUR + index) * 60)}: ${minutes} min`}
                      >
                        <span style={visuallyHidden}>{minutes === 0 ? "none" : `${minutes} min`}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

const JITTER = [0.6, -0.5, 0.3, -0.8, 0.4, -0.2, 0.7]

/** Tally marks in groups of five, drawn in pencil. */
function Tally({ count }: { readonly count: number }) {
  const groups = Math.ceil(count / 5)
  const width = Math.max(1, groups) * 30
  const marks = Array.from({ length: count }, (_, index) => index)
  return (
    <svg className={styles.tally} width={width} height={22} viewBox={`0 0 ${width} 22`} aria-hidden="true">
      {marks.map((index) => {
        const group = Math.floor(index / 5)
        const position = index % 5
        const jitter = JITTER[index % JITTER.length] ?? 0
        const x0 = group * 30 + 3
        if (position === 4) {
          return <line key={index} x1={x0 - 2} y1={16 + jitter} x2={x0 + 22} y2={6 - jitter} />
        }
        const x = x0 + position * 6 + jitter * 0.6
        return <line key={index} x1={x} y1={3 + jitter} x2={x - jitter * 0.8} y2={19 - jitter * 0.5} />
      })}
    </svg>
  )
}
