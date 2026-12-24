"use client"

import { type CSSProperties } from "react"

import { BEST_DAY, type PastDay, share, WEEK, WEEK_CATEGORIES } from "../../tide/example"
import { CATEGORY_NAMES, DAY_START, HOURS, STEP } from "../../tide/model"
import { Shape } from "./punch"
import { slotsIn } from "./slots"

import styles from "./week.module.css"

const holesOf = (day: PastDay) =>
  day.tasks.reduce((sum, task) => sum + Math.floor(task.focused / STEP), 0)

/** A length of time as the narrow table prints it, such as 5h15. */
const short = (minutes: number) =>
  `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`

const CELL = { width: 24, height: 12 }

/** One day of last week as a small card: yellow where it was planned, punched where it was focused. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const slots = day.tasks.flatMap((task) =>
    Array.from({ length: slotsIn(task.planned) }, (_, index) => ({
      slot: slotsIn(task.start - DAY_START) + index,
      out: index < Math.floor(task.focused / STEP),
    })),
  )
  return (
    <svg
      viewBox={`-1 -1 ${CELL.width * 4 + 2} ${CELL.height * HOURS.length + 2}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {HOURS.flatMap((hour, row) =>
        [0, 1, 2, 3].map((column) => (
          <rect
            key={`${hour}-${column}`}
            className={styles.empty}
            x={column * CELL.width + 8}
            y={row * CELL.height + 5}
            width={8}
            height={2}
          />
        )),
      )}
      {slots.map(({ slot, out }) => {
        const x = (slot % 4) * CELL.width
        const y = Math.floor(slot / 4) * CELL.height
        return (
          <g key={slot}>
            <rect className={styles.planned} x={x} y={y} width={CELL.width} height={CELL.height} />
            {out && <rect className={styles.out} x={x + 5} y={y + 3} width={14} height={6} />}
          </g>
        )
      })}
    </svg>
  )
}

/** Last week as a pile of cards, with the figures in a table beside it. */
export function Week() {
  return (
    <>
      <section className={styles.pile} aria-label="Cards of last week">
        <ol>
          {WEEK.map((day, index) => (
            <li
              key={day.name}
              data-best={day === BEST_DAY || undefined}
              style={{ "--index": index } as CSSProperties}
            >
              <h2>{day.short}</h2>
              <SmallCard day={day} />
              <p>{holesOf(day)} holes</p>
            </li>
          ))}
          <li className={styles.key}>
            <p>
              <span data-kind="planned" /> Planned
            </p>
            <p>
              <span data-kind="out" /> Focused
            </p>
            <strong>{BEST_DAY.name} has the most holes</strong>
          </li>
        </ol>
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">%</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day) => (
              <tr key={day.name}>
                <th scope="row">{day.short}</th>
                <td>{short(day.planned)}</td>
                <td>{short(day.focused)}</td>
                <td>{share(day.focused, day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>By kind</h2>
        <table>
          <thead className={styles.hidden}>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Focused</th>
            </tr>
          </thead>
          <tbody>
            {WEEK_CATEGORIES.map(({ category, focused }) => (
              <tr key={category}>
                <th scope="row">
                  <Shape category={category} /> {CATEGORY_NAMES[category]}
                </th>
                <td>{short(focused)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  )
}
