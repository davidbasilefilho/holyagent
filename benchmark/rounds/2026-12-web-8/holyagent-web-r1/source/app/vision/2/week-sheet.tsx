"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconCircleDashed, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { BEST_DAY, WEEK, WEEK_CATEGORIES, WEEK_RANGE, WEEK_TOTALS } from "../../../tide/data"
import { duration, percent } from "../../../tide/time"

import styles from "./river.module.css"

const WIDTH = 560
const HEIGHT = 190
const FLOOR = 8
const TOP = 34

interface Point {
  readonly x: number
  readonly y: number
}

const pointsOf = (values: ReadonlyArray<number>): ReadonlyArray<Point> =>
  values.map((value, index) => ({
    x: ((index + 0.5) / values.length) * WIDTH,
    y: HEIGHT - FLOOR - (value / WEEK_TOTALS.longest) * (HEIGHT - FLOOR - TOP),
  }))

/** A curve through the points that never swings above a high day or below a low one. */
const curve = (points: ReadonlyArray<Point>) => {
  const slope = (left: Point | undefined, right: Point | undefined) =>
    left === undefined || right === undefined ? 0 : (right.y - left.y) / (right.x - left.x)
  const tangent = (index: number) => {
    const before = slope(points[index - 1], points[index])
    const after = slope(points[index], points[index + 1])
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  }
  return points
    .map((point, index) => {
      const from = points[index - 1]
      if (from === undefined) return `L${point.x} ${point.y}`
      const third = (point.x - from.x) / 3
      return `C${from.x + third} ${from.y + tangent(index - 1) * third} ${point.x - third} ${point.y - tangent(index) * third} ${point.x} ${point.y}`
    })
    .join("")
}

const FOCUSED = pointsOf(WEEK.map(({ focused }) => focused))
const PLANNED = pointsOf(WEEK.map(({ planned }) => planned))
/** The curve from edge to edge of the drawing, easing off before the first day and after the last. */
const swell = (points: ReadonlyArray<Point>) =>
  curve([
    { x: 0, y: (points[0]?.y ?? 0) + 14 },
    ...points,
    { x: WIDTH, y: (points.at(-1)?.y ?? 0) + 8 },
  ]).replace("L", "M")

/** The weekly review: a sheet from the side with the week's focus as one swell. */
export function WeekSheet() {
  const [id, setId] = useState(BEST_DAY.id)
  const index = WEEK.findIndex((day) => day.id === id)
  const day = WEEK[index] ?? BEST_DAY
  const point = FOCUSED[index]
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className={styles.sheetBackdrop} />
      <Dialog.Popup className={styles.sheet}>
        <div className={styles.sheetHead}>
          <div>
            <Dialog.Title className={styles.sheetTitle}>Last week</Dialog.Title>
            <p>{WEEK_RANGE}</p>
          </div>
          <Dialog.Close className={styles.sheetClose} aria-label="Close the review">
            <IconX size={20} aria-hidden="true" />
          </Dialog.Close>
        </div>
        <Dialog.Description className={styles.sheetLead}>
          You focused {duration(WEEK_TOTALS.focused)} of the {duration(WEEK_TOTALS.planned)} you
          planned and finished {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} tasks. {BEST_DAY.name}{" "}
          carried the most.
        </Dialog.Description>

        <div className={styles.chart}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
            <g className={styles.swell}>
              <path className={styles.swellArea} d={`${swell(FOCUSED)}V${HEIGHT}H0Z`} />
              <path className={styles.swellLine} d={swell(FOCUSED)} />
              <path className={styles.plannedLine} d={swell(PLANNED)} />
            </g>
            {point === undefined ? null : (
              <g
                className={styles.buoy}
                style={{ transform: `translate(${point.x}px, ${point.y}px)` }}
              >
                <line y2={HEIGHT - point.y} />
                <circle r="7" />
              </g>
            )}
          </svg>
          <ToggleGroup
            className={styles.days}
            aria-label="Day"
            value={[id]}
            onValueChange={([next]) => next !== undefined && setId(next)}
          >
            {WEEK.map((entry) => (
              <Toggle key={entry.id} value={entry.id} className={styles.dayChoice}>
                <strong>{entry.short}</strong>
                <span>{duration(entry.focused)}</span>
              </Toggle>
            ))}
          </ToggleGroup>
          <p className={styles.legend}>
            <span data-kind="focused">Focused</span>
            <span data-kind="planned">Planned</span>
          </p>
        </div>

        <section className={styles.dayDetail} aria-live="polite">
          <h3>
            {day.name} {day.day} May
          </h3>
          <p>
            {duration(day.focused)} focused of {duration(day.planned)} planned (
            {percent(day.focused, day.planned)}), {day.done} of {day.tasks.length} tasks done
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title} data-category={task.category}>
                <span className={styles.mark} data-category={task.category}>
                  <CategoryIcon category={task.category} size={16} />
                </span>
                <span>{task.title}</span>
                <span className={styles.dayTime}>
                  {task.focused === task.minutes
                    ? duration(task.minutes)
                    : `${duration(task.focused)} of ${duration(task.minutes)}`}
                </span>
                {task.done ? (
                  <IconCheck size={18} aria-hidden="true" />
                ) : (
                  <IconCircleDashed size={18} aria-hidden="true" />
                )}
                <span className="unseen">{task.done ? "Done" : "Not done"}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.streams}>
          <h3>Where the focus went</h3>
          <ul>
            {WEEK_CATEGORIES.map((category) => (
              <li key={category.id}>
                <span className={styles.mark} data-category={category.id}>
                  <CategoryIcon category={category.id} size={16} />
                </span>
                <span>{category.name}</span>
                <span className={styles.dayTime}>
                  {duration(category.focused)}, {percent(category.focused, WEEK_TOTALS.focused)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </Dialog.Popup>
    </Dialog.Portal>
  )
}
