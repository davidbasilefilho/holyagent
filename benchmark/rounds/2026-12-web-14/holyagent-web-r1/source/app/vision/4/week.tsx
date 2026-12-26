import { Hidden } from "../../tide/controls"
import { WEEK } from "../../tide/data"
import {
  bestDay,
  DAY_START,
  dayTotals,
  HOURS,
  hoursMinutes,
  type PastDay,
  percent,
  SLOT,
  weekByCategory,
  weekTotals,
} from "../../tide/model"
import { Shape } from "./shape"

import s from "./vision.module.css"

const CELL_WIDTH = 26
const CELL_HEIGHT = 10

/** The slots of a past day: which were planned, and which of those were punched. */
const slotsOf = (day: PastDay) =>
  day.tasks.flatMap((task) =>
    Array.from({ length: task.minutes / SLOT }, (_, index) => {
      const slot = (task.start - DAY_START) / SLOT + index
      return {
        slot,
        x: (slot % 4) * CELL_WIDTH,
        y: Math.floor(slot / 4) * CELL_HEIGHT,
        punched: index < Math.floor(task.focused / SLOT),
      }
    }),
  )

function DayCard({ day, most }: { readonly day: PastDay; readonly most: boolean }) {
  const slots = slotsOf(day)
  const holes = slots.filter((slot) => slot.punched).length
  return (
    <li className={s.dayCard} data-most={most ? "" : undefined}>
      <h3>
        {day.short} {day.date}
      </h3>
      <svg
        viewBox={`0 0 ${CELL_WIDTH * 4} ${CELL_HEIGHT * HOURS.length}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {HOURS.map((hour, index) => (
          <line
            key={hour}
            x1="0"
            x2={CELL_WIDTH * 4}
            y1={index * CELL_HEIGHT}
            y2={index * CELL_HEIGHT}
          />
        ))}
        {slots.map(({ slot, x, y, punched }) => (
          <g key={slot}>
            <rect className={s.miniSlot} x={x} y={y} width={CELL_WIDTH} height={CELL_HEIGHT} />
            {punched ? (
              <rect className={s.miniHole} x={x + 9} y={y + 2} width="8" height="6" />
            ) : null}
          </g>
        ))}
      </svg>
      <p>
        <strong>{holes}</strong> of {slots.length} punched
      </p>
    </li>
  )
}

/** Last week as a pile of cards, with the figures in a plain table beside them. */
export function Week() {
  const week = weekTotals(WEEK)
  const best = bestDay(WEEK)
  const categories = weekByCategory(WEEK)
  return (
    // The keyboard has to reach the week to scroll it on a small screen.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={s.week} tabIndex={0} aria-labelledby="week-title">
      <h2 id="week-title">
        <Hidden>Last week, day by day</Hidden>
      </h2>
      <ul className={s.cards}>
        {WEEK.map((day) => (
          <DayCard key={day.name} day={day} most={day.name === best.name} />
        ))}
        <li className={`${s.frame} ${s.kindsFrame}`}>
          <h3>Focused on</h3>
          <ul className={s.kinds}>
            {categories.map((category) => (
              <li key={category.id}>
                <Shape category={category.id} />
                <span>{category.name}</span>
                <span>{hoursMinutes(category.focused)}</span>
              </li>
            ))}
          </ul>
        </li>
      </ul>
      <div>
        <table className={s.table}>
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
            {WEEK.map((day) => {
              const sum = dayTotals(day)
              return (
                <tr key={day.name}>
                  <th scope="row">{day.short}</th>
                  <td>{hoursMinutes(sum.planned)}</td>
                  <td>{hoursMinutes(sum.focused)}</td>
                  <td>{percent(sum.focused, sum.planned)}%</td>
                  <td>
                    {sum.done}/{sum.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{hoursMinutes(week.planned)}</td>
              <td>{hoursMinutes(week.focused)}</td>
              <td>{percent(week.focused, week.planned)}%</td>
              <td>
                {week.done}/{week.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
