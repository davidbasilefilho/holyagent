"use client"

import { Drawer } from "@base-ui/react/drawer"
import { IconWaveSine, IconX } from "@tabler/icons-react"

import { CategoryIcon } from "../../tide/category-icon"
import { WEEK, WEEK_LABEL } from "../../tide/data"
import {
  bestDay,
  dayTotals,
  duration,
  hoursMinutes,
  percent,
  weekByCategory,
  weekTotals,
} from "../../tide/model"
import { useRoot } from "../../tide/tide"

import s from "./vision.module.css"

const WIDTH = 560
const HEIGHT = 200
const FLOOR = 184
const PEAK = 24

const days = WEEK.map((day) => ({ ...day, sum: dayTotals(day) }))
const most = Math.max(...days.map((day) => day.sum.planned))
const xOf = (index: number) => ((index + 0.5) * WIDTH) / days.length
const yOf = (minutes: number) => FLOOR - (minutes / most) * (FLOOR - PEAK)

/** A smooth line through the days: each stretch leaves and meets its points level, like a swell. */
const swell = (values: ReadonlyArray<number>) =>
  values
    .map((value, index) => {
      const x = xOf(index)
      const y = yOf(value)
      const before = values[index - 1]
      if (before === undefined) return `M0 ${y} L${x} ${y}`
      const middle = (xOf(index - 1) + x) / 2
      return `C${middle} ${yOf(before)} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")
    .concat(` L${WIDTH} ${yOf(values.at(-1) ?? 0)}`)

const focusedLine = swell(days.map((day) => day.sum.focused))
const plannedLine = swell(days.map((day) => day.sum.planned))
const week = weekTotals(WEEK)
const best = bestDay(WEEK)
const categories = weekByCategory(WEEK)

/** Last week as a sheet from the side, with the focused time as one swell. */
export function WeekSheet() {
  const root = useRoot()
  return (
    <Drawer.Root swipeDirection="right">
      <Drawer.Trigger className={s.button}>
        <IconWaveSine size={20} stroke={1.75} aria-hidden="true" />
        <span className={s.weekWord}>Last week</span>
      </Drawer.Trigger>
      <Drawer.Portal container={root}>
        <Drawer.Backdrop className={s.sheetBackdrop} />
        <Drawer.Viewport className={s.sheetPlace}>
          <Drawer.Popup className={s.sheet}>
            <Drawer.Content className={s.sheetContent}>
              <div className={s.sheetHead}>
                <div>
                  <Drawer.Title className={s.sheetTitle}>Last week</Drawer.Title>
                  <p className={s.quiet}>{WEEK_LABEL}</p>
                </div>
                <Drawer.Close className={s.round} aria-label="Close last week">
                  <IconX size={20} stroke={1.75} aria-hidden="true" />
                </Drawer.Close>
              </div>
              <p className={s.lead}>
                You focused {duration(week.focused)} of the {duration(week.planned)} you planned,
                and finished {week.done} of {week.count} tasks. {best.name} ran deepest.
              </p>
              <figure className={s.swell}>
                <svg
                  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                  role="img"
                  aria-label="Focused time across the week, highest on Tuesday and lowest on Sunday. The list below has the figures."
                >
                  <path className={s.swellArea} d={`${focusedLine} V${HEIGHT} H0 Z`} />
                  <path className={s.swellPlan} d={plannedLine} />
                  <path className={s.swellLine} d={focusedLine} />
                  {days.map((day, index) => (
                    <circle
                      key={day.name}
                      className={s.swellDot}
                      cx={xOf(index)}
                      cy={yOf(day.sum.focused)}
                      r={5}
                    />
                  ))}
                </svg>
                <div className={s.swellDays} aria-hidden="true">
                  {days.map((day) => (
                    <span key={day.name}>{day.short}</span>
                  ))}
                </div>
                <figcaption className={s.key}>
                  <span className={s.keyWater} aria-hidden="true" /> Focused
                  <span className={s.keyPlan} aria-hidden="true" /> Planned
                </figcaption>
              </figure>
              <h3 className={s.sheetSub}>Day by day</h3>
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
                  {days.map(({ name, sum }) => (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{hoursMinutes(sum.focused)}</td>
                      <td>{hoursMinutes(sum.planned)}</td>
                      <td>
                        {sum.done} of {sum.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 className={s.sheetSub}>Where the time went</h3>
              <ul className={s.shares}>
                {categories.map((category) => (
                  <li key={category.id} data-category={category.id}>
                    <CategoryIcon category={category.id} />
                    {category.name}
                    <strong>{duration(category.focused)}</strong>
                    <span className={s.quiet}>{percent(category.focused, week.focused)}%</span>
                  </li>
                ))}
              </ul>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
