import type { CSSProperties } from "react"

import { type PastDay, STEP, WEEK, WEEK_TOTALS } from "../../tide/data"
import { dayOfMonth, lastWeek, weekRange } from "../../tide/time"
import { Shape } from "./shape"
import { COLUMNS, hoursMinutes, ROWS, runsOf } from "./slots"

import styles from "./week-pile.module.css"

const WIDTH = 10
const HEIGHT = 3.6

/** A day's card in small: yellow where it was planned, with a hole for each quarter focused. */
function SmallCard({ day }: { readonly day: PastDay }) {
  return (
    <svg viewBox={`-0.25 -0.25 ${COLUMNS * WIDTH + 0.5} ${ROWS * HEIGHT + 0.5}`} aria-hidden="true">
      {day.tasks.flatMap((task) =>
        runsOf(task.start, task.duration).map((run) => (
          <rect
            key={`${task.start}-${run.row}`}
            className={styles["planned"]}
            x={run.column * WIDTH}
            y={run.row * HEIGHT}
            width={run.slots * WIDTH}
            height={HEIGHT}
          />
        )),
      )}
      {Array.from({ length: ROWS + 1 }, (_, row) => (
        <line key={`r${row}`} x2={COLUMNS * WIDTH} y1={row * HEIGHT} y2={row * HEIGHT} />
      ))}
      {Array.from({ length: COLUMNS + 1 }, (_, column) => (
        <line key={`c${column}`} x1={column * WIDTH} x2={column * WIDTH} y2={ROWS * HEIGHT} />
      ))}
      {day.tasks.flatMap((task) =>
        runsOf(task.start, task.duration).flatMap((run) =>
          Array.from({ length: run.slots }, (_, index) =>
            task.focused >= (run.before + index + 0.5) * STEP ? (
              <rect
                key={`${task.start}-${run.before + index}`}
                className={styles["hole"]}
                x={(run.column + index) * WIDTH + 2}
                y={run.row * HEIGHT + 0.9}
                width={WIDTH - 4}
                height={HEIGHT - 1.8}
              />
            ) : null,
          ),
        ),
      )}
    </svg>
  )
}

/** Last week as a pile of cards, one for each day, with the figures in a table beside it. */
export function WeekPile({ today }: { readonly today: Date }) {
  const dates = lastWeek(today)
  const { planned, focused, done, count, best, categories } = WEEK_TOTALS
  return (
    <main className={styles["week"]}>
      <section className={styles["pile"]} aria-labelledby="punch-week">
        <h2 id="punch-week">Last week</h2>
        <ul>
          {WEEK.map((day, index) => {
            const date = dates[index]
            return (
              <li key={day.name} style={{ "--order": index } as CSSProperties}>
                <h3>
                  {day.short} {date === undefined ? "" : dayOfMonth(date)}
                </h3>
                <SmallCard day={day} />
              </li>
            )
          })}
          <li className={styles["key"]}>
            <p>
              <i data-planned="" /> Planned
            </p>
            <p>
              <i data-hole="" /> Punched
            </p>
            <p>One slot is 15 minutes, one row is an hour from 06 to 24.</p>
          </li>
        </ul>
      </section>

      <section className={styles["figures"]} aria-labelledby="punch-figures">
        <h2 id="punch-figures">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Punched</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day) => (
              <tr key={day.name} data-best={day === best ? "" : undefined}>
                <th scope="row">{day.name}</th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursMinutes(planned)}</td>
              <td>{hoursMinutes(focused)}</td>
              <td>
                {done}/{count}
              </td>
            </tr>
          </tfoot>
        </table>
        <ul>
          {categories.map(({ category, focused: minutes }) => (
            <li key={category.id}>
              <Shape category={category.id} /> {category.name}
              <span>{hoursMinutes(minutes)}</span>
            </li>
          ))}
        </ul>
        <p>
          Most holes on {best.name}. Week of {weekRange(today)}.
        </p>
      </section>
    </main>
  )
}
