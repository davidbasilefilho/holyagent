"use client"

import type { CSSProperties } from "react"

import { BEST_DAY, WEEK, WEEK_CATEGORIES, WEEK_TOTALS, type WeekDay } from "../../../tide/data"
import { DAY_START, duration, HOURS, percent, SLOT } from "../../../tide/time"
import { punchedOf, slotsOf } from "./card"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const CELL = 10

/** The slots of a past day: planned ones are cut out, and focused ones are punched. */
const slotsOfDay = (day: WeekDay) =>
  day.tasks.flatMap((task) =>
    Array.from({ length: slotsOf(task.minutes) }, (_, index) => ({
      slot: slotsOf(task.start - DAY_START) + index,
      punched: index < punchedOf(task.focused),
    })),
  )

const punchedIn = (day: WeekDay) =>
  day.tasks.reduce((total, { focused }) => total + punchedOf(focused), 0)

/** All the slots punched in the week. */
export const WEEK_PUNCHED = WEEK.reduce((total, day) => total + punchedIn(day), 0)

/** The weekly review: a pile of seven small cards, with their figures in a table beside it. */
export function WeekPile() {
  return (
    <main className={styles.week}>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h2 id="pile-title" className={styles.pileTitle}>
          <span>{punchedIn(BEST_DAY)}</span> slots on {BEST_DAY.name}
          <small>The card with the most holes.</small>
        </h2>
        {WEEK.map((day, index) => (
          <figure
            key={day.id}
            className={styles.smallCard}
            style={{ "--index": index } as CSSProperties}
          >
            <figcaption>
              <strong>{day.short}</strong> {day.day}
              <span>
                {punchedIn(day)}
                <span className="unseen"> slots punched</span>
              </span>
            </figcaption>
            <svg
              viewBox={`0 0 ${4 * CELL * 2} ${HOURS.length * CELL}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {HOURS.map((hour, row) => (
                <line key={hour} x2={4 * CELL * 2} y1={row * CELL} y2={row * CELL} />
              ))}
              {slotsOfDay(day).map(({ slot, punched }) => (
                <g
                  key={slot}
                  transform={`translate(${(slot % 4) * CELL * 2} ${Math.floor(slot / 4) * CELL})`}
                  data-punched={punched ? "" : undefined}
                >
                  <rect width={CELL * 2} height={CELL} />
                  <rect x="4" y="3" width={CELL * 2 - 8} height={CELL - 6} />
                </g>
              ))}
            </svg>
          </figure>
        ))}
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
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
            {WEEK.map((day) => (
              <tr key={day.id}>
                <th scope="row">{day.short}</th>
                <td>{duration(day.planned)}</td>
                <td>{duration(day.focused)}</td>
                <td>{percent(day.focused, day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{duration(WEEK_TOTALS.planned)}</td>
              <td>{duration(WEEK_TOTALS.focused)}</td>
              <td>{percent(WEEK_TOTALS.focused, WEEK_TOTALS.planned)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>Focus by kind</h3>
        <ul className={styles.kinds}>
          {WEEK_CATEGORIES.map((category) => (
            <li key={category.id}>
              <Shape category={category.id} />
              <span>{category.name}</span>
              <span>{duration(category.focused)}</span>
            </li>
          ))}
        </ul>
        <p className={styles.key}>
          <span>
            <i data-punched="" /> {SLOT} min focused
          </span>
          <span>
            <i /> planned, not focused
          </span>
        </p>
      </section>
    </main>
  )
}
