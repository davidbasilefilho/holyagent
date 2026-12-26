"use client"

import { type CSSProperties, useState } from "react"

import { BEST_DAY, WEEK, WEEK_CATEGORIES, WEEK_TOTAL } from "../../tide/example"
import { CATEGORY_NAMES, duration } from "../../tide/model"
import { lastWeekRange, useToday } from "../../tide/time"
import { outlineOf } from "./shapes"

import styles from "./week.module.css"

/** How much of its stack a pebble takes. The day with the most in it fills the whole stack. */
const sizeOf = (minutes: number) => minutes ** 0.4
const TALLEST = Math.max(
  ...WEEK.map((day) => day.tasks.reduce((total, task) => total + sizeOf(task.planned), 0)),
)

/** Last week as a stack of pebbles for each day, one for each finished task. */
export function Week() {
  const today = useToday()
  const [chosen, setChosen] = useState(() => WEEK.indexOf(BEST_DAY))
  const day = WEEK[chosen] ?? BEST_DAY
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <h2 id="week-title">
        Last week <span>{lastWeekRange(today)}</span>
      </h2>
      <ul className={styles.stacks}>
        {WEEK.map((each, index) => (
          <li key={each.name}>
            <button type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}>
              <span className={styles.stack} aria-hidden="true">
                {each.tasks
                  .toSorted((a, b) => Number(b.done) - Number(a.done))
                  .map((task, place) => (
                    <span
                      key={task.start}
                      data-category={task.category}
                      data-done={task.done || undefined}
                      style={
                        {
                          "--index": place + index,
                          height: `${(92 * sizeOf(task.planned)) / TALLEST}%`,
                          borderRadius: outlineOf(task.title),
                        } as CSSProperties
                      }
                    />
                  ))}
              </span>
              {each.short}
              <span className={styles.hidden}>
                : {each.done} of {each.tasks.length} tasks done
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.legend}>
        <span data-kind="done">Finished</span>
        <span data-kind="planned">Only planned</span>
      </p>
      <div className={styles.day} aria-live="polite">
        <h3>{day.name}</h3>
        <p>
          <b>{duration(day.focused)}</b> focused of {duration(day.planned)}, {day.done} of{" "}
          {day.tasks.length} done
        </p>
      </div>
      <table>
        <caption>Focused and planned time</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
          </tr>
        </thead>
        <tbody>
          {WEEK.map((each, index) => (
            <tr key={each.name} data-chosen={index === chosen || undefined}>
              <th scope="row">{each.name}</th>
              <td>{duration(each.focused)}</td>
              <td>{duration(each.planned)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All week</th>
            <td>{duration(WEEK_TOTAL.focused)}</td>
            <td>{duration(WEEK_TOTAL.planned)}</td>
          </tr>
        </tfoot>
      </table>
      <h3>Where the focus went</h3>
      <ul className={styles.kinds}>
        {WEEK_CATEGORIES.map(({ category, focused }) => (
          <li key={category} data-category={category}>
            {CATEGORY_NAMES[category]}
            <b>{duration(focused)}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}
