import {
  type PastDay,
  WEEK_CATEGORIES,
  WEEK_RANGE,
  WEEK_SUM,
  WEEK_TOTALS,
} from "@/lib/tide/example"
import { Hidden } from "@/lib/tide/parts"
import { DAY_START, length, percent, QUARTER, share } from "@/lib/tide/plan"

import { Shape } from "./punch"
import { COLUMNS, punched, ROWS } from "./slots"

import styles from "./week-cards.module.css"

/** What each slot of a past day holds: nothing, a planned slot or a punched one. */
const slotsOf = (day: PastDay) => {
  const slots = Array.from({ length: ROWS * COLUMNS }, (_, place) => ({ place, state: "blank" }))
  for (const task of day.tasks) {
    const count = task.planned / QUARTER
    const first = (task.start - DAY_START) / QUARTER
    const holes = punched({ slots: count, focused: task.focused, done: task.done })
    for (let index = 0; index < count; index += 1) {
      const slot = slots[first + index]
      if (slot !== undefined) slot.state = index < holes ? "punched" : "planned"
    }
  }
  return slots
}

const CARDS = WEEK_TOTALS.map((day) => {
  const slots = slotsOf(day)
  return { ...day, slots, holes: slots.filter(({ state }) => state === "punched").length }
})
const HOLES = CARDS.reduce((sum, card) => sum + card.holes, 0)

/** The week as a pile of cards, one for each day, with the figures in a plain table beside it. */
export function WeekCards() {
  return (
    <>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h1 id="pile-title">
          {WEEK_RANGE.first}–{WEEK_RANGE.last} Dec
        </h1>
        <ol className={styles.cards}>
          {CARDS.map((card) => (
            <li key={card.day}>
              <div className={styles.cardhead}>
                <h2>
                  {card.short} {card.day}
                </h2>
                <span>{card.holes} holes</span>
              </div>
              <div aria-hidden="true" className={styles.slots}>
                {card.slots.map(({ place, state }) => (
                  <span key={place} data-state={state} />
                ))}
              </div>
            </li>
          ))}
          <li className={styles.key}>
            <strong>{HOLES}</strong>
            <span>holes punched, one for each quarter of an hour</span>
            <p>
              <i data-state="punched" /> Punched
            </p>
            <p>
              <i data-state="planned" /> Planned, not punched
            </p>
          </li>
        </ol>
      </section>

      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table aria-labelledby="figures-title">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {CARDS.map((card) => (
              <tr key={card.day}>
                <th scope="row">
                  {card.short}
                  <Hidden> {card.day}</Hidden>
                </th>
                <td>{length(card.planned)}</td>
                <td>{length(card.focused)}</td>
                <td>{percent(share(card))}</td>
                <td>
                  {card.done}/{card.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{length(WEEK_SUM.planned)}</td>
              <td>{length(WEEK_SUM.focused)}</td>
              <td>{percent(share(WEEK_SUM))}</td>
              <td>
                {WEEK_SUM.done}/{WEEK_SUM.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2 id="by-title">By category</h2>
        <ul aria-labelledby="by-title">
          {WEEK_CATEGORIES.map((entry) => (
            <li key={entry.id}>
              <Shape category={entry.id} />
              <span>{entry.name}</span>
              <span>{length(entry.focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
