"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"
import { useState } from "react"

import { summarize, WEEK_RANGE, weekOf } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { length } from "../../tide/time"

import s from "./river.module.css"

const WIDTH = 560
const HEIGHT = 220
const INSET = 40
const FLOOR = HEIGHT - 8
const CEILING = 44

interface Point {
  readonly x: number
  readonly y: number
}

/** A smooth line through the points that never swings past them. */
const swell = (points: ReadonlyArray<Point>) =>
  points.reduce((path, { x, y }, index) => {
    const before = points[index - 1]
    if (before === undefined) return `M ${x} ${y}`
    const middle = (before.x + x) / 2
    return `${path} C ${middle} ${before.y} ${middle} ${y} ${x} ${y}`
  }, "")

/** The weekly review: a sheet from the side, with the focused time of the week as one swell. */
export const WeekSheet = ({
  tide,
  theme,
  open,
  onOpenChange,
}: {
  readonly tide: Tide
  readonly theme: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) => {
  const [marked, setMarked] = useState<string | null>(null)
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const total = summarize(days.flatMap((day) => day.tasks))
  const top = Math.max(...days.map((day) => Math.max(day.planned, day.focused)))
  const fullest = days.reduce((best, day) => (day.focused > best.focused ? day : best))
  const xOf = (index: number) => INSET + (index * (WIDTH - 2 * INSET)) / (days.length - 1)
  const yOf = (minutes: number) => FLOOR - (minutes / top) * (FLOOR - CEILING)
  const line = (key: "planned" | "focused") => {
    const points = days.map((day, index) => ({ x: xOf(index), y: yOf(day[key]) }))
    const first = points[0]?.y ?? FLOOR
    const last = points.at(-1)?.y ?? FLOOR
    return swell([{ x: 0, y: first }, ...points, { x: WIDTH, y: last }])
  }
  const focused = line("focused")

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={s.sheetShade} />
        <Dialog.Popup className={s.sheet}>
          <div className={s.sheetHead}>
            <Dialog.Title className={s.sheetTitle}>The week, {WEEK_RANGE}</Dialog.Title>
            <Dialog.Close className={s.round} aria-label="Close the week">
              <IconX aria-hidden="true" size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={s.sheetLead}>
            You planned {length(total.planned)} and focused {length(total.focused)} of it, and
            finished {total.done} of {total.count} tasks. {fullest.name} carried the most focus:{" "}
            {length(fullest.focused)}.
          </Dialog.Description>

          <figure className={s.swell}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
              <g className={s.swellWater}>
                <path className={s.swellArea} d={`${focused} V ${HEIGHT} H 0 Z`} />
                <path className={s.swellLine} d={focused} />
              </g>
              <path className={s.swellPlan} d={line("planned")} />
              {days.map((day, index) => (
                <g key={day.id} className={s.swellDay} data-marked={marked === day.id || undefined}>
                  <line x1={xOf(index)} x2={xOf(index)} y1={yOf(day.focused)} y2={HEIGHT} />
                  <circle cx={xOf(index)} cy={yOf(day.focused)} r="6" />
                </g>
              ))}
            </svg>
            <div className={s.swellNames} aria-hidden="true">
              {days.map((day) => (
                <span key={day.id}>{day.short}</span>
              ))}
            </div>
            <figcaption className={s.swellKey}>
              <span data-key="focused">Focused time</span>
              <span data-key="planned">Planned time</span>
            </figcaption>
          </figure>

          <table className={s.days}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr
                  key={day.id}
                  onPointerEnter={() => setMarked(day.id)}
                  onPointerLeave={() => setMarked(null)}
                >
                  <th scope="row">{day.id === "today" ? "Today" : `${day.name} ${day.date}`}</th>
                  <td>{length(day.planned)}</td>
                  <td>{length(day.focused)}</td>
                  <td>
                    {day.done} of {day.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
