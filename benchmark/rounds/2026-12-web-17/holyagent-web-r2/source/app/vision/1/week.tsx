import type { CSSProperties } from "react"

import { CATEGORY_NAMES, weekTotals } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { duration, hoursAndMinutes, shortDate, weekday } from "../../tide/time"
import { Mark } from "./vision"

import styles from "./vision.module.css"

const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100)

/** The weekly review: a table with a bar in each row, and where the focus went by category. */
export const Week = ({ tide }: { readonly tide: Tide }) => {
  const { week } = tide
  const totals = weekTotals(week)
  const longest = Math.max(...week.map((day) => Math.max(day.planned, day.focused)), 1)
  const most = Math.max(...totals.categories.map(({ minutes }) => minutes), 1)
  return (
    <main className={styles.week}>
      <section aria-labelledby="week-title">
        <div className={styles.columnHead}>
          <h2 id="week-title">Past seven days</h2>
          <p>
            {shortDate(week[0]?.date ?? tide.date)} to {shortDate(tide.date)}
          </p>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barCell} aria-label="Focused and planned">
                <span className={styles.legend}>
                  <span data-kind="focused">Focused</span> <span data-kind="planned">Planned</span>
                </span>
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day, index) => (
              <tr key={day.key} data-today={day.isToday || undefined}>
                <th scope="row">
                  {day.isToday ? "Today" : weekday(day.date)}
                  <span>{shortDate(day.date)}</span>
                </th>
                <td className={styles.barCell}>
                  <span
                    className={styles.bar}
                    style={{ "--delay": `${index * 30}ms` } as CSSProperties}
                    aria-hidden="true"
                  >
                    <span
                      className={styles.barPlanned}
                      style={{ width: `${(day.planned / longest) * 100}%` }}
                    />
                    <span
                      className={styles.barFocused}
                      data-running={(day.isToday && tide.focus?.running) || undefined}
                      style={{ width: `${(day.focused / longest) * 100}%` }}
                    />
                  </span>
                  <span className={styles.share}>
                    {percent(day.focused, day.planned)}%
                    <span className="sr-only"> of the plan</span>
                  </span>
                </td>
                <td>{hoursAndMinutes(day.focused)}</td>
                <td>{hoursAndMinutes(day.planned)}</td>
                <td>
                  {day.done} of {day.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={styles.barCell}>
                {percent(totals.focused, totals.planned)}% of the plan
              </td>
              <td>{hoursAndMinutes(totals.focused)}</td>
              <td>{hoursAndMinutes(totals.planned)}</td>
              <td>
                {totals.done} of {totals.total}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={styles.columnHead}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles.where}>
          {totals.categories.map(({ id, minutes }, index) => (
            <li key={id} style={{ "--delay": `${index * 30}ms` } as CSSProperties}>
              <span className={styles.whereName}>
                <Mark category={id} />
                {CATEGORY_NAMES[id]}
              </span>
              <span className={styles.whereTime}>{duration(minutes)}</span>
              <span className={styles.whereBar} aria-hidden="true">
                <span data-category={id} style={{ width: `${(minutes / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
