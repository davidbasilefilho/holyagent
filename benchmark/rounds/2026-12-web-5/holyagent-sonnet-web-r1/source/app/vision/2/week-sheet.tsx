"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { EXAMPLE_REVIEW } from "../../tide/example"
import { compactLength, lengthText, percent } from "../../tide/model"
import { CategoryIcon } from "./category-icon"

import styles from "./river.module.css"

const WIDTH = 700
const HEIGHT = 200
const STEP = WIDTH / 7

interface Point {
  readonly x: number
  readonly y: number
}

/** A swell through one value per day: level at both edges, smooth and never beyond a value. */
const swell = (values: ReadonlyArray<number>, top: number) => {
  const inner = values.map((value, index): Point => ({
    x: STEP * (index + 0.5),
    y: HEIGHT - (value / top) * HEIGHT,
  }))
  const first = inner[0] ?? { x: 0, y: HEIGHT }
  const last = inner.at(-1) ?? first
  const points = [{ x: 0, y: first.y }, ...inner, { x: WIDTH, y: last.y }]
  return points.slice(1).reduce((path, point, index) => {
    const from = points[index] ?? point
    const middle = (from.x + point.x) / 2
    return `${path} C ${middle} ${from.y}, ${middle} ${point.y}, ${point.x} ${point.y}`
  }, `M 0 ${first.y}`)
}

interface WeekSheetProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly span: string
}

/** Last week as one swell of focused time, in a sheet from the side. */
export const WeekSheet = ({ open, onOpenChange, span }: WeekSheetProps) => {
  const review = EXAMPLE_REVIEW
  const top = Math.max(...review.days.map((day) => day.planned)) * 1.12
  const most = Math.max(...review.categories.map((category) => category.share))
  const focused = swell(
    review.days.map((day) => day.focused),
    top,
  )
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.sheetBackdrop} />
        <Dialog.Popup className={`${styles.theme} ${styles.sheet}`}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>Last week</Dialog.Title>
            <Dialog.Close className={styles.iconButton} aria-label="Close last week">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.sheetLead}>
            {span}. You focused for <strong>{lengthText(review.focused)}</strong> of{" "}
            {lengthText(review.planned)} planned and finished {review.done} of {review.count} tasks.{" "}
            {review.best.name} was the high tide.
          </Dialog.Description>

          <div className={styles.swell}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <path className={styles.swellArea} d={`${focused} V ${HEIGHT} H 0 Z`} />
              <path className={styles.swellLine} d={focused} vectorEffect="non-scaling-stroke" />
              <path
                className={styles.swellPlan}
                d={swell(
                  review.days.map((day) => day.planned),
                  top,
                )}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <table className={styles.tides}>
            <caption className="visually-hidden">Focused and planned time for each day</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Measure</span>
                </th>
                {review.days.map((day) => (
                  <th scope="col" key={day.name}>
                    <abbr title={day.name}>{day.name.slice(0, 3)}</abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className={styles.tidesMain}>
                <th scope="row">Focused</th>
                {review.days.map((day) => (
                  <td key={day.name}>{compactLength(day.focused)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row" data-key="plan">
                  Planned
                </th>
                {review.days.map((day) => (
                  <td key={day.name}>{compactLength(day.planned)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Done</th>
                {review.days.map((day) => (
                  <td key={day.name}>
                    {day.done}/{day.count}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>

          <h3 className={styles.sheetSub}>Where the focus went</h3>
          <ul className={styles.currents}>
            {review.categories.map((category) => (
              <li key={category.id} data-category={category.id}>
                <CategoryIcon category={category.id} />
                <span>{category.name}</span>
                <span className={styles.current}>
                  <span style={{ width: percent(category.share / most) }} />
                </span>
                <span>{lengthText(category.focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
