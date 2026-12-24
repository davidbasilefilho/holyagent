"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../../components/category-icon"
import { Unseen } from "../../../components/parts"
import { CATEGORY_NAMES } from "../../../lib/example-data"
import {
  byCategory,
  type Planner,
  type PlannerState,
  totalsOf,
  useWeek,
} from "../../../lib/planner"
import { clock, dateParts, duration } from "../../../lib/time"

import styles from "./river.module.css"

const WIDTH = 700
const HEIGHT = 240

/** A line that rolls from day to day like a swell: level at every crest and trough. */
const roll = (values: ReadonlyArray<number>, most: number) => {
  const points = values.map((value, index) => ({
    x: ((index + 0.5) / values.length) * WIDTH,
    y: HEIGHT - (value / most) * (HEIGHT - 20),
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curves = points.slice(1).map((point, index) => {
    const before = points[index] ?? point
    const middle = (before.x + point.x) / 2
    return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
  })
  return `M0,${first.y} L${first.x},${first.y} ${curves.join(" ")} L${WIDTH},${last.y}`
}

function Review({ planner, state }: { readonly planner: Planner; readonly state: PlannerState }) {
  const week = useWeek(planner, state)
  const days = week.map((day) => ({ ...day, ...totalsOf(day.tasks), name: dateParts(day.date) }))
  const [chosen, setChosen] = useState(3)
  const day = days[chosen] ?? days[0]
  const most = Math.max(...days.map(({ planned }) => planned), 60)
  const sum = totalsOf(week.flatMap(({ tasks }) => tasks))
  const focused = roll(
    days.map((one) => one.focused),
    most,
  )
  const planned = roll(
    days.map((one) => one.planned),
    most,
  )
  if (day === undefined) return null
  return (
    <>
      <p className={styles.lede}>
        {duration(Math.floor(sum.focused))} focused of {duration(sum.planned)} planned, and{" "}
        {sum.done} of {sum.count} tasks done.
      </p>

      <div className={styles.swell}>
        <div className={styles.sea} aria-hidden="true">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
            <path className={styles.area} d={`${focused} V${HEIGHT} H0 Z`} />
            <path className={styles.crest} d={focused} />
            <path className={styles.plan} d={planned} />
          </svg>
          <span
            className={styles.float}
            style={{
              left: `${((chosen + 0.5) / days.length) * 100}%`,
              bottom: `${(day.focused / most) * ((HEIGHT - 20) / HEIGHT) * 100}%`,
            }}
          />
        </div>
        <ToggleGroup
          aria-label="Day of the week"
          className={styles.days}
          value={[String(chosen)]}
          onValueChange={([next]) => {
            if (next !== undefined) setChosen(Number(next))
          }}
        >
          {days.map((one, index) => (
            <Toggle key={one.date.getTime()} value={String(index)}>
              {one.today ? "Today" : one.name.weekdayShort}
              <Unseen>
                , {duration(Math.floor(one.focused))} focused of {duration(one.planned)}
              </Unseen>
            </Toggle>
          ))}
        </ToggleGroup>
        <ul className={styles.key}>
          <li>
            <span className={styles.keyWater} aria-hidden="true" /> Focused
          </li>
          <li>
            <span className={styles.keyPlan} aria-hidden="true" /> Planned
          </li>
        </ul>
      </div>

      <section aria-labelledby="chosen-day" className={styles.chosen}>
        <h3 id="chosen-day">
          {day.today ? "Today" : day.name.weekday}, {day.name.day} {day.name.month}
        </h3>
        <p>
          {duration(Math.floor(day.focused))} focused of {duration(day.planned)} planned, {day.done}{" "}
          of {day.count} done
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={`${task.start}-${task.title}`}>
              <span className={styles.token} data-category={task.category}>
                <CategoryIcon category={task.category} size={16} />
              </span>
              <span>
                {task.title}
                <Unseen>{task.done ? ", done" : ", not done"}</Unseen>
              </span>
              {task.done ? (
                <IconCheck aria-hidden="true" size={18} className={styles.tickMark} />
              ) : (
                <span />
              )}
              <span className={styles.when}>{clock(task.start)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="kinds" className={styles.chosen}>
        <h3 id="kinds">Where the water went</h3>
        <ul>
          {byCategory(week).map(({ category, minutes }) => (
            <li key={category}>
              <span className={styles.token} data-category={category}>
                <CategoryIcon category={category} size={16} />
              </span>
              <span>{CATEGORY_NAMES[category]}</span>
              <span />
              <span className={styles.when}>{duration(Math.floor(minutes))}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** The week, on a sheet that slides in over the page. */
export function WeekSheet({
  planner,
  state,
  open,
  onOpenChange,
  theme,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly theme: string
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${styles.veil}`} />
        <Dialog.Popup className={`${theme} ${styles.sheet}`}>
          <header>
            <Dialog.Title>The past week</Dialog.Title>
            <Dialog.Close className={styles.round} aria-label="Close the week">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </header>
          <Review planner={planner} state={state} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
