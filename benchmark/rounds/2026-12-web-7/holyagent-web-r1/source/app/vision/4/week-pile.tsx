import { STEP, TODAY } from "../../tide/data"
import type { DaySummary, Week } from "../../tide/plan"
import { duration, figure } from "../../tide/time"
import { COLUMNS, ROWS, runsOf, slotCount } from "./slots"

import css from "./punch.module.css"

const holesOf = (day: DaySummary) =>
  day.tasks.reduce((sum, task) => sum + Math.floor(task.focused / STEP), 0)

/** The week: a small card for each day, holes and all, with the figures in a table beside it. */
export function WeekPile({ week }: { readonly week: Week }) {
  const { days, totals, best } = week
  const holes = days.reduce((sum, day) => sum + holesOf(day), 0)
  return (
    <div className={css.week}>
      <section aria-labelledby="pile" className={css.pile}>
        <h2 id="pile">
          Past seven days, {days[0]?.date} to {TODAY.date} {TODAY.month}
        </h2>
        <ul>
          {days.map((day) => (
            <li key={day.id}>
              <h3>
                {day.weekday.slice(0, 3)} {day.date}
              </h3>
              <MiniCard day={day} />
              <p>
                {holesOf(day)} of {slotCount(day.planned)} slots
              </p>
            </li>
          ))}
          <li className={css.sum}>
            <p>
              <strong>{holes}</strong> slots punched this week
            </p>
            <p>
              {best.weekday} has the most holes: {duration(best.focused)} of focus.
            </p>
          </li>
        </ul>
      </section>
      <section aria-labelledby="figures" className={css.figures}>
        <h2 id="figures">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
              <th scope="col">Rate</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.id} data-best={day.id === best.id || undefined}>
                <th scope="row">
                  {day.weekday.slice(0, 3)} {day.date}
                </th>
                <td>{figure(day.planned)}</td>
                <td>{figure(day.focused)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
                <td>{Math.round(day.share * 100)}%</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{figure(totals.planned)}</td>
              <td>{figure(totals.focused)}</td>
              <td>
                {totals.done}/{totals.count}
              </td>
              <td>{Math.round((totals.focused / totals.planned) * 100)}%</td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  )
}

const MiniCard = ({ day }: { readonly day: DaySummary }) => (
  <div className={css.miniCard} aria-hidden="true" style={{ "--rows": ROWS, "--columns": COLUMNS }}>
    {day.tasks.flatMap((task) =>
      runsOf(task.start, task.minutes).flatMap((run) =>
        Array.from({ length: run.length }, (_, index) => (
          <span
            key={`${task.start}-${run.before + index}`}
            data-punched={run.before + index < Math.floor(task.focused / STEP) || undefined}
            style={{ gridRow: run.row + 1, gridColumn: run.column + index + 1 }}
          />
        )),
      ),
    )}
  </div>
)
