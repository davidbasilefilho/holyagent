import type { CSSProperties } from "react"

import { duration } from "../../tide/time"
import { percent, reviewOf } from "../../tide/week"
import { Square } from "./grid"

import styles from "./grid.module.css"

/** `345` as `5:45`. */
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

/** The past seven days as a table, and where their focus went. */
export function Week({ today }: { readonly today: string }) {
  const review = reviewOf(today)
  const longest = Math.max(...review.days.map((day) => day.planned))
  const first = review.days[0]?.date
  const last = review.days.at(-1)?.date
  return (
    <div className={styles["week"]}>
      <section className={styles["weekDays"]} aria-labelledby="week-title">
        <div className={styles["columnHead"]}>
          <h2 id="week-title">
            Week, {first?.day} {first?.month === last?.month ? "" : first?.month} to {last?.day}{" "}
            {last?.month}
          </h2>
        </div>
        <p className={styles["lead"]}>
          You focused for {duration(review.focused)} of the {duration(review.planned)} you planned
          and finished {review.done} of {review.tasks} tasks. {review.best.date.weekday} held the
          most focus, {duration(review.best.focused)}.
        </p>
        <table className={styles["table"]}>
          <caption className="visually-hidden">
            Time planned, time focused and tasks done on each of the past seven days
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col" className={styles["barHead"]}>
                <span className={styles["keyFocused"]}>Focused</span>
                <span className={styles["keyPlanned"]}>Planned</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day, index) => (
              <tr key={day.date.weekday}>
                <th scope="row">
                  <abbr title={day.date.weekday}>{day.date.weekday.slice(0, 3)}</abbr>{" "}
                  <span className={styles["quiet"]}>{day.date.day}</span>
                </th>
                <td className={styles["times"]}>{hours(day.planned)}</td>
                <td className={styles["times"]}>{hours(day.focused)}</td>
                <td>
                  {day.done}
                  <span className={styles["quiet"]}> of {day.tasks.length}</span>
                </td>
                <td className={styles["barCell"]}>
                  <span className="visually-hidden">
                    {percent(day.focused, day.planned)}% of the plan
                  </span>
                  <span
                    className={styles["bar"]}
                    aria-hidden="true"
                    style={
                      {
                        width: `${(day.planned / longest) * 100}%`,
                        "--share": percent(day.focused, day.planned) / 100,
                        "--row": index,
                      } as CSSProperties
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles["times"]}>{hours(review.planned)}</td>
              <td className={styles["times"]}>{hours(review.focused)}</td>
              <td>
                {review.done}
                <span className={styles["quiet"]}> of {review.tasks}</span>
              </td>
              <td className={styles["quiet"]}>
                {percent(review.focused, review.planned)}% of the plan
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={styles["columnHead"]}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles["where"]}>
          {review.categories.map((category) => (
            <li key={category.id}>
              <span>
                <Square category={category.id} /> {category.name}
              </span>
              <span className={styles["times"]}>{hours(category.focused)}</span>
              <span className={styles["quiet"]}>{percent(category.focused, review.focused)}%</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
