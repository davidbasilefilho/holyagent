"use client"

import { CATEGORIES, PAST_WEEK, formatDuration, weekTotals, type ReviewDay } from "../../tide/data"
import { Mark } from "./controls"
import { signed, vars, type DaySummary } from "./model"

import shared from "./shared.module.css"
import styles from "./week.module.css"

const TOTALS = weekTotals()
const DAYS: readonly ReviewDay[] = PAST_WEEK
/** The longest bar on the chart, in minutes. Every bar is a share of it. */
const SCALE = Math.max(...DAYS.map((day) => Math.max(day.plannedMinutes, day.focusedMinutes)))
const AVERAGE = TOTALS.focusedMinutes / DAYS.length
const MAX_DELTA = Math.max(...DAYS.map((day) => Math.abs(day.focusedMinutes - AVERAGE)))

const WEEKDAY_NAMES: Readonly<Record<string, string>> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
}

function dayName(day: ReviewDay): string {
  return `${WEEKDAY_NAMES[day.weekday] ?? day.weekday} ${day.date}`
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

/** The weekly review: a typographic table of last week with paired bars for each day. */
export function Week({ today }: { readonly today: DaySummary }) {
  const best = TOTALS.bestDay
  const first = DAYS[0]
  const last = DAYS[DAYS.length - 1]
  const categories = CATEGORIES.map((category) => ({
    ...category,
    minutes: TOTALS.byCategory[category.id],
  })).toSorted((a, b) => b.minutes - a.minutes)
  const categoryTotal = categories.reduce((sum, item) => sum + item.minutes, 0)

  return (
    <div className={styles.week}>
      <header className={styles.intro}>
        <h2 className={styles.title}>Last week</h2>
        <p className={styles.range}>
          {first ? dayName(first) : ""} to {last ? dayName(last) : ""}
        </p>
        <p className={styles.dek}>
          You focused for {formatDuration(TOTALS.focusedMinutes)}, {percent(TOTALS.focusRatio)} of
          the {formatDuration(TOTALS.plannedMinutes)} you planned. {dayName(best)} was the strongest
          day, with {formatDuration(best.focusedMinutes)}.
        </p>
        <p className={styles.legend}>
          <span className={styles.key}>
            <span className={styles.swatchPlanned} aria-hidden="true" />
            Planned
          </span>
          <span className={styles.key}>
            <span className={styles.swatchFocused} aria-hidden="true" />
            Focused
          </span>
          <span className={styles.key}>
            <span className={styles.swatchAverage} aria-hidden="true" />
            Average focused day, {formatDuration(AVERAGE)}
          </span>
        </p>
      </header>

      <table className={styles.table}>
        <caption className={shared.srOnly}>
          Planned and focused time, tasks done, and difference from the week's average, by day
        </caption>
        <thead className={styles.headRow}>
          <tr className={styles.row}>
            <th scope="col" className={styles.dayCell}>
              Day
            </th>
            <th scope="col" className={styles.barsCell}>
              Planned and focused
            </th>
            <th scope="col" className={styles.doneCell}>
              Tasks done
            </th>
            <th scope="col" className={styles.deltaCell}>
              Against average
            </th>
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day, index) => {
            const delta = day.focusedMinutes - AVERAGE
            return (
              <tr key={day.weekday} className={styles.row} style={vars({ "--n": index })}>
                <th scope="row" className={styles.dayCell}>
                  <span className={styles.weekday}>{day.weekday}</span>
                  <span className={styles.date}>{day.date}</span>
                </th>
                <td className={styles.barsCell}>
                  <span className={shared.srOnly}>
                    Planned {formatDuration(day.plannedMinutes)}, focused{" "}
                    {formatDuration(day.focusedMinutes)}.
                  </span>
                  <div className={styles.pair} aria-hidden="true">
                    <div className={styles.tracks}>
                      <div className={styles.trackRow}>
                        <span
                          className={styles.planned}
                          style={vars({ "--v": day.plannedMinutes / SCALE })}
                        />
                      </div>
                      <div className={styles.trackRow}>
                        <span
                          className={styles.focused}
                          style={vars({ "--v": day.focusedMinutes / SCALE })}
                        />
                      </div>
                      <span className={styles.average} style={vars({ "--a": AVERAGE / SCALE })} />
                    </div>
                    <div className={styles.values}>
                      <span>{formatDuration(day.plannedMinutes)}</span>
                      <span className={styles.focusedValue}>
                        {formatDuration(day.focusedMinutes)}
                      </span>
                    </div>
                  </div>
                </td>
                <td className={styles.doneCell}>
                  <span className={styles.fraction} aria-hidden="true">
                    {day.tasksDone}/{day.tasksPlanned}
                  </span>
                  <span className={shared.srOnly}>
                    {day.tasksDone} of {day.tasksPlanned} tasks done
                  </span>
                </td>
                <td className={styles.deltaCell}>
                  <span className={styles.deltaText} aria-hidden="true">
                    {signed(delta, formatDuration)}
                  </span>
                  <span className={shared.srOnly}>
                    {Math.round(delta) === 0
                      ? "On the week's average"
                      : `${formatDuration(Math.abs(delta))} ${delta > 0 ? "above" : "below"} the week's average`}
                  </span>
                  <span className={styles.diverge} aria-hidden="true">
                    <span
                      className={delta >= 0 ? styles.above : styles.below}
                      style={vars({ "--d": Math.abs(delta) / MAX_DELTA })}
                    />
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot className={styles.footRow}>
          <tr className={styles.row}>
            <th scope="row" className={styles.dayCell}>
              <span className={styles.weekday}>Week</span>
            </th>
            <td className={`${styles.barsCell} ${styles.totals}`}>
              <span>
                <span className={styles.totalLabel}>Planned</span>{" "}
                {formatDuration(TOTALS.plannedMinutes)}
              </span>
              <span>
                <span className={styles.totalLabel}>Focused</span>{" "}
                {formatDuration(TOTALS.focusedMinutes)}, {percent(TOTALS.focusRatio)} of plan
              </span>
            </td>
            <td className={styles.doneCell}>
              <span className={styles.fraction} aria-hidden="true">
                {TOTALS.tasksDone}/{TOTALS.tasksPlanned}
              </span>
              <span className={shared.srOnly}>
                {TOTALS.tasksDone} of {TOTALS.tasksPlanned} tasks done
              </span>
            </td>
            <td className={styles.deltaCell}>
              <span className={styles.deltaText}>{formatDuration(AVERAGE)} a day</span>
            </td>
          </tr>
        </tfoot>
      </table>

      <aside className={styles.side} aria-label="More from the week">
        <section className={styles.block}>
          <h3 className={styles.sideHeading}>Where the focus went</h3>
          <ul className={styles.categories}>
            {categories.map((item) => (
              <li key={item.id}>
                <span className={styles.categoryName}>
                  <Mark category={item.id} />
                  {item.label}
                </span>
                <span className={styles.categoryTime}>{formatDuration(item.minutes)}</span>
                <span className={styles.categoryShare}>
                  {percent(categoryTotal === 0 ? 0 : item.minutes / categoryTotal)}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.block}>
          <h3 className={styles.sideHeading}>Today so far</h3>
          <dl className={styles.todayList}>
            <div>
              <dt>Planned</dt>
              <dd>{formatDuration(today.plannedMinutes)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{formatDuration(today.focusedMinutes)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {today.tasksDone} of {today.tasksTotal}
              </dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  )
}
