"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import { BEST_DAY, WEEK, WEEK_CATEGORIES, WEEK_TOTAL } from "../../tide/example"
import { CATEGORY_NAMES, duration } from "../../tide/model"
import { lastWeekRange, useToday } from "../../tide/time"
import { CATEGORY_ICONS, cx } from "../../tide/ui"

import styles from "./week-sheet.module.css"

const WIDTH = 700
const HEIGHT = 200
const HIGHEST = Math.max(...WEEK.map((day) => day.planned)) * 1.08
const COLUMN = WIDTH / WEEK.length

const level = (minutes: number) => HEIGHT - (minutes / HIGHEST) * HEIGHT

/** A smooth line through one value for each day, flat out to both edges. */
const swell = (values: ReadonlyArray<number>) => {
  const points = values.map((value, index) => [COLUMN * (index + 0.5), level(value)] as const)
  const [first = [0, 0], ...rest] = points
  const last = points.at(-1) ?? first
  let [x, y] = first
  const curves = rest.map(([nextX, nextY]) => {
    const middle = (x + nextX) / 2
    const curve = `C${middle} ${y} ${middle} ${nextY} ${nextX} ${nextY}`
    x = nextX
    y = nextY
    return curve
  })
  return `M0 ${first[1]}L${first[0]} ${first[1]}${curves.join("")}L${WIDTH} ${last[1]}`
}

const FOCUSED = swell(WEEK.map((day) => day.focused))
const PLANNED = swell(WEEK.map((day) => day.planned))

/** The weekly review, a sheet that slides in over the river. */
export function WeekSheet({
  theme,
  open,
  onOpenChange,
}: {
  readonly theme: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const today = useToday()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(theme, styles.veil)} />
        <Dialog.Popup className={cx(theme, styles.sheet)}>
          <header>
            <Dialog.Title>Last week</Dialog.Title>
            <p>{lastWeekRange(today)}</p>
            <Dialog.Close aria-label="Close last week">
              <IconX aria-hidden="true" size={22} stroke={1.75} />
            </Dialog.Close>
          </header>
          <Dialog.Description className={styles.lead}>
            {duration(WEEK_TOTAL.focused)} focused of {duration(WEEK_TOTAL.planned)} planned, and{" "}
            {WEEK_TOTAL.done} of {WEEK_TOTAL.count} tasks done. {BEST_DAY.name} was the high tide.
          </Dialog.Description>
          <figure className={styles.chart} aria-hidden="true">
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
              <path className={styles.area} d={`${FOCUSED}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`} />
              <path className={styles.planned} d={PLANNED} />
            </svg>
            <ol>
              {WEEK.map((day) => (
                <li key={day.name}>{day.short}</li>
              ))}
            </ol>
            <figcaption>
              <span data-kind="focused">Focused</span>
              <span data-kind="planned">Planned</span>
            </figcaption>
          </figure>
          <table>
            <caption>Each day of the week</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Tasks done</th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map((day) => (
                <tr key={day.name}>
                  <th scope="row">{day.name}</th>
                  <td>{duration(day.focused)}</td>
                  <td>{duration(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Where the focus went</h3>
          <ul>
            {WEEK_CATEGORIES.map(({ category, focused }) => {
              const Icon = CATEGORY_ICONS[category]
              return (
                <li key={category} data-category={category}>
                  <Icon aria-hidden="true" size={20} stroke={1.75} />
                  {CATEGORY_NAMES[category]}
                  <b>{duration(focused)}</b>
                </li>
              )
            })}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
