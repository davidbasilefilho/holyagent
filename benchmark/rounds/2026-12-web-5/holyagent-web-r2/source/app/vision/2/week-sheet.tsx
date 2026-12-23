"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import type { Review } from "../../lib/calendar"
import { CATEGORY_NAMES } from "../../lib/data"
import { length, percent } from "../../lib/format"
import { CATEGORY_ICONS } from "../../ui/categories"

import styles from "./river.module.css"

const WIDTH = 700
const HEIGHT = 200

/** A smooth line through a value for each day, level at both edges like a swell. */
const swell = (values: ReadonlyArray<number>, top: number) => {
  const points = values.map((value, index) => ({
    x: ((index + 0.5) / values.length) * WIDTH,
    y: HEIGHT - (value / top) * (HEIGHT - 24),
  }))
  const first = points[0]?.y ?? HEIGHT
  const last = points.at(-1)?.y ?? HEIGHT
  const curve = points
    .slice(1)
    .map((point, index) => {
      const before = points[index] ?? point
      const middle = (before.x + point.x) / 2
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join(" ")
  return `M0,${first} L${points[0]?.x ?? 0},${first} ${curve} L${WIDTH},${last}`
}

interface Props {
  readonly review: Review
  readonly theme: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

/** The weekly review, a sheet that slides in over the river. */
export function WeekSheet({ review, theme, open, onOpenChange }: Props) {
  const top = Math.max(...review.days.map((day) => Math.max(day.planned, day.focused)), 1)
  const focused = swell(
    review.days.map((day) => day.focused),
    top,
  )
  const planned = swell(
    review.days.map((day) => day.planned),
    top,
  )
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles["sheetBackdrop"]}`} />
        <Dialog.Popup className={`${theme} ${styles["sheet"]}`}>
          <header>
            <Dialog.Title>Your week</Dialog.Title>
            <Dialog.Close className={styles["round"]} aria-label="Close your week">
              <IconX size={22} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <Dialog.Description className={styles["summary"]}>
            You focused for {length(review.focused)} of the {length(review.planned)} you planned,
            and finished {review.done} of {review.total} tasks.
            {review.best === undefined ? "" : ` ${review.best.weekday} was the highest tide.`}
          </Dialog.Description>
          <figure className={styles["swell"]}>
            <figcaption>
              <span>
                <i className={styles["keyWater"]} aria-hidden="true" /> Focused
              </span>
              <span>
                <i className={styles["keyLine"]} aria-hidden="true" /> Planned
              </span>
            </figcaption>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <path className={styles["swellArea"]} d={`${focused} V${HEIGHT} H0 Z`} />
              <path className={styles["swellLine"]} d={focused} />
              <path className={styles["swellPlan"]} d={planned} />
            </svg>
            <ol aria-hidden="true">
              {review.days.map((day) => (
                <li key={day.key}>
                  {day.short}
                  <strong>{length(day.focused)}</strong>
                </li>
              ))}
            </ol>
          </figure>
          <table className={styles["days"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Share</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {review.days.map((day) => (
                <tr key={day.key}>
                  <th scope="row">{day.isToday ? "Today" : day.weekday}</th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>{percent(day.focused, day.planned)}%</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Where the time went</h3>
          <ul className={styles["currents"]}>
            {review.categories.map(({ id, focused: minutes }) => {
              const Icon = CATEGORY_ICONS[id]
              return (
                <li key={id} data-category={id}>
                  <Icon size={18} aria-hidden="true" /> {CATEGORY_NAMES[id]}
                  <strong>{length(minutes)}</strong>
                </li>
              )
            })}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
