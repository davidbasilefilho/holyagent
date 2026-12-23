import { WEEK, WEEK_BY_CATEGORY, WEEK_TOTALS, totalsOf } from "../../tide/data"
import { type DateParts, hours, length } from "../../tide/time"
import { Square } from "./grid"

import css from "./grid.module.css"

const LONGEST = Math.max(...WEEK.map((day) => totalsOf(day.tasks).planned))

/** Last week as a table: a row and a bar for each day, and where the focus went. */
export function Week({ days }: { readonly days: ReadonlyArray<DateParts> }) {
  return (
    <>
      <section className={css["weekTable"]} aria-labelledby="grid-week-days">
        <div className={css["columnHead"]}>
          <h2 id="grid-week-days">Days</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col" className={css["barHead"]}>
                Focused of planned
              </th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day) => {
              const totals = totalsOf(day.tasks)
              return (
                <tr key={day.name}>
                  <th scope="row">
                    {day.name} <span>{days[day.index]?.day}</span>
                  </th>
                  <td>{hours(totals.planned)}</td>
                  <td>{hours(totals.focused)}</td>
                  <td>
                    {totals.done}/{totals.count}
                  </td>
                  <td className={css["barCell"]}>
                    <span
                      className={css["plan"]}
                      style={{ width: `${(totals.planned / LONGEST) * 100}%` }}
                    >
                      <span
                        style={{
                          width: `${Math.min(1, totals.focused / totals.planned) * 100}%`,
                          animationDelay: `${day.index * 25}ms`,
                        }}
                      />
                    </span>
                    <span className={css["percent"]}>
                      {Math.round((totals.focused / totals.planned) * 100)}%
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hours(WEEK_TOTALS.planned)}</td>
              <td>{hours(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.count}
              </td>
              <td className={css["barCell"]}>
                {Math.round((WEEK_TOTALS.focused / WEEK_TOTALS.planned) * 100)}% of the plan
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="grid-week-where">
        <div className={css["columnHead"]}>
          <h2 id="grid-week-where">Where the focus went</h2>
        </div>
        <ol className={css["where"]}>
          {WEEK_BY_CATEGORY.map((category) => (
            <li key={category.id}>
              <span>
                <Square category={category.id} /> {category.name}
              </span>
              <span className={css["mono"]}>
                {Math.round((category.focused / WEEK_TOTALS.focused) * 100)}%
              </span>
              <span>{length(category.focused)}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
