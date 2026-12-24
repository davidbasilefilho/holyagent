import { ScrollArea } from "@base-ui/react/scroll-area"

import { CATEGORIES, CATEGORY_NAMES, type Task } from "../../tide/data"
import { duration } from "../../tide/format"
import { totalsOf, weekOf } from "../../tide/planner"
import { Square } from "./square"

import base from "../../tide/base.module.css"
import styles from "./grid.module.css"

/** The past seven days as a table with a bar in each row, and where the focus went. */
export const Week = ({ tasks }: { readonly tasks: ReadonlyArray<Task> }) => {
  const days = weekOf(tasks)
  const total = totalsOf(days)
  const longest = Math.max(...days.map((day) => totalsOf([day]).planned), 1)
  const kinds = CATEGORIES.map((category) => ({
    category,
    focused: days
      .flatMap((day) => day.entries)
      .filter((entry) => entry.category === category)
      .reduce((sum, entry) => sum + entry.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused)
  const most = Math.max(...kinds.map((kind) => kind.focused), 1)

  return (
    <ScrollArea.Root className={styles.weekArea}>
      <ScrollArea.Viewport className={styles.week}>
        <section aria-labelledby="g-week">
          <div className={styles.head}>
            <h2 id="g-week">Week</h2>
            <span className={styles.key}>
              <span data-key="focused">Focused</span>
              <span data-key="planned">Planned</span>
            </span>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col" className={styles.plan}>
                  Planned
                </th>
                <th scope="col" className={styles.barCell}>
                  <span className={styles.barHead}>Focused against planned</span>
                </th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day, index) => {
                const sum = totalsOf([day])
                return (
                  <tr key={day.date}>
                    <th scope="row">
                      {day.weekday.slice(0, 3)}
                      <i className={styles.rest}>{day.weekday.slice(3)}</i>
                      <span>{day.today ? "Today so far" : day.date}</span>
                    </th>
                    <td>
                      {duration(sum.focused)}
                      <span className={styles.ofPlan}>of {duration(sum.planned)}</span>
                    </td>
                    <td className={styles.plan}>{duration(sum.planned)}</td>
                    <td className={styles.barCell}>
                      <span className={base.hidden}>
                        {Math.round((sum.focused / Math.max(sum.planned, 1)) * 100)}%
                      </span>
                      <span
                        className={styles.bar}
                        style={{ animationDelay: `${index * 30}ms` }}
                        aria-hidden="true"
                      >
                        <span style={{ width: `${(sum.planned / longest) * 100}%` }} />
                        <span style={{ width: `${(sum.focused / longest) * 100}%` }} />
                      </span>
                    </td>
                    <td>
                      {sum.done} of {sum.count}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>
                  {duration(total.focused)}
                  <span className={styles.ofPlan}>of {duration(total.planned)}</span>
                </td>
                <td className={styles.plan}>{duration(total.planned)}</td>
                <td className={styles.barCell}>
                  {Math.round((total.focused / total.planned) * 100)}%<span> of the plan</span>
                </td>
                <td>
                  {total.done} of {total.count}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
        <section aria-labelledby="g-kinds">
          <div className={styles.head}>
            <h2 id="g-kinds">Where the focus went</h2>
          </div>
          <ul className={styles.kinds}>
            {kinds.map(({ category, focused }) => (
              <li key={category}>
                <span className={styles.kind}>
                  <Square category={category} />
                  {CATEGORY_NAMES[category]}
                </span>
                <span>{duration(focused)}</span>
                <span className={styles.bar} aria-hidden="true">
                  <span style={{ width: `${(focused / most) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  )
}
