"use client"

import type { CSSProperties } from "react"

import type { Review } from "../../lib/calendar"
import { CATEGORY_IDS, CATEGORY_NAMES } from "../../lib/data"
import { length } from "../../lib/format"
import { CATEGORY_ICONS } from "../../ui/categories"

import styles from "./pebbles.module.css"

/** The past week as a stack of pebbles for each day, with the days' figures under it. */
export function Week({ review }: { readonly review: Review }) {
  return (
    <>
      <h2 id="week-title">The past week</h2>
      <p className={styles["weekLine"]}>
        {review.done} pebbles finished of {review.total}, and {length(review.focused)} of focus.
        {review.best === undefined ? "" : ` ${review.best.weekday} went furthest.`}
      </p>
      <ol className={styles["stacks"]} aria-hidden="true">
        {review.days.map((day) => (
          <li key={day.key}>
            {day.tasks.map((task, index) => {
              const size = Math.min(37, Math.round(3.5 * Math.sqrt(task.duration)))
              const Icon = CATEGORY_ICONS[task.category]
              return (
                <i
                  key={task.title}
                  data-category={task.category}
                  data-open={!task.done || undefined}
                  style={{ "--size": `${size}px`, "--i": index } as CSSProperties}
                >
                  {task.done && size >= 20 && <Icon size={Math.round(size * 0.52)} stroke={2.2} />}
                </i>
              )
            })}
            <span>{day.isToday ? "Today" : day.short}</span>
          </li>
        ))}
      </ol>
      <p className={styles["weekKey"]}>
        <span>
          <i /> finished
        </span>
        <span>
          <i data-open="" /> planned, not finished
        </span>
      </p>
      <table className={styles["figures"]}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {review.days.map((day) => (
            <tr key={day.key}>
              <th scope="row">{day.isToday ? "Today" : day.weekday}</th>
              <td>{length(day.focused)}</td>
              <td>{length(day.planned)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className={styles["kinds"]} aria-label="Kinds of pebble">
        {CATEGORY_IDS.map((id) => {
          const Icon = CATEGORY_ICONS[id]
          return (
            <li key={id} data-category={id}>
              <i>
                <Icon size={13} stroke={2.2} aria-hidden="true" />
              </i>
              {CATEGORY_NAMES[id]}
            </li>
          )
        })}
      </ul>
    </>
  )
}
