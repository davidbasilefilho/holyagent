"use client"

import type { CSSProperties } from "react"

import { DAY_START, PAST_WEEK, weekTotals, type Task } from "../../tide/data"
import {
  HEAT_HOURS,
  heatLevel,
  hourLabel,
  hourlyFocus,
  shortDuration,
  signedMinutes,
} from "./model"

import ui from "./ui.module.css"
import styles from "./week.module.css"

const LEGEND = ["0", "1 to 15", "16 to 30", "31 to 45", "46 to 60"] as const

/** The weekly review: a punch-card heatmap of focus by day and hour, and the numbers behind it. */
export function Week({ tasks }: { readonly tasks: readonly Task[] }) {
  const totals = weekTotals()
  const average = totals.focusedMinutes / PAST_WEEK.length
  const heat = PAST_WEEK.map((day) => hourlyFocus(day))
  const peak = PAST_WEEK.reduce(
    (best, day, index) => {
      const hours = heat[index] ?? []
      const top = Math.max(...hours)
      return top > best.minutes ? { day, minutes: top, hour: hours.indexOf(top) } : best
    },
    { day: PAST_WEEK[0]!, minutes: 0, hour: 0 },
  )

  const scheduled = tasks.filter((task) => task.start !== null)
  const today = {
    planned: scheduled.reduce((sum, task) => sum + task.minutes, 0),
    focused: Math.round(tasks.reduce((sum, task) => sum + task.focusedMs, 0) / 60_000),
    done: tasks.filter((task) => task.done).length,
    total: tasks.length,
  }
  const first = PAST_WEEK[0]
  const last = PAST_WEEK.at(-1)

  return (
    <section className={styles.week} aria-labelledby="punch-week-title">
      <header className={styles.head}>
        <h2 id="punch-week-title" className={styles.title}>
          {first?.weekday} {first?.date} to {last?.weekday} {last?.date}
        </h2>
        <p className={styles.summary}>
          <strong>{shortDuration(totals.focusedMinutes)}</strong> focused of{" "}
          {shortDuration(totals.plannedMinutes)} planned, {Math.round(totals.focusRatio * 100)}%.{" "}
          {totals.tasksDone} of {totals.tasksPlanned} tasks done in {totals.sessions} sessions. Best
          day: {totals.bestDay.weekday} {totals.bestDay.date} with{" "}
          {shortDuration(totals.bestDay.focusedMinutes)}.
        </p>
      </header>

      <div className={styles.layout}>
        <figure className={styles.figure}>
          <p className={ui.sr}>
            {`Punch card of focused minutes by day and hour, ${first?.weekday} ${first?.date} to ${last?.weekday} ${last?.date}. Darker cells mean more focus. The busiest hour was ${peak.day.weekday} ${peak.day.date} at ${hourLabel(DAY_START + peak.hour * 60)} with ${peak.minutes} minutes. The table next to it has each day's totals.`}
          </p>
          <div className={styles.heat} aria-hidden="true">
            <span className={styles.corner} />
            {PAST_WEEK.map((day) => (
              <span className={styles.dayHead} key={day.date}>
                <span className={styles.weekday}>{day.weekday}</span>
                <span className={styles.date}>{day.date}</span>
              </span>
            ))}
            {Array.from({ length: HEAT_HOURS }, (_, hour) => (
              <HeatRow key={hour} hour={hour} heat={heat} />
            ))}
          </div>
          <figcaption className={styles.legend}>
            <span className={styles.legendTitle}>Minutes focused in an hour</span>
            <ul className={styles.swatches}>
              {LEGEND.map((label, level) => (
                <li key={label} className={styles.swatch}>
                  <span className={styles.chip} data-level={level} aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </figcaption>
        </figure>

        <div className={styles.numbers}>
          <table className={styles.table}>
            <caption className={styles.caption}>
              Each day against the week&rsquo;s average of {shortDuration(average)} focused
            </caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Done</th>
                <th scope="col">Vs average</th>
              </tr>
            </thead>
            <tbody>
              {PAST_WEEK.map((day) => (
                <tr key={day.date}>
                  <th scope="row">
                    {day.weekday} {day.date}
                  </th>
                  <td>{shortDuration(day.plannedMinutes)}</td>
                  <td>{shortDuration(day.focusedMinutes)}</td>
                  <td>
                    {day.tasksDone} of {day.tasksPlanned}
                  </td>
                  <td>{signedMinutes(day.focusedMinutes - average)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Today</th>
                <td>{shortDuration(today.planned)}</td>
                <td>{shortDuration(today.focused)}</td>
                <td>
                  {today.done} of {today.total}
                </td>
                <td>so far</td>
              </tr>
            </tfoot>
          </table>

          <section className={styles.notes} aria-labelledby="punch-notes-title">
            <h3 id="punch-notes-title" className={styles.notesTitle}>
              How the days went
            </h3>
            <dl className={styles.noteList}>
              {PAST_WEEK.map((day) => (
                <div key={day.date} className={styles.note}>
                  <dt>
                    {day.weekday} {day.date}
                  </dt>
                  <dd>{day.note}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </section>
  )
}

function HeatRow({
  hour,
  heat,
}: {
  readonly hour: number
  readonly heat: readonly (readonly number[])[]
}) {
  return (
    <>
      <span className={styles.hour}>{hourLabel(DAY_START + hour * 60)}</span>
      {heat.map((minutes, dayIndex) => {
        const value = minutes[hour] ?? 0
        return (
          <span
            key={dayIndex}
            className={styles.cell}
            data-level={heatLevel(value)}
            style={{ ["--col" as string]: dayIndex } as CSSProperties}
          >
            {value > 0 ? value : ""}
          </span>
        )
      })}
    </>
  )
}
