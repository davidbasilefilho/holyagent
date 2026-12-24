import { categoryName, DAY_END, DAY_START, type PastTask, STEP } from "../../tide/data"
import { type Day, focusByCategory, weekTotals } from "../../tide/state"
import { hours, weekdayShort } from "../../tide/time"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const SLOTS = (DAY_END - DAY_START) / STEP

const slotsOf = (minutes: number) => Math.round(minutes / STEP)

/** What each slot of a day's card holds: nothing, a plan, or a hole the focus punched. */
const cardOf = (items: ReadonlyArray<PastTask>) => {
  const slots = Array.from({ length: SLOTS }, () => "blank")
  for (const item of items) {
    const first = (item.start - DAY_START) / STEP
    for (let slot = 0; slot < item.minutes / STEP; slot += 1)
      slots[first + slot] = slot < slotsOf(item.focused) ? "punched" : "planned"
  }
  return slots
}

/** The week as a pile of cards, with the figures in a plain table beside it. */
export function WeekPile({ days }: { readonly days: ReadonlyArray<Day> }) {
  const totals = weekTotals(days)
  return (
    <>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h2 id="pile-title" className={styles.bar}>
          Pile
          <span>one card a day, one slot a quarter of an hour</span>
        </h2>
        <ul>
          {days.map((day, index) => (
            <li key={day.date.getTime()} style={{ "--card": index } as React.CSSProperties}>
              <h3>
                {weekdayShort(day.date)} <span>{day.date.getDate()}</span>
              </h3>
              <p>
                {slotsOf(day.focused)}/{slotsOf(day.planned)}
                <span className="sr-only"> slots punched</span>
              </p>
              <div className={styles.mini} aria-hidden="true">
                {cardOf(day.items).map((kind, slot) => (
                  <i key={DAY_START + slot * STEP} data-kind={kind} />
                ))}
              </div>
            </li>
          ))}
          <li className={styles.legend}>
            <strong>{slotsOf(totals.focused)}</strong>
            <p>slots punched, of {slotsOf(totals.planned)} planned</p>
            <p>
              <i data-kind="punched" aria-hidden="true" /> Focused
            </p>
            <p>
              <i data-kind="planned" aria-hidden="true" /> Planned, not focused
            </p>
          </li>
        </ul>
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title" className={styles.bar}>
          Figures
        </h2>
        <table>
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
                <th scope="row">
                  {weekdayShort(day.date)} {day.date.getDate()}
                  {day.today ? ", so far" : ""}
                </th>
                <td>{hours(day.focused)}</td>
                <td>{hours(day.planned)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hours(totals.focused)}</td>
              <td>{hours(totals.planned)}</td>
              <td>
                {totals.done}/{totals.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Focused</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {focusByCategory(days).map(({ category, focused }) => (
              <tr key={category}>
                <th scope="row">
                  <Shape category={category} /> {categoryName(category)}
                </th>
                <td>{hours(focused)}</td>
                <td>{Math.round((focused / Math.max(totals.focused, 1)) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  )
}
