import { categoryName } from "../../tide/data"
import { bestDay, type Day, focusByCategory, weekTotals } from "../../tide/state"
import { length, monthShort, weekday } from "../../tide/time"
import { Square } from "./square"

import styles from "./grid.module.css"

/** The week as a plain table with a bar in each row, and where the focus went. */
export function WeekTable({ days }: { readonly days: ReadonlyArray<Day> }) {
  const totals = weekTotals(days)
  const longest = Math.max(...days.map((day) => day.planned), 1)
  const best = bestDay(days)
  const categories = focusByCategory(days)
  return (
    // The week scrolls on a small screen, so it takes the keyboard's focus.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} aria-label="Past week" tabIndex={0}>
      <section aria-labelledby="week-title" className={styles.weekMain}>
        <div className={styles.head}>
          <h2 id="week-title">Seven days</h2>
          <p className={styles.key}>
            <i data-kind="focused" aria-hidden="true" /> Focused
            <i data-kind="planned" aria-hidden="true" /> Planned
          </p>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
              <th scope="col" className={styles.barCell}>
                Focused of planned
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.date.getTime()} style={{ "--row": index } as React.CSSProperties}>
                <th scope="row">
                  {weekday(day.date)}
                  <span>
                    {day.today ? "Today so far" : `${day.date.getDate()} ${monthShort(day.date)}`}
                  </span>
                </th>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td>
                  {day.done} of {day.count}
                </td>
                <td className={styles.barCell}>
                  <span className="sr-only">
                    {Math.round((day.focused / Math.max(day.planned, 1)) * 100)}%
                  </span>
                  <span className={styles.bar} aria-hidden="true">
                    <i data-kind="planned" style={{ width: `${(day.planned / longest) * 100}%` }} />
                    <i data-kind="focused" style={{ width: `${(day.focused / longest) * 100}%` }} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{length(totals.focused)}</td>
              <td>{length(totals.planned)}</td>
              <td>
                {totals.done} of {totals.count}
              </td>
              <td className={styles.barCell}>
                {totals.count - totals.done} {totals.count - totals.done === 1 ? "task" : "tasks"}{" "}
                left open
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title" className={styles.where}>
        <div className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <p className={styles.share}>
          {Math.round((totals.focused / Math.max(totals.planned, 1)) * 100)}%
          <small>
            of the plan was focused.
            {best === undefined
              ? ""
              : ` ${weekday(best.date)} was the fullest day, with ${length(best.focused)}.`}
          </small>
        </p>
        <ul>
          {categories.map(({ category, focused }) => (
            <li key={category}>
              <Square category={category} />
              <span>{categoryName(category)}</span>
              <span>{Math.round((focused / Math.max(totals.focused, 1)) * 100)}%</span>
              <span>{length(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}
