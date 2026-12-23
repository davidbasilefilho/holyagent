import type { ReviewDay, Tide } from "../../tide/store"
import { compact, percent } from "../../tide/time"
import { c, mark, punchedOf, segments, slotsOf } from "./look"

const holes = (day: ReviewDay) =>
  day.tasks.reduce((sum, task) => sum + Math.min(slotsOf(task.minutes), punchedOf(task.focused)), 0)

/** A day in small: the same card, with its planned slots and the holes punched out of them. */
function SmallCard({ day }: { readonly day: ReviewDay }) {
  return (
    <li className={c["smallCard"]} data-today={day.today ? "" : undefined}>
      <h3>
        {day.short} {day.day}
      </h3>
      <div className={c["smallMatrix"]} aria-hidden="true">
        {day.tasks.flatMap((task) => {
          const punched = punchedOf(task.focused)
          return segments(task.start, task.minutes).flatMap((piece) =>
            Array.from({ length: piece.count }, (_, offset) => (
              <i
                key={`${task.start}-${piece.before + offset}`}
                data-punched={piece.before + offset < punched ? "" : undefined}
                style={{ gridRow: piece.row + 1, gridColumn: piece.column + offset + 1 }}
              />
            )),
          )
        })}
      </div>
      <p>
        <strong>{holes(day)}</strong> holes
      </p>
    </li>
  )
}

/** The week as a pile of cards, with the figures in a table beside it. */
export function Week({ tide }: { readonly tide: Tide }) {
  const { week } = tide
  const past = week.days.filter((day) => !day.today)
  const most = past.reduce((top, day) => (holes(day) > holes(top) ? day : top))
  const top = week.byCategory[0]?.focused ?? 1
  return (
    <div className={c["week"]}>
      <section className={c["pile"]} aria-labelledby="pile-title">
        <h2 id="pile-title">Seven cards</h2>
        <ul>
          {week.days.map((day) => (
            <SmallCard key={day.day} day={day} />
          ))}
          <li className={c["pileSum"]}>
            <strong>{week.days.reduce((sum, day) => sum + holes(day), 0)}</strong>
            <span>
              holes in the week. {most.weekday} has the most, {holes(most)}.
            </span>
          </li>
        </ul>
      </section>
      <section className={c["figures"]} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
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
            {week.days.map((day) => (
              <tr key={day.day}>
                <th scope="row">{day.today ? "Today" : day.weekday}</th>
                <td>{compact(day.planned)}</td>
                <td>{compact(day.focused)}</td>
                <td>{percent(day.focused, day.planned)}%</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{compact(week.planned)}</td>
              <td>{compact(week.focused)}</td>
              <td>{percent(week.focused, week.planned)}%</td>
              <td>
                {week.done}/{week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2>Focus by category</h2>
        <ul className={c["byCategory"]}>
          {week.byCategory.map((category) => (
            <li key={category.id}>
              {mark(category.id)}
              <span>{category.name}</span>
              <span className={c["gauge"]} aria-hidden="true">
                <i style={{ width: `${(category.focused / top) * 100}%` }} />
              </span>
              <span className={c["typed"]}>{compact(category.focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
