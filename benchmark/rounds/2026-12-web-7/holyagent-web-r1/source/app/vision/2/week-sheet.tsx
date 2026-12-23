"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconCheck, IconCircleDashed, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORY_NAMES } from "../../tide/data"
import type { DaySummary, Week } from "../../tide/plan"
import { duration, figure } from "../../tide/time"

import css from "./river.module.css"

const WIDTH = 700
const HEIGHT = 220
const TOP = 24
const COLUMN = WIDTH / 7

interface Point {
  readonly x: number
  readonly y: number
}

/** A smooth line through the points, level at each one, so it swells without overshooting. */
const swell = (points: ReadonlyArray<Point>) => {
  const [first, ...rest] = points
  if (!first) return ""
  let last = first
  const curves = rest.map((point) => {
    const middle = (last.x + point.x) / 2
    const curve = `C${middle},${last.y} ${middle},${point.y} ${point.x},${point.y}`
    last = point
    return curve
  })
  return `M${first.x},${first.y}${curves.join("")}`
}

/** The day's points, carried level to both edges of the drawing. */
const line = (days: ReadonlyArray<DaySummary>, read: (day: DaySummary) => number, top: number) => {
  const points = days.map((day, index) => ({
    x: COLUMN * (index + 0.5),
    y: HEIGHT - (read(day) / top) * (HEIGHT - TOP),
  }))
  const first = points[0]
  const last = points.at(-1)
  return first && last ? [{ x: 0, y: first.y }, ...points, { x: WIDTH, y: last.y }] : points
}

/** The weekly review: one swell of focused time across the week, and the day you pick beneath it. */
export function WeekSheet({
  week,
  open,
  onOpenChange,
}: {
  readonly week: Week
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${css.theme} ${css.veil}`} />
        <Dialog.Popup className={`${css.theme} ${css.sheet}`}>
          <Dialog.Close className={css.close} aria-label="Close the review">
            <IconX aria-hidden="true" size={22} />
          </Dialog.Close>
          <Review week={week} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Review({ week }: { readonly week: Week }) {
  const { days, totals, categories, best } = week
  const [picked, setPicked] = useState(best.id)
  const top = Math.max(...days.map((day) => day.planned))
  const focused = line(days, (day) => day.focused, top)
  const planned = line(days, (day) => day.planned, top)
  const day = days.find((candidate) => candidate.id === picked) ?? best
  return (
    <>
      <header className={css.sheetHead}>
        <Dialog.Title>The past seven days</Dialog.Title>
        <Dialog.Description>
          {duration(totals.focused)} focused of {duration(totals.planned)} planned, and{" "}
          {totals.done} of {totals.count} tasks done. {best.weekday} ran highest.
        </Dialog.Description>
      </header>

      <div className={css.swell}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path className={css.swellArea} d={`${swell(focused)}V${HEIGHT}H0Z`} />
          <path className={css.swellLine} d={swell(focused)} />
          <path className={css.swellPlan} d={swell(planned)} />
        </svg>
        <div className={css.swellDays}>
          {days.map((candidate, index) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === day.id}
              onClick={() => setPicked(candidate.id)}
            >
              <span
                className={css.buoy}
                style={{ "--level": (focused[index + 1]?.y ?? 0) / HEIGHT }}
              />
              <span className={css.swellLabel}>
                {candidate.weekday.slice(0, 3)}
                <strong>{figure(candidate.focused)}</strong>
              </span>
            </button>
          ))}
        </div>
      </div>
      <p className={css.legend}>
        <span /> focused <span data-plan="" /> planned, in hours
      </p>

      <section aria-label={`${day.weekday} ${day.date}`} className={css.dayDetail} key={day.id}>
        <h3>
          {day.today ? "Today so far" : `${day.weekday} ${day.date}`}
          <span>
            {duration(day.focused)} of {duration(day.planned)}, {day.done} of {day.count} done
          </span>
        </h3>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.title}>
              {task.done ? (
                <IconCheck aria-hidden="true" size={18} />
              ) : (
                <IconCircleDashed aria-hidden="true" size={18} />
              )}
              <span className="sr-only">{task.done ? "Done:" : "Not done:"}</span>
              <span>{task.title}</span>
              <span>
                {duration(task.focused)} of {duration(task.minutes)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="currents" className={css.dayDetail}>
        <h3 id="currents">Where the time went</h3>
        <ul>
          {categories.map(({ category, focused: minutes }) => (
            <li key={category}>
              <CategoryIcon category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{duration(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
