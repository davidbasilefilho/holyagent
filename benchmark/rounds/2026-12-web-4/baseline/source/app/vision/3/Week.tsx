"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useState, type CSSProperties } from "react"

import {
  DAY_MINUTES,
  type ReviewDay,
  type ReviewTask,
  type ReviewTotals,
} from "../../../lib/tide/data"
import { clock24, durationLong, durationShort, monthDay } from "../../../lib/tide/format"
import { Figure } from "./Figure"
import { WAKE_END, WAKE_START, angleOf, polar, ringEdge, sectorPath, type Band } from "./geometry"
import styles from "./dial.module.css"

const SMALL_DAY: Band = { outer: 90, inner: 58 }
const SMALL_NIGHT: Band = { outer: 87, inner: 67 }
const SMALL = { day: SMALL_DAY, night: SMALL_NIGHT }

function smallSpan(start: number, end: number, inset: number): string {
  const a0 = angleOf(Math.max(0, start))
  const a1 = angleOf(Math.min(DAY_MINUTES, end))
  const trim = Math.min(0.6, (a1 - a0) / 4)
  return sectorPath(a0 + trim, a1 - trim, { ...SMALL, inset })
}

const NIGHT_START = angleOf(WAKE_END)
const NIGHT_PATH = sectorPath(NIGHT_START, angleOf(WAKE_START) + 360, SMALL)
const OUTER_EDGE = ringEdge("outer", SMALL)
/** Ticks at 06, 12 and 18, just outside the ring, so each small face can be read. */
const SMALL_TICKS = [6, 12, 18].map((hour) => {
  const angle = angleOf(hour * 60)
  return [...polar(SMALL_DAY.outer + 3, angle), ...polar(SMALL_DAY.outer + 8, angle)] as const
})
const INNER_EDGE = ringEdge("inner", SMALL)

/** The still face of a small dial. */
function SmallFace() {
  return (
    <svg className={styles.smallLayer} viewBox="-100 -100 200 200" aria-hidden="true">
      <circle className={styles.disc} r={99} />
      <path className={styles.track} d={sectorPath(angleOf(0), angleOf(DAY_MINUTES), SMALL)} />
      <path className={styles.recess} d={NIGHT_PATH} />
      <path className={styles.smallEdge} d={OUTER_EDGE} />
      <path className={styles.smallEdge} d={INNER_EDGE} />
      {SMALL_TICKS.map(([x1, y1, x2, y2], index) => (
        <line key={index} className={styles.smallTick} x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
    </svg>
  )
}

function taskOutline(task: ReviewTask) {
  return (
    <path
      key={`p-${task.id}`}
      className={task.status === "cancelled" ? styles.plannedCancelled : styles.planned}
      d={smallSpan(task.start, task.start + task.duration, 1)}
    />
  )
}

function taskFocus(task: ReviewTask) {
  if (task.focused <= 0 || task.actualStart === null) return null
  return (
    <path
      key={`f-${task.id}`}
      className={styles.focusedShade}
      d={smallSpan(task.actualStart, task.actualStart + task.focused, 4.5)}
    />
  )
}

/** A past day as a small dial: planned arcs in outline, focused time in solid shade. */
function SmallDial({ day, index }: { readonly day: ReviewDay; readonly index: number }) {
  return (
    <span className={styles.smallDial}>
      <SmallFace />
      <svg
        className={`${styles.smallLayer} ${styles.wind}`}
        style={{ "--delay": `${200 + index * 150}ms` } as CSSProperties}
        viewBox="-100 -100 200 200"
        aria-hidden="true"
      >
        {day.tasks.map(taskOutline)}
        {day.tasks.map(taskFocus)}
      </svg>
    </span>
  )
}

function statusText(task: ReviewTask): string {
  if (task.status === "cancelled") return "never started"
  if (task.status === "delayed" && task.actualStart !== null) {
    return `started ${durationShort(task.actualStart - task.start)} late`
  }
  return "on time"
}

/** The week: its totals, seven small dials in a row, and the chosen day in detail. */
export function Week({
  week,
  totals,
}: {
  readonly week: readonly ReviewDay[]
  readonly totals: ReviewTotals | null
}) {
  const [chosen, setChosen] = useState<string | null>(null)
  const last = week.at(-1)
  const value = chosen ?? last?.key ?? null
  const focusShare = totals && totals.planned > 0 ? Math.round((totals.focused / totals.planned) * 100) : 0

  return (
    <div className={styles.week}>
      <h2 className="sr-only">The past week</h2>
      <dl className={styles.totals}>
        <div className={styles.total}>
          <dt>focused</dt>
          <dd>{totals ? <Figure minutes={totals.focused} className={styles.totalFigure} /> : "\u00a0"}</dd>
        </div>
        <div className={styles.total}>
          <dt>planned</dt>
          <dd>{totals ? <Figure minutes={totals.planned} className={styles.totalFigure} /> : "\u00a0"}</dd>
        </div>
        <div className={styles.total}>
          <dt>tasks done</dt>
          <dd>
            {totals ? (
              <span className={`${styles.figure} ${styles.totalFigure}`}>
                {totals.done}
                <span className={styles.unit}> of </span>
                {totals.total}
              </span>
            ) : (
              "\u00a0"
            )}
          </dd>
        </div>
        <div className={styles.total}>
          <dt>of the plan focused</dt>
          <dd>
            {totals ? (
              <span className={`${styles.figure} ${styles.totalFigure}`}>
                {focusShare}
                <span className={styles.unit}>%</span>
              </span>
            ) : (
              "\u00a0"
            )}
          </dd>
        </div>
      </dl>
      {totals ? (
        <p className={styles.weekLine}>
          {totals.onTime} started on time, {totals.delayed} late and {totals.cancelled} never
          started. The fullest day was {totals.bestDay.weekday.toLowerCase()}.
        </p>
      ) : (
        <p className={styles.weekLine}>&nbsp;</p>
      )}

      {value !== null ? (
        <Tabs.Root value={value} onValueChange={(next) => setChosen(String(next))}>
          <Tabs.List className={styles.dayRow} aria-label="Days of the past week">
            {week.map((day, index) => (
              <Tabs.Tab
                key={day.key}
                value={day.key}
                className={styles.dayTab}
                aria-label={`${day.weekday} ${monthDay(day.date)}: ${durationLong(day.focused)} focused of ${durationLong(day.planned)} planned, ${day.done} of ${day.total} done`}
              >
                <span className={styles.dayName}>
                  {day.short.toLowerCase()} <span className={styles.dayDate}>{day.date.getDate()}</span>
                </span>
                <SmallDial day={day} index={index} />
                <Figure minutes={day.focused} className={styles.dayFigure} />
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <p className={styles.legend} aria-hidden="true">
            <svg viewBox="0 0 28 10" className={styles.legendMark}>
              <rect x={1} y={1} width={26} height={8} className={styles.planned} />
            </svg>
            planned
            <svg viewBox="0 0 28 10" className={styles.legendMark}>
              <rect x={1} y={1} width={26} height={8} className={styles.focusedShade} />
            </svg>
            focused
            <svg viewBox="0 0 28 10" className={styles.legendMark}>
              <rect x={1} y={1} width={26} height={8} className={styles.plannedCancelled} />
            </svg>
            never started
          </p>
          {week.map((day) => (
            <Tabs.Panel key={day.key} value={day.key} className={styles.dayPanel}>
              <DayDetail day={day} />
            </Tabs.Panel>
          ))}
        </Tabs.Root>
      ) : (
        <div className={styles.dayRow} />
      )}
    </div>
  )
}

function DayDetail({ day }: { readonly day: ReviewDay }) {
  return (
    <>
      <div className={styles.dayHead}>
        <h3 className={styles.dayTitle}>
          {day.weekday.toLowerCase()}, {monthDay(day.date).toLowerCase()}
        </h3>
        <p className={styles.dayNote}>{day.note}</p>
      </div>
      <table className={styles.dayTable}>
        <thead>
          <tr>
            <th scope="col">planned</th>
            <th scope="col">task</th>
            <th scope="col">focused</th>
            <th scope="col">how it went</th>
          </tr>
        </thead>
        <tbody>
          {day.tasks.map((task) => (
            <tr key={task.id} data-status={task.status}>
              <td className={styles.cellTime}>{clock24(task.start)}</td>
              <td className={styles.cellTitle}>
                {task.title}
                {task.done ? null : <span className={styles.notDone}> not done</span>}
                <span className={styles.statusInline} aria-hidden="true">
                  {statusText(task)}
                </span>
              </td>
              <td className={styles.cellFocus}>
                <Figure minutes={task.focused} />
                <span className={styles.unit}> of </span>
                <Figure minutes={task.duration} />
              </td>
              <td className={styles.cellStatus}>{statusText(task)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
