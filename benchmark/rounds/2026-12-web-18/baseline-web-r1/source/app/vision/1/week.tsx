import type { CSSProperties, ReactNode } from "react"

import type { CategoryId } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { compact, length, percent } from "../../tide/time"

import c from "./vision.module.css"

/** The week as a plain table with a bar in each row, and where the focus went. */
export function Week({
  tide,
  mark,
}: {
  readonly tide: Tide
  readonly mark: (category: CategoryId) => ReactNode
}) {
  const { week } = tide
  const widest = Math.max(...week.days.map((day) => Math.max(day.planned, day.focused)))
  const past = week.days.filter((day) => !day.today)
  const average = past.reduce((sum, day) => sum + day.focused, 0) / past.length
  const at = (minutes: number) => `${(minutes / widest) * 100}%`
  return (
    // Focusable, so the arrow keys can scroll it where it does not fit the screen.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={c["week"]} aria-label="Weekly review" tabIndex={0}>
      <section className={c["weekDays"]} aria-labelledby="days-title">
        <header className={c["columnHead"]}>
          <h3 id="days-title">Past seven days</h3>
          <p>Hours and minutes</p>
        </header>
        <table className={c["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th
                scope="col"
                className={c["barHead"]}
                aria-label={`Focused of planned, Average ${compact(average)}`}
              >
                <div className={c["track"]}>
                  <span className={c["barKey"]}>Focused of planned</span>
                  <span className={c["average"]} style={{ insetInlineStart: at(average) }}>
                    Average {compact(average)}
                  </span>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((day, index) => (
              <tr key={day.day} data-today={day.today ? "" : undefined}>
                <th scope="row">
                  <span className={c["wide"]}>{day.today ? "Today" : day.weekday}</span>
                  <span className={c["narrow"]}>{day.today ? "Today" : day.short}</span>{" "}
                  <span className={c["dayNumber"]}>{day.day}</span>
                </th>
                <td>{compact(day.planned)}</td>
                <td>{compact(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td className={c["barCell"]}>
                  <span className={c["hidden"]}>
                    {percent(day.focused, day.planned)}% of the plan
                  </span>
                  <div className={c["track"]} aria-hidden="true">
                    <span className={c["barPlan"]} style={{ width: at(day.planned) }} />
                    <span
                      className={c["bar"]}
                      data-live={day.today && tide.running ? "" : undefined}
                      style={{ width: at(day.focused), "--row": index } as CSSProperties}
                    />
                    <span className={c["averageLine"]} style={{ insetInlineStart: at(average) }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{compact(week.planned)}</td>
              <td>{compact(week.focused)}</td>
              <td>
                {week.done}/{week.tasks}
              </td>
              <td className={c["footNote"]}>
                {percent(week.focused, week.planned)}% of the plan. Most on {week.best.weekday},{" "}
                {length(week.best.focused)}.
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={c["weekWhere"]} aria-labelledby="where-title">
        <header className={c["columnHead"]}>
          <h3 id="where-title">Where the focus went</h3>
        </header>
        <ul className={c["where"]}>
          {week.byCategory.map((category) => (
            <li key={category.id}>
              {mark(category.id)}
              <span>{category.name}</span>
              <span className={c["figure"]}>{length(category.focused)}</span>
              <span className={c["figure"]}>{percent(category.focused, week.focused)}%</span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}
