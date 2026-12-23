import { WEEK_CATEGORIES, WEEK_SUM, WEEK_TOTALS } from "@/lib/tide/example"
import { Hidden } from "@/lib/tide/parts"
import { length, percent, share } from "@/lib/tide/plan"

import styles from "./grid.module.css"

const LONGEST = Math.max(...WEEK_TOTALS.map((day) => day.planned))
const MOST = Math.max(...WEEK_CATEGORIES.map((entry) => entry.focused))

/** The past week as a table, one row for each day, and where its focus went. */
export function WeekTable() {
  return (
    // The week scrolls on its own, and holds nothing else that a keyboard could reach it by.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section tabIndex={0} aria-label="Weekly review" className={styles.week}>
      <section aria-labelledby="week-title">
        <div className={styles.head}>
          <h2 id="week-title">Week</h2>
          <span className={styles.key}>
            <span className={styles.keyfocused} aria-hidden="true" /> Focused
            <span className={styles.keyplanned} aria-hidden="true" /> Planned
          </span>
        </div>
        <table className={styles.table} aria-labelledby="week-title">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barhead}>
                Focused of planned
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col" className={styles.sharecell}>
                Share
              </th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK_TOTALS.map((day, index) => (
              <tr key={day.day}>
                <th scope="row">
                  <span className={styles.long}>{day.weekday}</span>
                  <span className={styles.brief} aria-hidden="true">
                    {day.short}
                  </span>{" "}
                  <span className={styles.muted}>{day.day}</span>
                </th>
                <td className={styles.barcell}>
                  <Hidden>{percent(share(day))} of the plan</Hidden>
                  <span
                    aria-hidden="true"
                    className={styles.weekbar}
                    style={{
                      width: `${(day.planned / LONGEST) * 100}%`,
                      animationDelay: `${index * 25}ms`,
                    }}
                  >
                    <span style={{ width: percent(share(day)) }} />
                  </span>
                </td>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td className={styles.sharecell}>{percent(share(day))}</td>
                <td>
                  {day.done} of {day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles.barcell}>
                <Hidden>The whole week</Hidden>
              </td>
              <td>{length(WEEK_SUM.focused)}</td>
              <td>{length(WEEK_SUM.planned)}</td>
              <td className={styles.sharecell}>{percent(share(WEEK_SUM))}</td>
              <td>
                {WEEK_SUM.done} of {WEEK_SUM.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section aria-labelledby="where-title">
        <div className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles.where}>
          {WEEK_CATEGORIES.map((entry) => (
            <li key={entry.id}>
              <span className={styles.mark} data-category={entry.id} aria-hidden="true" />
              <span>{entry.name}</span>
              <span className={styles.mono}>{length(entry.focused)}</span>
              <span
                aria-hidden="true"
                className={styles.wherebar}
                style={{ width: `${(entry.focused / MOST) * 100}%` }}
              />
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}
