"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName } from "../../tide/data"
import { bestDay, type Day, focusByCategory, weekTotals } from "../../tide/state"
import { length, month, weekday, weekdayShort } from "../../tide/time"

import styles from "./tide.module.css"

const WIDTH = 700
const HEIGHT = 200
/** The middle of a day's column: the labels under the swell share the same seven columns. */
const across = (index: number) => ((index + 0.5) / 7) * WIDTH

/** A smooth line through one value for each day, level at both banks. */
const swell = (values: ReadonlyArray<number>, highest: number) => {
  const points = values.map((value, index) => ({
    x: across(index),
    y: HEIGHT - (value / highest) * (HEIGHT - 24),
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curve = points.slice(1).map((point, index) => {
    const before = points[index] ?? point
    const middle = (before.x + point.x) / 2
    return `C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
  })
  return `M0 ${first.y}L${first.x} ${first.y}${curve.join("")}L${WIDTH} ${last.y}`
}

/** The past week, sliding in over the page. */
export function WeekSheet({
  open,
  onClose,
  days,
}: {
  readonly open: boolean
  readonly onClose: () => void
  readonly days: ReadonlyArray<Day>
}) {
  const totals = weekTotals(days)
  const best = bestDay(days)
  const highest = Math.max(...days.map((day) => Math.max(day.focused, day.planned)), 1)
  const focused = swell(
    days.map((day) => day.focused),
    highest,
  )
  const from = days[0]?.date
  const to = days.at(-1)?.date
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>Past week</Dialog.Title>
            <Dialog.Close className={styles.round} aria-label="Close the past week">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.when}>
            {from === undefined || to === undefined
              ? ""
              : `${from.getDate()} ${month(from)} to ${to.getDate()} ${month(to)}`}
          </Dialog.Description>
          <p className={styles.sum}>
            <span>{length(totals.focused)}</span> focused of {length(totals.planned)} planned.
            {best === undefined ? "" : ` High water was ${weekday(best.date)}.`}
          </p>

          <figure className={styles.swell}>
            <figcaption>
              <span data-line="focused">Focused</span>
              <span data-line="planned">Planned</span>
            </figcaption>
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <g>
                <path className={styles.area} d={`${focused}V${HEIGHT}H0Z`} />
                <path className={styles.crest} d={focused} />
                <path
                  className={styles.planned}
                  d={swell(
                    days.map((day) => day.planned),
                    highest,
                  )}
                />
              </g>
            </svg>
            <ul>
              {days.map((day) => (
                <li key={day.date.getTime()} aria-hidden="true">
                  {day.today ? "Today" : weekdayShort(day.date)}
                </li>
              ))}
            </ul>
          </figure>

          <table className={styles.days}>
            <caption className="sr-only">Each day of the past week</caption>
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
                  <th scope="row">{day.today ? "Today, so far" : weekday(day.date)}</th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>
                    {day.done} of {day.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className={styles.sheetSub}>Where the water went</h3>
          <ul className={styles.kinds}>
            {focusByCategory(days).map(({ category, focused: minutes }) => (
              <li key={category} data-category={category}>
                <CategoryIcon category={category} />
                <strong>{categoryName(category)}</strong>
                <span>{length(minutes)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
