import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"
import { useState } from "react"

import type { Tide } from "../../tide/store"
import { length, percent } from "../../tide/time"
import { c, mark } from "./look"

const WIDTH = 560
const HEIGHT = 230
const FLOOR = 196
const CREST = 26
const SIDE = 34

type Point = readonly [number, number]

/** A smooth line through the points that never rises above or falls below its neighbours. */
const swell = (points: ReadonlyArray<Point>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join(" ")

/** The past week as a sheet from the side, with the focused time as one swell. */
export function Week({
  tide,
  open,
  onOpenChange,
}: {
  readonly tide: Tide
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const { week } = tide
  const [active, setActive] = useState<number | null>(null)
  const highest = Math.max(...week.days.map((day) => Math.max(day.planned, day.focused)))
  const x = (index: number) => SIDE + (index * (WIDTH - 2 * SIDE)) / (week.days.length - 1)
  const y = (minutes: number) => FLOOR - (minutes / highest) * (FLOOR - CREST)
  const focused = week.days.map((day, index): Point => [x(index), y(day.focused)])
  const planned = week.days.map((day, index): Point => [x(index), y(day.planned)])
  const edge = (points: ReadonlyArray<Point>): ReadonlyArray<Point> => [
    [0, points[0]?.[1] ?? FLOOR],
    ...points,
    [WIDTH, points.at(-1)?.[1] ?? FLOOR],
  ]
  const top = week.byCategory[0]
  const shown = active ?? week.days.indexOf(week.best)

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${c["theme"]} ${c["backdrop"]}`} />
        <Dialog.Popup className={`${c["theme"]} ${c["sheet"]}`}>
          <div className={c["sheetHead"]}>
            <Dialog.Title className={c["sheetTitle"]}>The past seven days</Dialog.Title>
            <Dialog.Close className={c["round"]} aria-label="Close the week">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={c["sheetLead"]}>
            You focused for {length(week.focused)} of the {length(week.planned)} you planned.{" "}
            {week.best.weekday} ran highest
            {top === undefined ? "" : `, and most of the week went to ${top.name.toLowerCase()}`}.
          </Dialog.Description>
          <svg
            className={c["swell"]}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            aria-hidden="true"
            onPointerLeave={() => setActive(null)}
          >
            <defs>
              <linearGradient id="swell-water" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#6cc7b1" />
                <stop offset="1" stopColor="#d3f0e6" />
              </linearGradient>
            </defs>
            <g className={c["swellRise"]}>
              <path
                d={`${swell(edge(focused))} L${WIDTH},${FLOOR} L0,${FLOOR} Z`}
                fill="url(#swell-water)"
              />
              <path d={swell(edge(focused))} className={c["swellLine"]} />
            </g>
            <path d={swell(edge(planned))} className={c["swellPlan"]} />
            {week.days.map((day, index) => (
              <g
                key={day.day}
                className={c["swellDay"]}
                data-active={shown === index ? "" : undefined}
                onPointerEnter={() => setActive(index)}
              >
                <rect x={x(index) - 41} y={0} width={82} height={HEIGHT} fill="transparent" />
                <line x1={x(index)} x2={x(index)} y1={y(day.focused)} y2={FLOOR} />
                <circle cx={x(index)} cy={y(day.focused)} r={5} />
                <text x={x(index)} y={y(day.focused) + 24} className={c["swellValue"]}>
                  {length(day.focused)}
                </text>
                <text x={x(index)} y={FLOOR + 24}>
                  {day.today ? "Today" : day.short}
                </text>
              </g>
            ))}
          </svg>
          <p className={c["swellKey"]} aria-hidden="true">
            <span data-key="water">Focused</span>
            <span data-key="plan">Planned</span>
          </p>
          <table className={c["weekTable"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
                <th scope="col">Of plan</th>
              </tr>
            </thead>
            <tbody>
              {week.days.map((day, index) => (
                <tr
                  key={day.day}
                  data-active={active === index ? "" : undefined}
                  onPointerEnter={() => setActive(index)}
                  onPointerLeave={() => setActive(null)}
                >
                  <th scope="row">{day.today ? "Today" : day.weekday}</th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                  <td>{percent(day.focused, day.planned)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className={c["sheetSub"]}>Where the time flowed</h3>
          <ul className={c["flows"]}>
            {week.byCategory.map((category) => (
              <li key={category.id} data-category={category.id}>
                {mark(category.id)}
                {category.name}
                <span>{length(category.focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
