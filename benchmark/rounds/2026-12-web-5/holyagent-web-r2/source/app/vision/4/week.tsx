"use client"

import type { Review, ReviewDay } from "../../lib/calendar"
import { CATEGORY_NAMES, DAY_START, SLOT } from "../../lib/data"
import { length, percent } from "../../lib/format"
import { HOURS } from "./card"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const CELL = 10
const ROW = 4.2

/** The slots of a day: 1 where it was planned, 2 where it was punched. */
const slotsOf = (day: ReviewDay) => {
  const slots = Array.from({ length: HOURS * 4 }, () => 0)
  for (const task of day.tasks) {
    const first = (task.start - DAY_START) / SLOT
    const punched = Math.round(task.focused / SLOT)
    for (let index = 0; index < task.duration / SLOT; index += 1)
      slots[first + index] = index < punched ? 2 : 1
  }
  return slots
}

const holesOf = (day: ReviewDay) => slotsOf(day).filter((slot) => slot === 2).length

/** The week as a pile of cards, one for each day, with the figures in a table beside it. */
export function Week({ review }: { readonly review: Review }) {
  return (
    <div className={styles["week"]}>
      <section className={styles["pile"]} aria-labelledby="pile-title">
        <h2 id="pile-title">Seven cards</h2>
        <ol>
          {review.days.map((day) => (
            <li key={day.key} data-today={day.isToday || undefined}>
              <h3>{day.isToday ? "Today" : day.short}</h3>
              <p>{holesOf(day)} holes</p>
              <svg viewBox={`-0.5 -0.5 ${CELL * 4 + 1} ${ROW * HOURS + 1}`} aria-hidden="true">
                {slotsOf(day).map((slot, index) => (
                  <rect
                    // The place of a slot on the card is what it is.
                    // oxlint-disable-next-line react/no-array-index-key
                    key={index}
                    data-slot={slot}
                    x={(index % 4) * CELL + 1}
                    y={Math.floor(index / 4) * ROW + 0.8}
                    width={CELL - 2}
                    height={ROW - 1.6}
                  />
                ))}
              </svg>
            </li>
          ))}
          <li className={styles["pileKey"]}>
            <p>
              <i data-slot="2" /> Punched
            </p>
            <p>
              <i data-slot="1" /> Planned, not punched
            </p>
          </li>
        </ol>
      </section>
      <section className={styles["figures"]} aria-labelledby="figures-title">
        <h2 id="figures-title">The figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day) => (
              <tr key={day.key}>
                <th scope="row">{day.isToday ? "Today" : day.weekday}</th>
                <td>{length(day.planned)}</td>
                <td>{length(day.focused)}</td>
                <td>{percent(day.focused, day.planned)}%</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{length(review.planned)}</td>
              <td>{length(review.focused)}</td>
              <td>{percent(review.focused, review.planned)}%</td>
              <td>
                {review.done}/{review.total}
              </td>
            </tr>
          </tfoot>
        </table>
        <ul>
          {review.categories.map(({ id, focused }) => (
            <li key={id}>
              <Shape category={id} labelled /> {CATEGORY_NAMES[id]} <b>{length(focused)}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
