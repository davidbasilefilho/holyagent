import { Dialog } from "@base-ui/react/dialog"
import { IconCheck, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { weekTotals } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { duration, hoursAndMinutes, shortDate, shortWeekday, weekday } from "../../tide/time"
import { fonts } from "./fonts"
import { Badge } from "./vision"

import styles from "./vision.module.css"

const WIDTH = 700
const HEIGHT = 220
const TOP = 16

interface Place {
  readonly x: number
  readonly y: number
}

/** The slope of a smooth line at each of its points, flat at a peak or a dip so it never overshoots. */
const slopes = (points: ReadonlyArray<Place>) =>
  points.map((point, index) => {
    const before = points[index - 1]
    const after = points[index + 1]
    if (before === undefined || after === undefined) return 0
    const rise = (point.y - before.y) / (point.x - before.x)
    const next = (after.y - point.y) / (after.x - point.x)
    return rise * next <= 0 ? 0 : (2 * rise * next) / (rise + next)
  })

/** A smooth line through points, as the data of an SVG path. */
const swell = (points: ReadonlyArray<Place>) => {
  const slope = slopes(points)
  return points
    .map((point, index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${point.x} ${point.y}`
      const third = (point.x - before.x) / 3
      const out = before.y + (slope[index - 1] ?? 0) * third
      const into = point.y - (slope[index] ?? 0) * third
      return `C${before.x + third} ${out} ${point.x - third} ${into} ${point.x} ${point.y}`
    })
    .join("")
}

interface WeekSheetProps {
  readonly tide: Tide
  readonly isOpen: boolean
  readonly setIsOpen: (isOpen: boolean) => void
}

/** The weekly review: a sheet from the side with the focused time as a swell across the week. */
export const WeekSheet = ({ tide, isOpen, setIsOpen }: WeekSheetProps) => {
  const [chosenKey, setChosenKey] = useState("today")
  const { week } = tide
  const totals = weekTotals(week)
  const chosen = week.find((day) => day.key === chosenKey) ?? tide.today
  const chosenIndex = week.indexOf(chosen)
  const ceiling = Math.max(...week.map((day) => Math.max(day.planned, day.focused)), 120)
  const column = WIDTH / week.length
  const y = (minutes: number) => HEIGHT - (minutes / ceiling) * (HEIGHT - TOP)
  const line = (pick: (day: (typeof week)[number]) => number) => {
    const inner = week.map((day, index) => ({ x: (index + 0.5) * column, y: y(pick(day)) }))
    const first = inner[0]
    const last = inner.at(-1)
    if (first === undefined || last === undefined) return ""
    return swell([{ x: 0, y: first.y }, ...inner, { x: WIDTH, y: last.y }])
  }
  const focused = line((day) => day.focused)
  const best = week.reduce((top, day) => (day.focused > top.focused ? day : top))
  const levels = [120, 240, 360, 480].filter((minutes) => minutes < ceiling)

  return (
    <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={`${styles.sheet} ${fonts}`}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>The past seven days</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close the review">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.sheetLead}>
            {duration(totals.focused)} focused of {duration(totals.planned)} planned, and{" "}
            {totals.done} of {totals.total} tasks done. The tide was highest on{" "}
            {best.isToday ? "today" : weekday(best.date)}.
          </Dialog.Description>

          <div className={styles.chart}>
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Focused time across the week, with the planned time as a dashed line"
            >
              <rect
                className={styles.chartDay}
                x={chosenIndex * column}
                width={column}
                height={HEIGHT}
              />
              {levels.map((minutes) => (
                <line
                  key={minutes}
                  className={styles.chartLevel}
                  x1={0}
                  x2={WIDTH}
                  y1={y(minutes)}
                  y2={y(minutes)}
                />
              ))}
              <g className={styles.chartSwell}>
                <path
                  className={styles.chartArea}
                  d={`${focused}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`}
                />
                <path className={styles.chartLine} d={focused} />
              </g>
              <path className={styles.chartPlan} d={line((day) => day.planned)} />
            </svg>
            {levels.map((minutes) => (
              <span
                key={minutes}
                className={styles.chartLabel}
                style={{ top: `${(y(minutes) / HEIGHT) * 100}%` }}
                aria-hidden="true"
              >
                {minutes / 60} h
              </span>
            ))}
          </div>
          <fieldset className={styles.days}>
            <legend className="sr-only">Choose a day</legend>
            {week.map((day) => (
              <button
                key={day.key}
                type="button"
                aria-pressed={day === chosen}
                onClick={() => setChosenKey(day.key)}
              >
                <span>{day.isToday ? "Today" : shortWeekday(day.date)}</span>
                <span className={styles.dayTime}>{hoursAndMinutes(day.focused)}</span>
              </button>
            ))}
          </fieldset>
          <p className={styles.legend} aria-hidden="true">
            <span data-kind="focused">Focused</span>
            <span data-kind="planned">Planned</span>
          </p>

          <section className={styles.dayDetail} aria-live="polite" aria-label="The chosen day">
            <h3>
              {chosen.isToday
                ? "Today, so far"
                : `${weekday(chosen.date)} ${shortDate(chosen.date)}`}
            </h3>
            <p>
              {duration(chosen.focused)} of {duration(chosen.planned)} focused, {chosen.done} of{" "}
              {chosen.total} done
            </p>
            <ul>
              {chosen.tasks.map((task) => (
                <li key={task.id}>
                  <Badge category={task.category} />
                  <span className={styles.dayTask}>{task.title}</span>
                  {task.done ? <IconCheck aria-label="Done" size={18} /> : null}
                  <span className={styles.dayTaskTime}>
                    {duration(task.focused / 60)}
                    <span> of {duration(task.minutes)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
