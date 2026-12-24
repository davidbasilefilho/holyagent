import { CATEGORIES } from "../../tide/data"
import { bestDay, type Day, weekTotals } from "../../tide/state"
import { hours, length, weekday, weekdayShort } from "../../tide/time"
import { Pebble, pebbleSize } from "./pebble"

import styles from "./pebbles.module.css"

const SMALL = 0.36

/** The week as a stack of pebbles for each day, with its figures under it. */
export function WeekStacks({ days }: { readonly days: ReadonlyArray<Day> }) {
  const totals = weekTotals(days)
  const best = bestDay(days)
  return (
    <>
      <div className={styles.head}>
        <h2 id="week-title">Past week</h2>
      </div>
      <p className={styles.sum}>
        {length(totals.focused)} focused, {totals.done} of {totals.count} pebbles stacked.
        {best === undefined ? "" : ` ${weekday(best.date)} stood tallest.`}
      </p>
      <ul className={styles.stacks} aria-hidden="true">
        {days.map((day) => (
          <li key={day.date.getTime()}>
            {day.items
              .filter((item) => !item.done)
              .map((item) => {
                const { width, height } = pebbleSize(item.minutes)
                return (
                  <i
                    key={item.start}
                    style={{ width: width * SMALL, height: Math.max(9, height * SMALL) }}
                  />
                )
              })}
            {day.items
              .filter((item) => item.done)
              .toSorted((a, b) => a.minutes - b.minutes)
              .map((item) => (
                <Pebble
                  key={item.start}
                  minutes={item.minutes}
                  category={item.category}
                  seed={item.start / 15}
                  scale={SMALL}
                />
              ))}
            <span>{day.today ? "Today" : weekdayShort(day.date)}</span>
          </li>
        ))}
      </ul>
      <p className={styles.legend}>
        <span>
          <i data-kind="done" aria-hidden="true" /> Finished
        </span>
        <span>
          <i aria-hidden="true" /> Planned, still open
        </span>
      </p>
      <table className={styles.figures}>
        <caption className="sr-only">Each day in hours and minutes</caption>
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
              <th scope="row">{day.today ? "Today" : weekdayShort(day.date)}</th>
              <td>{hours(day.focused)}</td>
              <td>{hours(day.planned)}</td>
              <td>
                {day.done}/{day.count}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className={styles.kinds} aria-label="Kinds of pebble">
        {CATEGORIES.map(({ id, name }, index) => (
          <li key={id}>
            <Pebble minutes={20} category={id} seed={index} />
            {name}
          </li>
        ))}
      </ul>
    </>
  )
}
