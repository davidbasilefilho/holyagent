"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { CategoryIcon } from "../../tide/category-icon"
import { WEEK, WEEK_TOTALS } from "../../tide/data"
import { dayOfMonth, lastWeek, length, weekRange } from "../../tide/time"

import styles from "./week-sheet.module.css"

const WIDTH = 700
const HEIGHT = 200
const COLUMN = WIDTH / WEEK.length
const TOP = 9 * 60

const heightOf = (minutes: number) => HEIGHT - (minutes / TOP) * HEIGHT

/** A smooth line through the week, level at both banks and never past a day's own value. */
const swell = (values: ReadonlyArray<number>) => {
  const points = values.map((value, index) => ({
    x: COLUMN * (index + 0.5),
    y: heightOf(value),
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curves = points.slice(1).map((point, index) => {
    const before = points[index] ?? point
    const half = (before.x + point.x) / 2
    return `C${half},${before.y} ${half},${point.y} ${point.x},${point.y}`
  })
  return `M0,${first.y} L${first.x},${first.y} ${curves.join(" ")} L${WIDTH},${last.y}`
}

const FOCUSED = swell(WEEK.map((day) => day.focused))
const PLANNED = swell(WEEK.map((day) => day.planned))

interface WeekSheetProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly today: Date
  readonly container: HTMLElement | null
}

/** Last week, on a sheet that slides in over the page: its focused time as one long swell. */
export function WeekSheet({ open, onClose, today, container }: WeekSheetProps) {
  const dates = lastWeek(today)
  const { planned, focused, done, count, best, categories } = WEEK_TOTALS
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={styles["shade"] ?? ""} />
        <Dialog.Popup className={styles["sheet"] ?? ""}>
          <header className={styles["header"]}>
            <div>
              <Dialog.Title>Week in review</Dialog.Title>
              <p>{weekRange(today)}</p>
            </div>
            <Dialog.Close className={styles["close"] ?? ""} aria-label="Close">
              <IconX aria-hidden="true" size={22} />
            </Dialog.Close>
          </header>

          <p className={styles["lead"]}>
            You focused for {length(focused)} of the {length(planned)} you planned, and finished{" "}
            {done} of {count} tasks. {best.name} ran deepest, with {length(best.focused)}.
          </p>

          <figure className={styles["chart"]}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <path
                className={styles["area"]}
                d={`${FOCUSED} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`}
              />
              <path className={styles["crest"]} d={FOCUSED} />
              <path className={styles["intended"]} d={PLANNED} />
            </svg>
            <div className={styles["points"]} aria-hidden="true">
              {WEEK.map((day) => (
                <i key={day.name} style={{ top: `${(heightOf(day.focused) / HEIGHT) * 100}%` }} />
              ))}
            </div>
            <div className={styles["axis"]} aria-hidden="true">
              {WEEK.map((day) => (
                <span key={day.name}>{day.short}</span>
              ))}
            </div>
            <figcaption>
              <span>
                <i /> Focused
              </span>
              <span>
                <i data-planned="" /> Planned
              </span>
            </figcaption>
          </figure>

          <table className={styles["days"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map((day, index) => {
                const date = dates[index]
                return (
                  <tr key={day.name}>
                    <th scope="row">
                      {day.name} {date === undefined ? "" : dayOfMonth(date)}
                    </th>
                    <td>{length(day.focused)}</td>
                    <td>{length(day.planned)}</td>
                    <td>
                      {day.done} of {day.tasks.length}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <h3>Where the time went</h3>
          <ul className={styles["categories"]}>
            {categories.map(({ category, focused: minutes }) => (
              <li key={category.id} data-category={category.id}>
                <CategoryIcon category={category.id} />
                {category.name}
                <span>{length(minutes)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
