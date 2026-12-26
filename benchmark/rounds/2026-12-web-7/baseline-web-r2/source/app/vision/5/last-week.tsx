import type { CSSProperties } from "react"

import { duration } from "../../tide/time"
import { reviewOf } from "../../tide/week"
import { Stone } from "./stone"

import styles from "./pebbles.module.css"

const smallSize = (minutes: number) => Math.round(11 + 1.9 * Math.sqrt(minutes))

/** Last week: a stack for each day, a pebble for each task done and an outline for each not done. */
export function LastWeek({ today }: { readonly today: string }) {
  const review = reviewOf(today)
  return (
    <>
      <div className={styles["panelHead"]}>
        <h2 id="week-title">Last week</h2>
      </div>
      <div className={styles["weekBody"]}>
        <p className={styles["weekLead"]}>
          {review.done} of {review.tasks} pebbles stacked, {duration(review.focused)} of focus
        </p>
        <div className={styles["stacks"]} aria-hidden="true">
          {review.days.map((day, column) => (
            <div key={day.date.weekday} className={styles["stack"]}>
              {day.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.planned - a.planned)
                .map((task, index) => (
                  <span
                    key={task.title}
                    className={styles["stacked"]}
                    style={{ "--order": index + column } as CSSProperties}
                  >
                    {task.done ? (
                      <Stone
                        category={task.category}
                        size={smallSize(task.planned)}
                        name={task.title}
                      />
                    ) : (
                      <span
                        className={styles["missing"]}
                        style={{ "--size": `${smallSize(task.planned)}px` } as CSSProperties}
                      />
                    )}
                  </span>
                ))}
            </div>
          ))}
        </div>
        <table className={styles["weekTable"]}>
          <caption className="visually-hidden">
            Tasks done, time focused and time planned on each day of last week
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Day</span>
              </th>
              <th scope="col">Focus</th>
              <th scope="col">Plan</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day) => (
              <tr key={day.date.weekday} data-best={day === review.best || undefined}>
                <th scope="row">
                  {day.date.weekday.slice(0, 3)}
                  <span className="visually-hidden">{day.date.weekday.slice(3)}</span>
                </th>
                <td>{hours(day.focused)}</td>
                <td>{hours(day.planned)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles["weekKey"]}>
          <span className={styles["missing"]} aria-hidden="true" /> planned but not done
        </p>
      </div>
    </>
  )
}

/** `345` as `5¾ h`: a past day is told to the quarter hour. */
const hours = (minutes: number) => {
  const whole = Math.floor(minutes / 60)
  return `${whole}${["", "¼", "½", "¾"][Math.round((minutes % 60) / 15)] ?? ""} h`
}
