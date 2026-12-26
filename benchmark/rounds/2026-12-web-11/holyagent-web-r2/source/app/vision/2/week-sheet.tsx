"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { WEEK, WEEK_BY_CATEGORY, WEEK_TOTALS, totalsOf } from "../../tide/data"
import { CategoryIcon } from "../../tide/parts"
import { type DateParts, length, rangeName } from "../../tide/time"

import css from "./river.module.css"

const WIDTH = 700
const HEIGHT = 200
/** The height the chart is drawn at, as in the style sheet. */
const CHART_PX = 190
const DAYS = WEEK.map((day) => totalsOf(day.tasks))
const HIGHEST = Math.max(...DAYS.map((day) => Math.max(day.planned, day.focused))) * 1.12

const yOf = (minutes: number) => HEIGHT - (minutes / HIGHEST) * HEIGHT

/** A smooth line through the seven days, carried past the first and the last to the edges. */
const swell = (values: ReadonlyArray<number>) => {
  const ends = [(values[0] ?? 0) * 0.75, ...values, (values.at(-1) ?? 0) * 0.75]
  const points = ends.map((value, index) => ({
    x: index === 0 ? 0 : index === ends.length - 1 ? WIDTH : (index - 0.5) * (WIDTH / 7),
    y: yOf(value),
  }))
  return points
    .map((point, index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${point.x},${point.y}`
      const middle = (before.x + point.x) / 2
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join("")
}

const FOCUSED = swell(DAYS.map((day) => day.focused))
const PLANNED = swell(DAYS.map((day) => day.planned))

/** Last week as a sheet over the page: a swell of focused time, and each day under its crest. */
export function WeekSheet({
  open,
  onOpenChange,
  theme,
  days,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly theme: string
  readonly days: ReadonlyArray<DateParts>
}) {
  const [chosen, setChosen] = useState(2)
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop data-part="backdrop" />
        <Dialog.Popup className={css["sheet"]}>
          <div className={css["sheetHead"]}>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close className={css["close"]} aria-label="Close last week">
              <IconX size={22} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={css["lead"]}>
            From {rangeName(days)} you focused for {length(WEEK_TOTALS.focused)} of the{" "}
            {length(WEEK_TOTALS.planned)} you planned, and finished {WEEK_TOTALS.done} of{" "}
            {WEEK_TOTALS.count} tasks.
          </Dialog.Description>
          <Tabs.Root value={chosen} onValueChange={(value: number) => setChosen(value)}>
            <div className={css["chart"]}>
              <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                <path className={css["area"]} d={`${FOCUSED}V${HEIGHT}H0Z`} />
                <path className={css["crest"]} d={FOCUSED} />
                <path className={css["plannedLine"]} d={PLANNED} />
              </svg>
              <Tabs.List className={css["days"]} aria-label="Days of last week">
                {WEEK.map((day, index) => {
                  const totals = DAYS[index]
                  return (
                    <Tabs.Tab key={day.name} value={index}>
                      <span
                        className={css["buoy"]}
                        style={{
                          translate: `0 ${(yOf(totals?.focused ?? 0) / HEIGHT - 1) * CHART_PX}px`,
                        }}
                        aria-hidden="true"
                      />
                      <span className={css["dayName"]}>
                        {day.name.slice(0, 3)}
                        <span className="sr-only">{day.name.slice(3)}</span>
                      </span>
                      <span className={css["dayValue"]}>
                        {((totals?.focused ?? 0) / 60).toFixed(1)} h
                      </span>
                    </Tabs.Tab>
                  )
                })}
              </Tabs.List>
            </div>
            <p className={css["legend"]}>
              <span data-line="focused" aria-hidden="true" /> Focused
              <span data-line="planned" aria-hidden="true" /> Planned
            </p>
            {WEEK.map((day, index) => {
              const totals = DAYS[index]
              return (
                <Tabs.Panel key={day.name} value={index} className={css["dayPanel"]}>
                  <h3>
                    {day.name}, {days[index]?.day} {days[index]?.month}
                  </h3>
                  <p>
                    {length(totals?.focused ?? 0)} of {length(totals?.planned ?? 0)} focused,{" "}
                    {totals?.done} of {totals?.count} done
                  </p>
                  <ul>
                    {day.tasks.map((task) => (
                      <li key={task.title} data-done={task.done || undefined}>
                        <CategoryIcon category={task.category} />
                        <span>{task.title}</span>
                        <span className={css["taskTime"]}>
                          {length(task.focused)} of {length(task.planned)}
                        </span>
                        {task.done ? (
                          <IconCheck size={18} stroke={2.25} aria-label="Done" />
                        ) : (
                          <span className={css["open"]}>Left open</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Tabs.Panel>
              )
            })}
          </Tabs.Root>
          <h3 className={css["whereTitle"]}>Where the time went</h3>
          <ul className={css["where"]}>
            {WEEK_BY_CATEGORY.map((category) => (
              <li key={category.id} data-category={category.id}>
                <CategoryIcon category={category.id} />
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
