import type { CSSProperties } from "react"

import { type ReviewDay, weekTotals } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { DAY_START, HOURS, hoursAndMinutes, shortDate, shortWeekday, SLOT } from "../../tide/time"
import { punchedSlots } from "./card"

import styles from "./vision.module.css"

const CELL = { width: 24, height: 6.5 }

/** A day's card in small: its scheduled slots in yellow, with a hole in each one focused. */
const SmallCard = ({ day }: { readonly day: ReviewDay }) => {
  const slots = day.tasks.flatMap((task) =>
    task.start === null
      ? []
      : Array.from({ length: task.minutes / SLOT }, (_, index) => ({
          slot: ((task.start ?? 0) - DAY_START) / SLOT + index,
          isPunched: index < punchedSlots(task),
        })),
  )
  const placeOf = (slot: number) => ({
    x: (slot % 4) * CELL.width,
    y: Math.floor(slot / 4) * CELL.height,
  })
  return (
    <svg
      className={styles.smallSlots}
      viewBox={`0 0 ${4 * CELL.width} ${HOURS.length * CELL.height}`}
      aria-hidden="true"
    >
      {HOURS.flatMap((hour, row) =>
        [0, 1, 2, 3].map((column) => (
          <rect
            key={`${hour}-${column}`}
            className={styles.smallEmpty}
            x={column * CELL.width + 5}
            y={row * CELL.height + 2}
            width={CELL.width - 10}
            height={CELL.height - 4}
          />
        )),
      )}
      {slots.map(({ slot, isPunched }) => {
        const { x, y } = placeOf(slot)
        return (
          <g key={slot}>
            <rect className={styles.smallPlanned} x={x} y={y} {...CELL} />
            {isPunched ? (
              <rect
                className={styles.smallHole}
                x={x + 4}
                y={y + 1.5}
                width={CELL.width - 8}
                height={CELL.height - 3}
              />
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}

/** The weekly review: a pile of small cards, one for each day, beside the figures in a table. */
export const Week = ({ tide }: { readonly tide: Tide }) => {
  const { week } = tide
  const totals = weekTotals(week)
  const name = (day: ReviewDay) => (day.isToday ? "Today" : shortWeekday(day.date))
  const holes = (day: ReviewDay) => day.tasks.reduce((sum, task) => sum + punchedSlots(task), 0)
  const most = Math.max(...week.map(holes))
  return (
    <main className={styles.week}>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h2 id="pile-title">Seven cards</h2>
        <ul>
          {week.map((day, index) => (
            <li
              key={day.key}
              className={styles.smallCard}
              data-most={holes(day) === most || undefined}
              style={{ "--delay": `${index * 60}ms` } as CSSProperties}
            >
              <p className={styles.smallHead}>
                <strong>{name(day)}</strong>
                <span>{holes(day)} holes</span>
              </p>
              <SmallCard day={day} />
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day) => (
              <tr key={day.key}>
                <th scope="row">
                  {name(day)} <span>{shortDate(day.date)}</span>
                </th>
                <td>{hoursAndMinutes(day.planned)}</td>
                <td>{hoursAndMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hoursAndMinutes(totals.planned)}</td>
              <td>{hoursAndMinutes(totals.focused)}</td>
              <td>
                {totals.done}/{totals.total}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </main>
  )
}
