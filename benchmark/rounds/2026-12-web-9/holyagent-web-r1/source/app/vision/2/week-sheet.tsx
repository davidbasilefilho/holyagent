"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { BEST_DAY, CATEGORY_NAMES, LAST_WEEK, WEEK_CATEGORIES, WEEK_TOTALS } from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import { duration, lastWeekLabel, useToday } from "../../tide/time"

import styles from "./river.module.css"

const WIDTH = 700
const HEIGHT = 220
const FLOOR = 200
const PEAK = 480

const point = (minutes: number, index: number) =>
  [50 + index * 100, FLOOR - (minutes / PEAK) * 180] as const

/** A smooth line through the points that never dips below or above its neighbors. */
const swell = (values: ReadonlyArray<number>) => {
  const points = values.map(point)
  const [first] = points
  if (first === undefined) return ""
  return points.slice(1).reduce((path, [x, y], index) => {
    const [px, py] = points[index] ?? [x, y]
    const middle = (px + x) / 2
    return `${path} C${middle} ${py} ${middle} ${y} ${x} ${y}`
  }, `M0 ${first[1]} L${first[0]} ${first[1]}`)
}

const FOCUSED = swell(LAST_WEEK.map((day) => day.focused))
const PLANNED = swell(LAST_WEEK.map((day) => day.planned))
const lastY = (value: number) => point(value, 6)[1]

/** Last week as a sheet over the river: focused time as one swell, then the days in figures. */
export function WeekSheet({
  open,
  onClose,
  builtOn,
  theme,
}: {
  readonly open: boolean
  readonly onClose: () => void
  readonly builtOn: number
  readonly theme: string
}) {
  const today = useToday(builtOn)
  const end = LAST_WEEK[6]
  const best = LAST_WEEK[BEST_DAY]
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.backdrop}`} />
        <Dialog.Popup className={`${theme} ${styles.sheet}`}>
          <header>
            <div>
              <Dialog.Title className={styles.sheetTitle}>Last week</Dialog.Title>
              <Dialog.Description>
                {lastWeekLabel(today)}. You focused {duration(WEEK_TOTALS.focused)} of the{" "}
                {duration(WEEK_TOTALS.planned)} you planned and finished {WEEK_TOTALS.done} of{" "}
                {WEEK_TOTALS.tasks} tasks. {best?.name} was the high tide.
              </Dialog.Description>
            </div>
            <Dialog.Close className={styles.close} aria-label="Close last week">
              <IconX size={22} aria-hidden="true" />
            </Dialog.Close>
          </header>

          <figure className={styles.swell}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
              <g className={styles.rise}>
                <path
                  className={styles.swellArea}
                  d={`${FOCUSED} L${WIDTH} ${lastY(end?.focused ?? 0)} V${HEIGHT} H0 Z`}
                />
                <path
                  className={styles.swellLine}
                  d={`${FOCUSED} L${WIDTH} ${lastY(end?.focused ?? 0)}`}
                />
              </g>
              <path
                className={styles.swellPlan}
                d={`${PLANNED} L${WIDTH} ${lastY(end?.planned ?? 0)}`}
              />
              {LAST_WEEK.map((day, index) => {
                const [x, y] = point(day.focused, index)
                return <circle key={day.name} cx={x} cy={y} r="5" />
              })}
            </svg>
            <div className={styles.names} aria-hidden="true">
              {LAST_WEEK.map((day) => (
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

          <table className={styles.days}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {LAST_WEEK.map((day) => (
                <tr key={day.name}>
                  <th scope="row">{day.name}</th>
                  <td>{duration(day.focused)}</td>
                  <td>{duration(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Where the time went</h3>
          <ul className={styles.shares}>
            {WEEK_CATEGORIES.map((category) => (
              <li
                key={category.id}
                data-category={category.id}
                style={{ "--grow": category.focused } as CSSProperties}
              >
                <CategoryIcon category={category.id} />
                <span>{CATEGORY_NAMES[category.id]}</span>
                <small>{duration(category.focused)}</small>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
