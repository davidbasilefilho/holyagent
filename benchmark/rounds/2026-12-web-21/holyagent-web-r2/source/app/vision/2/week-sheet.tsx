"use client"

import { Dialog } from "@base-ui/react/dialog"
import { IconX } from "@tabler/icons-react"

import type { Styles } from "../../planner/parts"
import { usePlanner, useWeek } from "../../planner/planner"
import { formatDuration, formatHours, shortWeekday, weekday } from "../../planner/time"

const WIDTH = 700
const HEIGHT = 200

interface Point {
  readonly x: number
  readonly y: number
}

/** A smooth line through the points that never swings past a point, so no peak is invented. */
const swell = (points: ReadonlyArray<Point>) =>
  points
    .map((point, index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${point.x},${point.y}`
      const middle = (before.x + point.x) / 2
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join(" ")

/** The weekly review: a sheet from the side, with the week's focus as one swell. */
export function WeekSheet({
  styles,
  open,
  onClose,
}: {
  readonly styles: Styles
  readonly open: boolean
  readonly onClose: () => void
}) {
  const { root } = usePlanner()
  const week = useWeek()
  const highest = Math.max(...week.map(({ planned, focused }) => Math.max(planned, focused)), 60)
  const pointsOf = (key: "planned" | "focused") =>
    week.map((day, index) => ({
      x: ((index + 0.5) / week.length) * WIDTH,
      y: HEIGHT - (day[key] / highest) * (HEIGHT - 32),
    }))
  /** Carries the line on to both sides of the sheet at the height of the first and last day. */
  const across = (points: ReadonlyArray<Point>) => [
    { x: 0, y: points[0]?.y ?? HEIGHT },
    ...points,
    { x: WIDTH, y: points.at(-1)?.y ?? HEIGHT },
  ]
  const focused = pointsOf("focused")
  const line = swell(across(focused))
  const total = (of: (day: (typeof week)[number]) => number) =>
    week.reduce((sum, day) => sum + of(day), 0)
  const best = week.toSorted((a, b) => b.focused - a.focused)[0]

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup className={styles["sheet"]}>
          <header className={styles["sheetHead"]}>
            <Dialog.Title>The past seven days</Dialog.Title>
            <Dialog.Close className={styles["round"]} aria-label="Close the week">
              <IconX size={20} stroke={1.75} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <p className={styles["sheetLead"]}>
            <strong>{formatDuration(total((day) => day.focused))}</strong> focused of{" "}
            {formatDuration(total((day) => day.planned))} planned, with {total((day) => day.done)}{" "}
            of {total((day) => day.tasks.length)} tasks done.
            {best !== undefined &&
              ` ${best.today ? "Today" : weekday(best.date)} ran deepest, at ${formatDuration(best.focused)}.`}
          </p>

          <div className={styles["swell"]} aria-hidden="true">
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
              <path className={styles["swellArea"]} d={`${line} V${HEIGHT} H0 Z`} />
              <path className={styles["swellLine"]} d={line} />
              <path className={styles["planLine"]} d={swell(across(pointsOf("planned")))} />
            </svg>
            {week.map((day, index) => (
              <span
                key={day.date.getTime()}
                className={styles["swellDay"]}
                style={{
                  left: `${((focused[index]?.x ?? 0) / WIDTH) * 100}%`,
                  top: `${((focused[index]?.y ?? 0) / HEIGHT) * 100}%`,
                }}
              >
                {formatHours(day.focused)}
              </span>
            ))}
          </div>
          <div className={styles["swellDays"]} aria-hidden="true">
            {week.map((day) => (
              <span key={day.date.getTime()}>{day.today ? "Today" : shortWeekday(day.date)}</span>
            ))}
          </div>
          <p className={styles["swellKey"]} aria-hidden="true">
            <span data-key="focused" /> Focused
            <span data-key="planned" /> Planned
          </p>

          <table className={styles["table"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((day) => (
                <tr key={day.date.getTime()} data-today={day.today || undefined}>
                  <th scope="row">
                    {day.today ? "Today" : weekday(day.date)} {day.date.getDate()}
                  </th>
                  <td>{formatDuration(day.focused)}</td>
                  <td>{formatDuration(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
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
