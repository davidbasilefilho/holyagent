import { CATEGORIES, CATEGORY_NAMES, DAY_START, SLOT, type Task } from "../../tide/data"
import { duration } from "../../tide/format"
import { totalsOf, weekOf } from "../../tide/planner"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const ROWS = 18
/** How wide a slot is drawn on a small card, where it is 8 high. */
const WIDE = 30

/** The week as a pile of cards, one for each day, with the figures in a table beside it. */
export const Week = ({ tasks }: { readonly tasks: ReadonlyArray<Task> }) => {
  const days = weekOf(tasks)
  const total = totalsOf(days)
  const slots = (minutes: number) => Math.floor(minutes / SLOT)
  return (
    <div className={styles.week}>
      <section className={styles.pile} aria-labelledby="p-pile">
        <h2 id="p-pile" className={styles.frameTitle}>
          Pile of cards
        </h2>
        <ol>
          {days.map((day, order) => {
            const sum = totalsOf([day])
            return (
              <li key={day.date}>
                <h3>
                  {day.weekday.slice(0, 3)} <span>{day.date.split(" ")[0]}</span>
                </h3>
                <svg viewBox={`0 0 ${WIDE * 4} ${ROWS * 8}`} aria-hidden="true">
                  {Array.from({ length: ROWS * 4 }, (_, index) => (
                    <rect
                      key={index}
                      className={styles.pip}
                      x={(index % 4) * WIDE + 11}
                      y={Math.floor(index / 4) * 8 + 3}
                      width={8}
                      height={2}
                    />
                  ))}
                  {day.entries.flatMap((entry) =>
                    entry.start === null
                      ? []
                      : Array.from({ length: entry.planned / SLOT }, (_, index) => {
                          const slot = ((entry.start ?? DAY_START) - DAY_START) / SLOT + index
                          const x = (slot % 4) * WIDE
                          const y = Math.floor(slot / 4) * 8
                          const punched = index < slots(entry.focused)
                          return (
                            <g key={slot} style={{ animationDelay: `${order * 40 + slot * 6}ms` }}>
                              <rect
                                className={styles.planned}
                                x={x}
                                y={y}
                                width={WIDE}
                                height={8}
                              />
                              {punched && (
                                <rect
                                  className={styles.punched}
                                  x={x + 3}
                                  y={y + 1.5}
                                  width={WIDE - 6}
                                  height={5}
                                />
                              )}
                            </g>
                          )
                        }),
                  )}
                </svg>
                <p>
                  <strong>{slots(sum.focused)}</strong> of {slots(sum.planned)} slots
                </p>
              </li>
            )
          })}
        </ol>
        <div className={styles.legend}>
          <p>
            <strong>{Math.round((total.focused / total.planned) * 100)}%</strong>
            of the plan punched
          </p>
          <p data-key="punched">Slot punched</p>
          <p data-key="planned">Slot planned</p>
        </div>
      </section>
      <section className={styles.figures} aria-labelledby="p-figures">
        <h2 id="p-figures" className={styles.frameTitle}>
          Figures
        </h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Punched</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const sum = totalsOf([day])
              return (
                <tr key={day.date}>
                  <th scope="row">{day.today ? "Today" : day.weekday}</th>
                  <td>{duration(sum.focused)}</td>
                  <td>{duration(sum.planned)}</td>
                  <td>
                    {sum.done}/{sum.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{duration(total.focused)}</td>
              <td>{duration(total.planned)}</td>
              <td>
                {total.done}/{total.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Punched</th>
            </tr>
          </thead>
          <tbody>
            {CATEGORIES.map((category) => (
              <tr key={category}>
                <th scope="row">
                  <span className={styles.kind}>
                    <Shape category={category} />
                    {CATEGORY_NAMES[category]}
                  </span>
                </th>
                <td>
                  {duration(
                    days
                      .flatMap((day) => day.entries)
                      .filter((entry) => entry.category === category)
                      .reduce((sum, entry) => sum + entry.focused, 0),
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
