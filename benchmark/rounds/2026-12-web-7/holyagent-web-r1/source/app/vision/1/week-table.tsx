import { CATEGORY_NAMES, TODAY } from "../../tide/data"
import type { Week } from "../../tide/plan"
import { duration, figure } from "../../tide/time"

import css from "./grid.module.css"

/** The week as a plain table: a row for each day, with a bar for what was focused of the plan. */
export function WeekTable({ week, running }: { readonly week: Week; readonly running: boolean }) {
  const { days, totals, categories, best } = week
  const longest = Math.max(...days.map((day) => day.planned))
  const most = Math.max(1, ...categories.map(({ focused }) => focused))
  return (
    <div className={css.week}>
      <section aria-labelledby="week" className={css.weekDays}>
        <div className={css.head}>
          <h2 id="week">
            Past seven days{" "}
            <span>
              {days[0]?.date}–{TODAY.date} {TODAY.month}
            </span>
          </h2>
        </div>
        <table className={css.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col">Focused of planned</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.id} data-today={day.today || undefined}>
                <th scope="row">
                  <span className={css.long}>{day.weekday}</span>
                  <span className={css.short}>{day.weekday.slice(0, 3)}</span> {day.date}
                  {day.today && <span className={css.soFar}>so far</span>}
                </th>
                <td>{figure(day.planned)}</td>
                <td>{figure(day.focused)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
                <td>
                  {Math.round(day.share * 100)}%
                  <span className={css.weekBar} style={{ "--row": index }}>
                    <span style={{ width: `${(day.planned / longest) * 100}%` }} />
                    <span
                      data-live={(day.today && running) || undefined}
                      style={{ width: `${(day.focused / longest) * 100}%` }}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{figure(totals.planned)}</td>
              <td>{figure(totals.focused)}</td>
              <td>
                {totals.done}/{totals.count}
              </td>
              <td>{Math.round((totals.focused / totals.planned) * 100)}% of the plan</td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="categories" className={css.weekCategories}>
        <div className={css.head}>
          <h2 id="categories">Where the focus went</h2>
        </div>
        <ul>
          {categories.map(({ category, focused }, index) => (
            <li key={category}>
              <span className={css.mark} data-category={category} aria-hidden="true" />
              <span className={css.name}>{CATEGORY_NAMES[category]}</span>
              <span className={css.time}>{figure(focused)}</span>
              <span className={css.weekBar} style={{ "--row": index }} aria-hidden="true">
                <span data-category={category} style={{ width: `${(focused / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
        <p className={css.best}>
          {best.weekday} was the longest day of focus: {duration(best.focused)} of{" "}
          {duration(best.planned)} planned.
        </p>
      </section>
    </div>
  )
}
