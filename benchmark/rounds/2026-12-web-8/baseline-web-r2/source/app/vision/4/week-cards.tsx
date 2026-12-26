import { DAY_START, duration, HOURS, SLOT } from "../../tide/time"
import { percent, type ReviewDay, reviewOf } from "../../tide/week"

import styles from "./punch.module.css"

const CELL = { width: 20, height: 9 }

/** Which slots of a past day were planned, and which of those were punched. */
const slotsOf = (day: ReviewDay) =>
  day.tasks.flatMap((task) =>
    Array.from({ length: task.planned / SLOT }, (_, index) => ({
      slot: (task.start - DAY_START) / SLOT + index,
      punched: index < Math.round(task.focused / SLOT),
    })),
  )

const inSlots = (minutes: number) => Math.round(minutes / SLOT)

/** The weekly review: a pile of cards, one for each day, and their figures in a table. */
export function WeekCards({ today }: { readonly today: string }) {
  const review = reviewOf(today)
  return (
    <>
      <section className={styles["pile"]} aria-labelledby="pile-title">
        <div className={styles["panelHead"]}>
          <h2 id="pile-title">Seven cards</h2>
          <p>Yellow was planned, black was punched</p>
        </div>
        <ul>
          {review.days.map((day) => (
            <li key={day.date.weekday}>
              <h3>
                <abbr title={day.date.weekday}>{day.date.weekday.slice(0, 3)}</abbr> {day.date.day}
              </h3>
              <svg
                viewBox={`0 0 ${4 * CELL.width} ${HOURS.length * CELL.height}`}
                role="img"
                aria-label={`${inSlots(day.focused)} of ${inSlots(day.planned)} slots punched on ${day.date.weekday}`}
              >
                {Array.from({ length: HOURS.length * 4 }, (_, slot) => (
                  <rect
                    key={slot}
                    className={styles["miniBlank"]}
                    x={(slot % 4) * CELL.width + 7}
                    y={Math.floor(slot / 4) * CELL.height + 3.5}
                    width={6}
                    height={2}
                  />
                ))}
                {slotsOf(day).map(({ slot, punched }) => (
                  <g
                    key={slot}
                    transform={`translate(${(slot % 4) * CELL.width} ${Math.floor(slot / 4) * CELL.height})`}
                  >
                    <rect className={styles["miniSlot"]} width={CELL.width} height={CELL.height} />
                    {punched ? <rect x={4} y={2} width={12} height={5} /> : null}
                  </g>
                ))}
              </svg>
              <p>
                <strong>{inSlots(day.focused)}</strong> holes
              </p>
            </li>
          ))}
          <li className={styles["pileTotal"]}>
            <h3>Total</h3>
            <p>
              <strong>{inSlots(review.focused)}</strong> holes
            </p>
            <p>
              {percent(review.focused, review.planned)}% of the {inSlots(review.planned)} slots
              planned
            </p>
            <p>
              {review.best.date.weekday} has the most, {inSlots(review.best.focused)}
            </p>
          </li>
        </ul>
      </section>
      <section className={styles["figures"]} aria-labelledby="figures-title">
        <div className={styles["panelHead"]}>
          <h2 id="figures-title">Figures</h2>
        </div>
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
            {review.days.map((day) => (
              <tr key={day.date.weekday}>
                <th scope="row">{day.date.weekday}</th>
                <td>{duration(day.planned).replace(" min", "").replace(" h", "h")}</td>
                <td>{duration(day.focused).replace(" min", "").replace(" h", "h")}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{duration(review.planned).replace(" min", "").replace(" h", "h")}</td>
              <td>{duration(review.focused).replace(" min", "").replace(" h", "h")}</td>
              <td>
                {review.done}/{review.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>Where it went</h3>
        <ol>
          {review.categories.map((category) => (
            <li key={category.id}>
              <span>{category.name}</span>
              <span>{duration(category.focused)}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
