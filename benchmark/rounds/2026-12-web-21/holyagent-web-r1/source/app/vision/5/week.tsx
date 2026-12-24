import { pastWeek, type ReviewTask, weekTotals } from "../../tide/content"
import { useLiveTasks } from "../../tide/focus"
import { hidden } from "../../tide/kit"
import { duration, hoursMinutes, weekday, weekdayShort } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"
import { CategoryIcon } from "./stone"

import styles from "./pebbles.module.css"

/** How thick a finished task lies in its day's stack, before the stacks are fitted to the panel. */
const thickness = ({ minutes }: Pick<ReviewTask, "minutes">) => 12 + minutes * 0.12

const stackOf = (tasks: ReadonlyArray<ReviewTask>) =>
  tasks.reduce((sum, task) => sum + thickness(task), 0)

/** Last week: a stack of pebbles for each day inside the outline of what had been planned. */
export function Week({ tide }: { readonly tide: Tide }) {
  const days = pastWeek(tide.minute, useLiveTasks(tide.plan))
  const totals = weekTotals(days)
  const tallest = Math.max(...days.map((day) => stackOf(day.tasks)), 1)
  return (
    // The panel scrolls when the window is short, and nothing in it takes the keyboard otherwise.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} data-part="week" aria-labelledby="week" tabIndex={0}>
      <h2 id="week">Last seven days</h2>
      <p className={styles.sum}>
        <strong>{duration(totals.focused)}</strong> focused of {duration(totals.planned)} planned,{" "}
        <strong>{totals.done}</strong> of {totals.tasks} tasks done
      </p>
      <div className={styles.stacks} aria-hidden="true">
        {days.map((day) => (
          <div key={day.date.getTime()} className={styles.stack}>
            <div
              className={styles.planned}
              style={{ height: `${(stackOf(day.tasks) / tallest) * 100}%` }}
            >
              {day.tasks
                .filter((task) => task.done)
                .map((task, index) => (
                  <span
                    key={`${task.title}-${task.start}`}
                    className={styles.layer}
                    data-category={task.category}
                    style={{
                      height: `${(thickness(task) / stackOf(day.tasks)) * 100}%`,
                      "--wide": Math.min(1, 0.62 + task.minutes / 240),
                      "--order": index,
                    }}
                  />
                ))}
            </div>
            <span className={styles.dayName}>{day.isToday ? "Now" : weekdayShort(day.date)}</span>
          </div>
        ))}
      </div>
      <p className={styles.key} aria-hidden="true">
        <span className={styles.keyDone}>Finished</span>
        <span className={styles.keyPlanned}>Planned</span>
      </p>
      <table className={styles.days}>
        <caption className={hidden}>Each day, focused, planned and tasks done</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date.getTime()}>
              <th scope="row">{day.isToday ? "Today" : weekday(day.date)}</th>
              <td>{hoursMinutes(day.focused)}</td>
              <td>{hoursMinutes(day.planned)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Where the focus went</h3>
      <ul className={styles.candy}>
        {totals.categories.map(({ id, name, focused }) => (
          <li key={id} data-category={id}>
            <span className={styles.drop}>
              <CategoryIcon category={id} size={16} />
            </span>
            {name}
            <span className={styles.amount}>{duration(focused)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
