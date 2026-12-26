import type { CSSProperties } from "react"

import { WEEK, WEEK_TOTALS } from "../../tide/data"
import { dayOfMonth, lastWeek, length, weekRange } from "../../tide/time"
import { Mark } from "./grid"

import styles from "./grid.module.css"

const LONGEST = Math.max(...WEEK.map((day) => Math.max(day.planned, day.focused)))

/** Minutes as h:mm, so a column of them lines up. */
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

/** Last week as a table, one row for each day, and where its focus went. */
export function Week({ today }: { readonly today: Date }) {
  const dates = lastWeek(today)
  const { planned, focused, done, count, best, categories } = WEEK_TOTALS
  return (
    <>
      <section className={styles["days"]} aria-labelledby="grid-week">
        <div className={styles["head"]}>
          <h2 id="grid-week">Last week</h2>
          <span className={styles["state"]}>{weekRange(today)}</span>
        </div>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles["wide"]}>
                Focused of planned
              </th>
              <th scope="col">
                <i className={styles["key"]} data-focused="" /> Focused
              </th>
              <th scope="col">
                <i className={styles["key"]} /> Planned
              </th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day, index) => {
              const date = dates[index]
              return (
                <tr key={day.name}>
                  <th scope="row">
                    <span className={styles["long"]}>{day.name}</span>
                    <span className={styles["short"]} aria-hidden="true">
                      {day.short}
                    </span>
                    <span className={styles["number"]}>
                      {date === undefined ? "" : dayOfMonth(date)}
                    </span>
                  </th>
                  <td className={styles["wide"]}>
                    <span
                      className={styles["bar"]}
                      style={
                        {
                          "--planned": day.planned / LONGEST,
                          "--focused": day.focused / LONGEST,
                          "--row": index,
                        } as CSSProperties
                      }
                    >
                      {Math.round((day.focused / day.planned) * 100)}% of the plan
                    </span>
                  </td>
                  <td>{hours(day.focused)}</td>
                  <td>{hours(day.planned)}</td>
                  <td>
                    {day.done}/{day.tasks.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={styles["wide"]}>
                Most focused on {best.name}, {length(best.focused)}
              </td>
              <td>{hours(focused)}</td>
              <td>{hours(planned)}</td>
              <td>
                {done}/{count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={styles["went"]} aria-labelledby="grid-went">
        <div className={styles["head"]}>
          <h2 id="grid-went">Where the focus went</h2>
        </div>
        <ul>
          {categories.map(({ category, focused: minutes }) => (
            <li key={category.id}>
              <Mark category={category.id} />
              <span>{category.name}</span>
              <span className={styles["time"]}>{Math.round((minutes / focused) * 100)}%</span>
              <span className={styles["time"]}>{hours(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
