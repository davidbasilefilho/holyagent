import type { CSSProperties } from "react"

import { BEST_DAY, CATEGORY_NAMES, LAST_WEEK, WEEK_CATEGORIES, WEEK_TOTALS } from "../../tide/data"
import { duration, lastWeekDates, percent } from "../../tide/time"
import { Mark } from "./grid"

import styles from "./grid.module.css"

/** The longest bar of the table: the largest plan of the week. */
const LONGEST = Math.max(...LAST_WEEK.map((day) => day.planned))

/** The week as a table, one row a day, and the short list of where the focus went. */
export function Week({ today }: { readonly today: number }) {
  const dates = lastWeekDates(today)
  return (
    <main className={styles.week}>
      <section className={styles.days} aria-labelledby="grid-days">
        <div className={styles.head}>
          <h2 id="grid-days">Days</h2>
          <span>{percent(WEEK_TOTALS.focused, WEEK_TOTALS.planned)}% of the plan focused</span>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barHead}>
                <span className={styles.key}>
                  <i /> Focused
                </span>
                <span className={styles.key}>
                  <i data-planned="" /> Planned
                </span>
              </th>
              <th scope="col" className={styles.wide}>
                Planned
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {LAST_WEEK.map((day, index) => (
              <tr key={day.name} data-best={index === BEST_DAY ? "" : undefined}>
                <th scope="row">
                  {day.name}
                  <small>
                    {index === BEST_DAY
                      ? "Most focused"
                      : `${dates[index]?.day} ${dates[index]?.month}`}
                  </small>
                </th>
                <td className={styles.barCell}>
                  <span className={styles.srOnly}>
                    {percent(day.focused, day.planned)}% of the plan
                  </span>
                  <div
                    className={styles.bar}
                    style={
                      {
                        "--planned": day.planned / LONGEST,
                        "--focused": day.focused / LONGEST,
                        "--row": index,
                      } as CSSProperties
                    }
                    aria-hidden="true"
                  >
                    <i />
                    <b />
                  </div>
                </td>
                <td className={styles.wide}>{duration(day.planned)}</td>
                <td>{duration(day.focused)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={styles.barCell}>
                <span className={styles.wide}>
                  {duration(WEEK_TOTALS.planned - WEEK_TOTALS.focused)} of the plan not focused
                </span>
                <span className={styles.srOnly}>
                  {percent(WEEK_TOTALS.focused, WEEK_TOTALS.planned)}% of the plan
                </span>
              </td>
              <td className={styles.wide}>{duration(WEEK_TOTALS.planned)}</td>
              <td>{duration(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={styles.where} aria-labelledby="grid-where">
        <div className={styles.head}>
          <h2 id="grid-where">Where the focus went</h2>
        </div>
        <dl>
          {WEEK_CATEGORIES.map((category) => (
            <div key={category.id}>
              <dt>
                <Mark category={category.id} />
                {CATEGORY_NAMES[category.id]}
              </dt>
              <dd>{duration(category.focused)}</dd>
              <dd>{percent(category.focused, WEEK_TOTALS.focused)}%</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  )
}
