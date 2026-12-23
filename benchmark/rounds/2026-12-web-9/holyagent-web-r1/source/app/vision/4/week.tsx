import type { CSSProperties } from "react"

import {
  CATEGORY_NAMES,
  DAY_START,
  LAST_WEEK,
  type PastDay,
  SLOT,
  WEEK_CATEGORIES,
  WEEK_TOTALS,
} from "../../tide/data"
import { duration, lastWeekDates } from "../../tide/time"
import { counter, Shape } from "./punch"

import styles from "./punch.module.css"

const CELL = { width: 24, height: 9 } as const

/** The slots of a past day: where each lies on its card and whether focus punched it out. */
const slotsOf = (day: PastDay) =>
  day.tasks.flatMap((task) =>
    Array.from({ length: task.minutes / SLOT }, (_, index) => {
      const slot = (task.start - DAY_START) / SLOT + index
      return {
        slot,
        x: (slot % 4) * CELL.width,
        y: Math.floor(slot / 4) * CELL.height,
        punched: index < Math.round(task.focused / SLOT),
      }
    }),
  )

const WEEK = LAST_WEEK.map((day) => {
  const slots = slotsOf(day)
  return { day, slots, holes: slots.filter((slot) => slot.punched).length }
})

const MOST = Math.max(...WEEK.map(({ holes }) => holes))
const HOLES = WEEK.reduce((sum, { holes }) => sum + holes, 0)

/** Last week as a pile of cards, one for each day, beside its figures in a plain table. */
export function Week({ today }: { readonly today: number }) {
  const dates = lastWeekDates(today)
  return (
    <>
      <section className={styles.pile} aria-labelledby="punch-pile">
        <h2 id="punch-pile" className={styles.srOnly}>
          Cards of last week
        </h2>
        {WEEK.map(({ day, slots, holes }, index) => (
          <figure key={day.name} data-most={holes === MOST ? "" : undefined}>
            <figcaption>
              <b>
                {day.short} {dates[index]?.day}
              </b>
              <span>{holes} holes</span>
            </figcaption>
            <svg viewBox="-1 -1 98 164" aria-hidden="true">
              <path
                className={styles.rules}
                d={`${Array.from({ length: 19 }, (_, row) => `M0 ${row * CELL.height}H96`).join("")}${Array.from({ length: 5 }, (_, column) => `M${column * CELL.width} 0V162`).join("")}`}
              />
              {slots.map(({ slot, x, y, punched }, order) => (
                <g key={slot} style={{ "--order": order } as CSSProperties}>
                  <rect
                    className={styles.sheet}
                    x={x}
                    y={y}
                    width={CELL.width}
                    height={CELL.height}
                  />
                  {punched && (
                    <rect className={styles.hole} x={x + 4} y={y + 2.5} width="16" height="4" />
                  )}
                </g>
              ))}
            </svg>
          </figure>
        ))}
      </section>

      <section className={styles.figures} aria-labelledby="punch-figures">
        <h2 id="punch-figures">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
              <th scope="col">Holes</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map(({ day, holes }) => (
              <tr key={day.name} data-most={holes === MOST ? "" : undefined}>
                <th scope="row">{day.name}</th>
                <td>{counter(day.planned)}</td>
                <td>{counter(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td>{holes}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{counter(WEEK_TOTALS.planned)}</td>
              <td>{counter(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
              </td>
              <td>{HOLES}</td>
            </tr>
          </tfoot>
        </table>
        <h2>By kind</h2>
        <ul>
          {WEEK_CATEGORIES.map((category) => (
            <li key={category.id}>
              <Shape category={category.id} />
              <span>{CATEGORY_NAMES[category.id]}</span>
              <span>{duration(category.focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
