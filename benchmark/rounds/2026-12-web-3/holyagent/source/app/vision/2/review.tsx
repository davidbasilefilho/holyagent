"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconChartAreaLine, IconX } from "@tabler/icons-react"
import { useState } from "react"
import type { RefObject } from "react"

import { PAST_WEEK, formatDuration, weekTotals, type ReviewDay } from "../../tide/data"
import { areaPath, wavePath, type Point } from "./chart"

import controls from "./controls.module.css"
import styles from "./review.module.css"

interface ReviewProps {
  /** Today's live numbers, for the line under the summary. */
  readonly today: {
    readonly plannedMinutes: number
    readonly focusedMinutes: number
    /** Every task of the day, on the timeline or on the shelf. */
    readonly tasksTotal: number
    readonly tasksDone: number
  }
  readonly container: RefObject<HTMLElement | null>
}

const WIDTH = 700
const HEIGHT = 200
/** The chart tops out at seven hours, with a line every two. */
const Y_MAX = 420
const Y_LINES = [0, 120, 240, 360]

const WEEKDAY_NAMES: Readonly<Record<string, string>> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
}

/** "5:40" for 340 minutes; a compact form for the table. */
function hoursAndMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`
}

function percent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100)
}

function dayName(day: ReviewDay): string {
  return `${WEEKDAY_NAMES[day.weekday] ?? day.weekday} ${day.date}`
}

function yOf(minutes: number): number {
  return HEIGHT - (minutes / Y_MAX) * HEIGHT
}

/** The weekly review: a side sheet on a desktop, a bottom sheet on a phone. */
export function Review({ today, container }: ReviewProps) {
  const totals = weekTotals()
  const [selected, setSelected] = useState<string>(totals.bestDay.weekday)
  const day = PAST_WEEK.find((item) => item.weekday === selected) ?? totals.bestDay
  const dayIndex = PAST_WEEK.indexOf(day)

  const column = WIDTH / PAST_WEEK.length
  const planned: Point[] = PAST_WEEK.map((item, index) => ({
    x: (index + 0.5) * column,
    y: yOf(item.plannedMinutes),
  }))
  const focused: Point[] = PAST_WEEK.map((item, index) => ({
    x: (index + 0.5) * column,
    y: yOf(item.focusedMinutes),
  }))
  // The waves run on past the first and last day, flat, so they reach the edges of the plot.
  const reach = (points: readonly Point[]): Point[] => [
    { x: 0, y: points[0]!.y },
    ...points,
    { x: WIDTH, y: points.at(-1)!.y },
  ]

  const first = PAST_WEEK[0]!
  const last = PAST_WEEK.at(-1)!
  const span = `${dayName(first)} to ${dayName(last)} December`

  return (
    <Dialog.Root>
      <Dialog.Trigger className={controls.button}>
        <IconChartAreaLine size={20} stroke={2} aria-hidden="true" />
        Weekly review
      </Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet}>
          <div className={styles.top}>
            <div className={styles.titles}>
              <Dialog.Title className={styles.title}>Weekly review</Dialog.Title>
              <Dialog.Description className={styles.description}>
                {span}. Time planned against time focused.
              </Dialog.Description>
            </div>
            <Dialog.Close className={controls.button}>
              <IconX size={18} stroke={2} aria-hidden="true" />
              Close
            </Dialog.Close>
          </div>

          <p className={styles.summary}>
            You focused <strong>{formatDuration(totals.focusedMinutes)}</strong> of{" "}
            <strong>{formatDuration(totals.plannedMinutes)}</strong> planned,{" "}
            <strong>{percent(totals.focusedMinutes, totals.plannedMinutes)}%</strong> of the plan,
            and finished <strong>{totals.tasksDone}</strong> of {totals.tasksPlanned} tasks.{" "}
            {WEEKDAY_NAMES[totals.bestDay.weekday]} was the strongest day.
          </p>
          <p className={styles.today}>
            Today so far: {formatDuration(today.focusedMinutes)} focused of{" "}
            {formatDuration(today.plannedMinutes)} planned, {today.tasksDone} of {today.tasksTotal}{" "}
            tasks done.
          </p>

          <figure className={styles.chart}>
            <figcaption className={styles.legend}>
              <span className={styles.key}>
                <span className={styles.swatchPlanned} aria-hidden="true" />
                Planned
              </span>
              <span className={styles.key}>
                <span className={styles.swatchFocused} aria-hidden="true" />
                Focused
              </span>
            </figcaption>
            <div className={styles.plotRow}>
              <div className={styles.yAxis} aria-hidden="true">
                {Y_LINES.map((line) => (
                  <span key={line} style={{ bottom: `${(line / Y_MAX) * 100}%` }}>
                    {line === 0 ? "0" : `${line / 60} h`}
                  </span>
                ))}
              </div>
              <div className={styles.plot}>
                <svg
                  className={styles.svg}
                  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`Area chart, ${span}. Planned time is an outline and focused time is a filled wave across the seven days. The table below lists every value.`}
                  focusable="false"
                >
                  {Y_LINES.map((line) => (
                    <line
                      key={line}
                      className={styles.grid}
                      x1={0}
                      x2={WIDTH}
                      y1={yOf(line)}
                      y2={yOf(line)}
                    />
                  ))}
                  <path className={styles.focusedArea} d={areaPath(reach(focused), HEIGHT)} />
                  <path className={styles.focusedLine} d={wavePath(reach(focused))} />
                  <path className={styles.plannedLine} d={wavePath(reach(planned))} />
                </svg>
                <span
                  className={styles.guide}
                  style={{ left: `${((dayIndex + 0.5) / PAST_WEEK.length) * 100}%` }}
                />
                <span
                  className={styles.dot}
                  data-kind="planned"
                  style={{
                    left: `${((dayIndex + 0.5) / PAST_WEEK.length) * 100}%`,
                    top: `${(yOf(day.plannedMinutes) / HEIGHT) * 100}%`,
                  }}
                />
                <span
                  className={styles.dot}
                  data-kind="focused"
                  style={{
                    left: `${((dayIndex + 0.5) / PAST_WEEK.length) * 100}%`,
                    top: `${(yOf(day.focusedMinutes) / HEIGHT) * 100}%`,
                  }}
                />
              </div>
            </div>
            <ToggleGroup
              className={styles.days}
              aria-label="Choose a day to read"
              value={[selected]}
              onValueChange={(value) => {
                if (value[0]) setSelected(value[0])
              }}
            >
              {PAST_WEEK.map((item) => (
                <Toggle key={item.weekday} value={item.weekday} className={styles.day}>
                  <span>{item.weekday}</span>
                  <span className={styles.date}>{item.date}</span>
                </Toggle>
              ))}
            </ToggleGroup>
            <p className={styles.readout} aria-live="polite">
              <strong>{dayName(day)}.</strong> {formatDuration(day.focusedMinutes)} focused of{" "}
              {formatDuration(day.plannedMinutes)} planned (
              {percent(day.focusedMinutes, day.plannedMinutes)}%), {day.tasksDone} of{" "}
              {day.tasksPlanned} tasks done. {day.note}
            </p>
          </figure>

          <h3 className={styles.tableTitle}>Day by day</h3>
          <section
            className={styles.tableWrap}
            aria-label="Day by day table, scrolls sideways when narrow"
            // A scrolling region must be reachable by keyboard, or its far end cannot be read.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <table className={styles.table}>
              <caption className={controls.srOnly}>
                Planned and focused time for each day, in hours and minutes
              </caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Planned</th>
                  <th scope="col">Focused</th>
                  <th scope="col">Tasks done</th>
                  <th scope="col">Against plan</th>
                </tr>
              </thead>
              <tbody>
                {PAST_WEEK.map((item) => {
                  const best = item === totals.bestDay
                  const short = item.plannedMinutes - item.focusedMinutes
                  return (
                    <tr key={item.weekday} data-selected={item === day || undefined}>
                      <th scope="row">
                        {item.weekday} {item.date}
                        {best ? <span className={styles.best}>Best day</span> : null}
                      </th>
                      <td>{hoursAndMinutes(item.plannedMinutes)}</td>
                      <td>{hoursAndMinutes(item.focusedMinutes)}</td>
                      <td>
                        {item.tasksDone} of {item.tasksPlanned}
                      </td>
                      <td>
                        {percent(item.focusedMinutes, item.plannedMinutes)}%
                        <span className={styles.delta}>
                          {short > 0 ? `${short} min short` : "on plan"}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Week</th>
                  <td>{hoursAndMinutes(totals.plannedMinutes)}</td>
                  <td>{hoursAndMinutes(totals.focusedMinutes)}</td>
                  <td>
                    {totals.tasksDone} of {totals.tasksPlanned}
                  </td>
                  <td>
                    {percent(totals.focusedMinutes, totals.plannedMinutes)}%
                    <span className={styles.delta}>
                      {totals.plannedMinutes - totals.focusedMinutes} min short
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
