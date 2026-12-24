import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { CATEGORIES, CATEGORY_NAMES, type Task } from "../../tide/data"
import { cx, duration } from "../../tide/format"
import { totalsOf, weekOf } from "../../tide/planner"
import { Kind } from "./kind"

import base from "../../tide/base.module.css"
import styles from "./river.module.css"

interface Spot {
  readonly x: number
  readonly y: number
}

/** A smooth line through the points that never swings past them, like a swell. */
const swell = (points: ReadonlyArray<Spot>) =>
  points
    .map((point, index) => {
      const before = points[index - 1]
      if (before === undefined) return `M ${point.x} ${point.y}`
      const middle = (before.x + point.x) / 2
      return `C ${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
    })
    .join(" ")

/** The weekly review: a sheet over the page with one smooth area of focused time. */
export const WeekSheet = ({
  tasks,
  open,
  onOpenChange,
}: {
  readonly tasks: ReadonlyArray<Task>
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) => {
  const days = weekOf(tasks).map((day) => ({ ...day, sum: totalsOf([day]) }))
  const total = totalsOf(days)
  const most = Math.max(...days.flatMap(({ sum }) => [sum.planned, sum.focused]), 60) * 1.18
  const spot = (index: number, minutes: number): Spot => ({
    x: ((index + 0.5) / days.length) * 100,
    y: 100 - (minutes / most) * 100,
  })
  const line = (value: (day: (typeof days)[number]) => number) => {
    const points = days.map((day, index) => spot(index, value(day)))
    const [first, last] = [points[0]?.y ?? 100, points.at(-1)?.y ?? 100]
    return swell([{ x: 0, y: first }, ...points, { x: 100, y: last }])
  }
  const focused = line(({ sum }) => sum.focused)

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(base.backdrop, styles.backdrop)} />
        <Dialog.Popup className={styles.sheet}>
          <header className={styles.sheetHead}>
            <Dialog.Title>The week</Dialog.Title>
            <Dialog.Close className={styles.iconButton} aria-label="Close the week">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <Dialog.Description className={styles.summary}>
            From 8 to 14 May you focused for {duration(total.focused)} of the{" "}
            {duration(total.planned)} you planned, and finished {total.done} of {total.count} tasks.
          </Dialog.Description>

          <figure className={styles.chart} aria-hidden="true">
            <div className={styles.plot}>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <g className={styles.swell}>
                  <path d={`${focused} L 100 100 L 0 100 Z`} />
                  <path d={focused} />
                </g>
                <path className={styles.planLine} d={line(({ sum }) => sum.planned)} />
              </svg>
              {days.map((day, index) => {
                const { x, y } = spot(index, day.sum.focused)
                return (
                  <span
                    key={day.date}
                    className={styles.point}
                    style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${300 + index * 60}ms` }}
                  />
                )
              })}
            </div>
            <ol>
              {days.map((day) => (
                <li key={day.date}>{day.today ? "Today" : day.weekday.slice(0, 3)}</li>
              ))}
            </ol>
            <figcaption>
              <span data-key="focused">Focused</span>
              <span data-key="planned">Planned</span>
            </figcaption>
          </figure>

          <table className={styles.table}>
            <caption className={base.hidden}>Each day of the week</caption>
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
                <tr key={day.date}>
                  <th scope="row">{day.today ? "Today so far" : `${day.weekday} ${day.date}`}</th>
                  <td>{duration(day.sum.focused)}</td>
                  <td>{duration(day.sum.planned)}</td>
                  <td>
                    {day.sum.done} of {day.sum.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className={styles.sheetSub}>Where the focus went</h3>
          <ul className={styles.kinds}>
            {CATEGORIES.map((category) => (
              <li key={category}>
                <Kind category={category} />
                <span>{CATEGORY_NAMES[category]}</span>
                <span>
                  {duration(
                    days
                      .flatMap((day) => day.entries)
                      .filter((entry) => entry.category === category)
                      .reduce((sum, entry) => sum + entry.focused, 0),
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
