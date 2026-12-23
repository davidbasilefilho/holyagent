"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconX } from "@tabler/icons-react"
import { useState } from "react"

import { WEEK_CATEGORIES, WEEK_RANGE, WEEK_SUM, WEEK_TOTALS } from "@/lib/tide/example"
import { cx, Hidden } from "@/lib/tide/parts"
import { clock, length, percent, share } from "@/lib/tide/plan"

import { Tint } from "./river"

import styles from "./week-sheet.module.css"

const WIDTH = 700
const HEIGHT = 200
const TOP_HOURS = 8
const x = (index: number) => ((index + 0.5) / WEEK_TOTALS.length) * WIDTH
const y = (minutes: number) => HEIGHT - (minutes / 60 / TOP_HOURS) * HEIGHT

/** A smooth line through the days that never swings past a value: level at each peak and dip. */
const swell = (values: ReadonlyArray<number>) => {
  const points = values.map((value, index) => ({ x: x(index), y: y(value) }))
  const step = WIDTH / values.length
  const slope = points.map((point, index) => {
    const before = points[index - 1]
    const after = points[index + 1]
    if (before === undefined || after === undefined) return 0
    const rise = point.y - before.y
    const next = after.y - point.y
    return rise * next <= 0 ? 0 : (2 * rise * next) / (rise + next) / step
  })
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curves = points.slice(1).map((point, index) => {
    const from = points[index] ?? first
    const third = step / 3
    return `C${from.x + third} ${from.y + (slope[index] ?? 0) * third} ${point.x - third} ${point.y - (slope[index + 1] ?? 0) * third} ${point.x} ${point.y}`
  })
  return `M0 ${first.y} L${first.x} ${first.y} ${curves.join(" ")} L${WIDTH} ${last.y}`
}

const FOCUSED = swell(WEEK_TOTALS.map((day) => day.focused))
const PLANNED = swell(WEEK_TOTALS.map((day) => day.planned))

interface WeekSheetProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** The class that carries the vision's colours and type out of the page. */
  readonly theme: string
}

/** The past week as a sheet over the page, with the focused time as one swell. */
export function WeekSheet({ open, onOpenChange, theme }: WeekSheetProps) {
  const [day, setDay] = useState(3)
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(theme, styles.backdrop)} />
        <Dialog.Popup className={cx(theme, styles.sheet)}>
          <div className={styles.head}>
            <Dialog.Title className={styles.title}>
              {WEEK_RANGE.first} to {WEEK_RANGE.last} {WEEK_RANGE.month}
            </Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <IconX aria-hidden="true" size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.summary}>
            You focused for <strong>{length(WEEK_SUM.focused)}</strong> of the{" "}
            {length(WEEK_SUM.planned)} you planned, and finished{" "}
            <strong>
              {WEEK_SUM.done} of {WEEK_SUM.count} tasks
            </strong>
            .
          </Dialog.Description>

          <Tabs.Root value={day} onValueChange={(value: number) => setDay(value)}>
            <div className={styles.chart}>
              <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                className={styles.swell}
              >
                {[2, 4, 6].map((hours) => (
                  <line
                    key={hours}
                    x1={0}
                    x2={WIDTH}
                    y1={y(hours * 60)}
                    y2={y(hours * 60)}
                    className={styles.level}
                  />
                ))}
                <g className={styles.rise}>
                  <path d={`${FOCUSED} V${HEIGHT} H0 Z`} className={styles.area} />
                  <path d={FOCUSED} className={styles.crest} />
                </g>
                <path d={PLANNED} className={styles.plan} />
              </svg>
              {[2, 4, 6].map((hours) => (
                <span
                  key={hours}
                  aria-hidden="true"
                  className={styles.level}
                  style={{ top: `${(y(hours * 60) / HEIGHT) * 100}%` }}
                >
                  {hours} h
                </span>
              ))}
              <Tabs.List className={styles.days} aria-label="Days of the week">
                {WEEK_TOTALS.map((entry, index) => (
                  <Tabs.Tab key={entry.day} value={index} className={styles.day}>
                    <span
                      aria-hidden="true"
                      className={styles.point}
                      style={{ top: `calc(var(--chart) * ${y(entry.focused) / HEIGHT})` }}
                    />
                    <span className={styles.name}>{entry.short}</span>
                    <Hidden>, {length(entry.focused)} focused</Hidden>
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </div>
            <p className={styles.key} aria-hidden="true">
              <span className={styles.keyfocused} /> Focused
              <span className={styles.keyplanned} /> Planned
            </p>
            {WEEK_TOTALS.map((entry, index) => (
              <Tabs.Panel key={entry.day} value={index} className={styles.panel}>
                <h3>
                  {entry.weekday} {entry.day}
                </h3>
                <p>
                  {length(entry.focused)} focused of {length(entry.planned)},{" "}
                  {percent(share(entry))}. {entry.done} of {entry.count} tasks done.
                </p>
                <ul>
                  {entry.tasks.map((task) => (
                    <li key={task.start} data-done={task.done ? "" : undefined}>
                      <Tint category={task.category} />
                      <span className={styles.task}>{task.title}</span>
                      {task.done ? (
                        <span className={styles.check}>
                          <IconCheck aria-hidden="true" size={18} />
                          <Hidden>Done</Hidden>
                        </span>
                      ) : (
                        <span className={styles.open}>Not done</span>
                      )}
                      <span className={styles.time}>{clock(task.start)}</span>
                      <span className={styles.time}>
                        {task.focused} of {task.planned} min
                      </span>
                    </li>
                  ))}
                </ul>
              </Tabs.Panel>
            ))}
          </Tabs.Root>

          <h3 className={styles.where}>Where the focus went</h3>
          <ul className={styles.categories}>
            {WEEK_CATEGORIES.map((entry) => (
              <li key={entry.id}>
                <Tint category={entry.id} />
                <span>{entry.name}</span>
                <span aria-hidden="true" className={styles.channel}>
                  <span
                    data-category={entry.id}
                    style={{ width: percent(entry.focused / WEEK_SUM.focused) }}
                  />
                </span>
                <span className={styles.time}>{length(entry.focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
