import type { CSSProperties } from "react"

import { CATEGORIES, CATEGORY_NAMES, type Task } from "../../tide/data"
import { duration } from "../../tide/format"
import { totalsOf, weekOf } from "../../tide/planner"
import { Mark, shapeOf } from "./pebble"

import base from "../../tide/base.module.css"
import styles from "./pebbles.module.css"

/** The past seven days: a pebble for each task finished, a dashed outline for each one planned. */
export const Week = ({ tasks }: { readonly tasks: ReadonlyArray<Task> }) => {
  const days = weekOf(tasks)
  const total = totalsOf(days)
  return (
    <>
      <p className={styles.weekSum}>
        <strong>{duration(total.focused)}</strong>
        focused of {duration(total.planned)}, and {total.done} of {total.count} tasks done
      </p>
      <ol className={styles.stacks} aria-hidden="true">
        {days.map((day, order) => (
          <li key={day.date}>
            {day.entries
              .toSorted((a, b) => Number(b.done) - Number(a.done))
              .map((entry, index) => (
                <span
                  key={`${entry.title}-${entry.done}`}
                  data-kind={entry.category}
                  data-done={entry.done ? "" : undefined}
                  style={
                    {
                      "--size": Math.min(1, Math.sqrt(entry.planned / 150)),
                      "--wait": `${order * 50 + index * 70}ms`,
                      borderRadius: shapeOf(entry.title),
                    } as CSSProperties
                  }
                />
              ))}
            <b>{day.weekday.slice(0, 3)}</b>
          </li>
        ))}
      </ol>
      <p className={styles.legend}>
        <span data-done="">Done</span>
        <span>Planned</span>
      </p>
      <table className={styles.table}>
        <caption className={base.hidden}>Each day of the week</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused of planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => {
            const sum = totalsOf([day])
            return (
              <tr key={day.date}>
                <th scope="row">{day.today ? "Today" : day.weekday.slice(0, 3)}</th>
                <td>
                  {duration(sum.focused)} <span>of {duration(sum.planned)}</span>
                </td>
                <td>
                  {sum.done} of {sum.count}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <ul className={styles.kinds} aria-label="Where the focus went">
        {CATEGORIES.map((category) => (
          <li key={category}>
            <Mark category={category} />
            <span>{CATEGORY_NAMES[category]}</span>
            <span>
              {duration(
                days
                  .flatMap((day) => day.entries)
                  .filter((entry) => entry.category === category)
                  .reduce((sum, entry) => sum + entry.focused, 0),
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
