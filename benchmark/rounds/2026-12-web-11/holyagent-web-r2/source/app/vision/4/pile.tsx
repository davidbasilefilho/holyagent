import {
  DAY_START,
  STEP,
  WEEK,
  WEEK_BY_CATEGORY,
  WEEK_TOTALS,
  type WeekDay,
  totalsOf,
} from "../../tide/data"
import { type DateParts, hours } from "../../tide/time"
import { Shape } from "./card"

import css from "./punch.module.css"

const CELL_W = 26
const CELL_H = 11

/** One day as a small card: a yellow cell for each planned slot, a hole for each focused one. */
function MiniCard({ day }: { readonly day: WeekDay }) {
  const slots = day.tasks.flatMap((task) =>
    Array.from({ length: task.planned / STEP }, (_, index) => ({
      slot: (task.start - DAY_START) / STEP + index,
      punched: task.focused >= (index + 1) * STEP - 5,
    })),
  )
  return (
    <svg viewBox={`-1 -1 ${CELL_W * 4 + 2} ${CELL_H * 18 + 2}`} aria-hidden="true">
      {Array.from({ length: 72 }, (_, index) => index).map((index) => (
        <rect
          key={index}
          className={css["miniCell"]}
          x={(index % 4) * CELL_W}
          y={Math.floor(index / 4) * CELL_H}
          width={CELL_W}
          height={CELL_H}
        />
      ))}
      {slots.map(({ slot, punched }, index) => (
        <g
          key={slot}
          transform={`translate(${(slot % 4) * CELL_W} ${Math.floor(slot / 4) * CELL_H})`}
          className={css["miniSlot"]}
          style={{ animationDelay: `${index * 16}ms` }}
        >
          <rect width={CELL_W} height={CELL_H} />
          {punched ? (
            <rect className={css["hole"]} x={5} y={3} width={CELL_W - 10} height={5} />
          ) : null}
        </g>
      ))}
    </svg>
  )
}

/** Last week as a pile of cards, one for each day, with the figures in a table beside it. */
export function Pile({ days }: { readonly days: ReadonlyArray<DateParts> }) {
  return (
    <div className={css["pile"]}>
      <section className={css["pileHead"]} aria-labelledby="punch-week">
        <h1 id="punch-week">
          {days[0]?.day}–{days[6]?.day} {days[6]?.month.slice(0, 3)}
        </h1>
        <p>
          Last week. {hours(WEEK_TOTALS.focused)} punched of {hours(WEEK_TOTALS.planned)} planned.
        </p>
      </section>
      <section className={css["cards"]} aria-label="Cards of the week">
        {WEEK.map((day) => {
          const totals = totalsOf(day.tasks)
          return (
            <figure key={day.name}>
              <figcaption>
                <strong>
                  {day.name.slice(0, 3)} {days[day.index]?.day}
                </strong>
                <span>
                  {totals.done}/{totals.count}
                  <span className="sr-only"> tasks</span> done
                </span>
              </figcaption>
              <MiniCard day={day} />
            </figure>
          )
        })}
        <div className={css["key"]}>
          <p>
            <span data-key="planned" aria-hidden="true" /> Planned slot
          </p>
          <p>
            <span data-key="punched" aria-hidden="true" /> Punched slot
          </p>
          <p>One row an hour, 06 to 24</p>
        </div>
      </section>
      <section className={css["figures"]} aria-label="Figures of the week">
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day) => {
              const totals = totalsOf(day.tasks)
              return (
                <tr key={day.name}>
                  <th scope="row">{day.name}</th>
                  <td>{hours(totals.planned)}</td>
                  <td>{hours(totals.focused)}</td>
                  <td>
                    {totals.done}/{totals.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hours(WEEK_TOTALS.planned)}</td>
              <td>{hours(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Focus</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {WEEK_BY_CATEGORY.map((category) => (
              <tr key={category.id}>
                <th scope="row">
                  <Shape category={category.id} /> {category.name}
                </th>
                <td>{hours(category.focused)}</td>
                <td>{Math.round((category.focused / WEEK_TOTALS.focused) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
