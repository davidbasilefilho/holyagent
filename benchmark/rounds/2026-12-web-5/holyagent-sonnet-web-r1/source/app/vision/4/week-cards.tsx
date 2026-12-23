import { EXAMPLE_REVIEW } from "../../tide/example"
import {
  compactLength,
  DAY_LENGTH,
  DAY_START,
  percent,
  type ReviewDay,
  SLOT,
} from "../../tide/model"
import type { DateParts } from "../../tide/use-today"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const SLOTS = Array.from({ length: DAY_LENGTH / SLOT }, (_, index) => DAY_START + index * SLOT)

/** What a slot of a past day holds: nothing, a plan that was missed, or a punch. */
const stateAt = (day: ReviewDay, slot: number) => {
  const entry = day.entries.find(
    (other) => other.start <= slot && slot < other.start + other.planned,
  )
  if (entry === undefined) return undefined
  return slot - entry.start + SLOT <= entry.focused ? "punched" : "planned"
}

const punchesOf = (day: ReviewDay) =>
  SLOTS.filter((slot) => stateAt(day, slot) === "punched").length

/** Last week as a pile of cards, with the figures in a plain table beside it. */
export const WeekCards = ({
  dates,
  span,
}: {
  readonly dates: ReadonlyArray<DateParts>
  readonly span: string
}) => {
  const review = EXAMPLE_REVIEW
  return (
    <>
      <section className={styles.pile} aria-labelledby="punch-week">
        <h2 id="punch-week" className="visually-hidden">
          Cards of {span}
        </h2>
        <ol className={styles.cards}>
          {review.days.map((day, index) => (
            <li key={day.name} className={styles.miniCard}>
              <h3>
                {day.name.slice(0, 3)} {dates[index]?.day}
              </h3>
              <div className={styles.mini} aria-hidden="true">
                {SLOTS.map((slot) => (
                  <span key={slot} data-state={stateAt(day, slot)} />
                ))}
              </div>
              <p>
                <strong>{punchesOf(day)}</strong> of {day.planned / SLOT} slots
              </p>
            </li>
          ))}
          <li className={styles.weekTotal}>
            <strong>{review.days.reduce((sum, day) => sum + punchesOf(day), 0)}</strong>
            slots punched out of {review.planned / SLOT}
          </li>
        </ol>
      </section>
      <section className={styles.figures} aria-labelledby="punch-figures">
        <h2 id="punch-figures" className={styles.panelTitle}>
          Figures
        </h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Rate</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day) => (
              <tr key={day.name} data-best={day === review.best || undefined}>
                <th scope="row">{day.name.slice(0, 3)}</th>
                <td>{compactLength(day.planned)}</td>
                <td>{compactLength(day.focused)}</td>
                <td>{percent(day.share)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{compactLength(review.planned)}</td>
              <td>{compactLength(review.focused)}</td>
              <td>{percent(review.share)}</td>
              <td>
                {review.done}/{review.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2 className={styles.panelTitle}>Focus by kind</h2>
        <ul className={styles.kinds}>
          {review.categories.map((category) => (
            <li key={category.id}>
              <Shape category={category.id} size={16} />
              <span>{category.name}</span>
              <span>{compactLength(category.focused)}</span>
              <span>{percent(category.share)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
