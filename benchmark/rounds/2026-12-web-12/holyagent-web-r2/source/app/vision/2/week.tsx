"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { dayMonthShort, length, weekday, weekdayShort } from "../../tide/plan"
import { type Tide, totalsOf, useWeek } from "../../tide/use-tide"

import s from "./vision.module.css"

const WIDTH = 560
const HEIGHT = 170
const EDGE = 30
const CREST = 28

type Point = readonly [number, number]

/** A smooth line through the points, flat at every crest and trough, so it never overshoots. */
const swell = (points: ReadonlyArray<Point>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join("")

const Review = ({ tide, today }: { readonly tide: Tide; readonly today: Date }) => {
  const week = useWeek(tide, today)
  const totals = totalsOf(week)
  const x = (index: number) => EDGE + (index * (WIDTH - EDGE * 2)) / (week.length - 1)
  const y = (minutes: number) => HEIGHT - (minutes / totals.longest) * (HEIGHT - CREST)
  const focused = week.map(({ summary }, index): Point => [x(index), y(summary.focused)])
  const planned = week.map(({ summary }, index): Point => [x(index), y(summary.planned)])
  const line = swell(focused)
  return (
    <>
      <p className={s.lead}>
        You focused for {length(totals.focused)} of the {length(totals.planned)} you planned, and
        finished {totals.done} of {totals.total} tasks.
      </p>
      <figure className={s.chart}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + 36}`} aria-hidden="true">
          <g className={s.swell}>
            <path
              className={s.area}
              d={`M0,${HEIGHT}L0,${focused[0]?.[1]}L${line.slice(1)}L${WIDTH},${focused.at(-1)?.[1]}L${WIDTH},${HEIGHT}Z`}
            />
            <path className={s.crest} d={line} />
          </g>
          <path className={s.plan} d={swell(planned)} />
          {week.map(({ date, today: live, summary }, index) => (
            <g key={date.getTime()}>
              <circle className={s.dot} cx={x(index)} cy={y(summary.focused)} r="5" />
              <text x={x(index)} y={HEIGHT + 26} textAnchor="middle" data-live={live || undefined}>
                {live ? "Today" : weekdayShort(date)}
              </text>
            </g>
          ))}
        </svg>
        <figcaption>
          <span className={s.keyWater}>Focused</span>
          <span className={s.keyPlan}>Planned</span>
        </figcaption>
      </figure>
      <table className={s.days}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {week.map(({ date, today: live, summary }) => (
            <tr key={date.getTime()} data-best={totals.best?.date === date || undefined}>
              <th scope="row">
                {live ? "Today" : weekday(date)} <span>{dayMonthShort(date)}</span>
              </th>
              <td>{length(summary.focused)}</td>
              <td>{length(summary.planned)}</td>
              <td>
                {summary.done} of {summary.total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {totals.best && (
        <p className={s.aside}>
          High water was on {weekday(totals.best.date)}, with {length(totals.best.summary.focused)}{" "}
          of focus.
        </p>
      )}
    </>
  )
}

/** The weekly review: a sheet from the side, with the week's focus as one swell. */
export const WeekSheet = ({
  tide,
  today,
  open,
  close,
  skin,
}: {
  readonly tide: Tide
  readonly today: Date
  readonly open: boolean
  readonly close: () => void
  readonly skin: string
}) => (
  <Dialog.Root
    open={open}
    onOpenChange={(next) => {
      if (!next) close()
    }}
  >
    <Dialog.Portal>
      <Dialog.Backdrop className={`${s.veil} ${skin}`} />
      <Dialog.Popup className={`${s.sheet} ${skin}`}>
        <div className={s.sheetHead}>
          <Dialog.Title className={s.sheetTitle}>The past seven days</Dialog.Title>
          <Dialog.Close className={s.round} aria-label="Close the week">
            <IconX aria-hidden="true" size={20} />
          </Dialog.Close>
        </div>
        <Review tide={tide} today={today} />
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
)
