"use client"

import type { CSSProperties } from "react"

import { type Review } from "../../lib/calendar"
import { CATEGORY_NAMES } from "../../lib/data"
import { length, percent } from "../../lib/format"

import styles from "./grid.module.css"

/** The week as a table, a row for each day, and where the focus went. */
export function Week({ review }: { readonly review: Review }) {
  const longest = Math.max(...review.days.map((day) => Math.max(day.planned, day.focused)), 1)
  const { best } = review
  return (
    // On a low screen the week scrolls, so the keyboard needs a stop on it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles["week"]} aria-labelledby="week-title" tabIndex={0}>
      <div className={styles["head"]}>
        <h2 id="week-title">Last seven days</h2>
        <p className={styles["key"]}>
          <span>
            <i className={styles["keyFocused"]} aria-hidden="true" /> Focused
          </span>
          <span>
            <i className={styles["keyPlanned"]} aria-hidden="true" /> Planned
          </span>
        </p>
      </div>
      <table className={styles["table"]}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col" className={styles["wide"]}>
              Date
            </th>
            <th scope="col" className={styles["barCell"]}>
              Planned against focused
            </th>
            <th scope="col">Planned</th>
            <th scope="col">Focused</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {review.days.map((day, index) => (
            <tr key={day.key} aria-current={day.isToday ? "date" : undefined}>
              <th scope="row">
                <span className={styles["wide"]}>{day.weekday}</span>
                <span className={styles["narrow"]}>{day.short}</span>
                {day.isToday && <small>today</small>}
              </th>
              <td className={styles["wide"]}>
                {day.day} {day.month}
              </td>
              <td className={styles["barCell"]}>
                <span className={styles["hidden"]}>
                  {percent(day.focused, day.planned)}% of the plan focused
                </span>
                <div className={styles["bar"]} style={{ "--i": index } as CSSProperties}>
                  <i style={{ width: `${(day.planned / longest) * 100}%` }} />
                  <b style={{ width: `${(day.focused / longest) * 100}%` }} />
                </div>
              </td>
              <td>{length(day.planned)}</td>
              <td>
                <strong>{length(day.focused)}</strong>
              </td>
              <td>
                {day.done} of {day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Week</th>
            <td className={styles["wide"]}>Seven days</td>
            <td className={styles["barCell"]}>
              {percent(review.focused, review.planned)}% of the plan focused
            </td>
            <td>{length(review.planned)}</td>
            <td>
              <strong>{length(review.focused)}</strong>
            </td>
            <td>
              {review.done} of {review.total}
            </td>
          </tr>
        </tfoot>
      </table>
      <div className={styles["where"]}>
        <div className={styles["head"]}>
          <h2>Where the focus went</h2>
        </div>
        <ol>
          {review.categories.map(({ id, focused }) => (
            <li key={id}>
              <i className={styles["square"]} data-category={id} aria-hidden="true" />
              <span>{CATEGORY_NAMES[id]}</span>
              <span>{length(focused)}</span>
              <span>{percent(focused, review.focused)}%</span>
            </li>
          ))}
        </ol>
      </div>
      {best !== undefined && (
        <div className={styles["bestDay"]}>
          <div className={styles["head"]}>
            <h2>Longest focus</h2>
          </div>
          <p>
            <strong>{best.weekday}</strong> {length(best.focused)} on {best.tasks.length} tasks,{" "}
            {best.done} of them done.
          </p>
        </div>
      )}
    </section>
  )
}
