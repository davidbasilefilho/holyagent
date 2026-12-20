"use client"

import { PAST_WEEK, type PastDay, type TaskKind } from "../../tide/data"
import { numberWords, summarizeWeek } from "../../tide/time"
import { vars } from "./Block"
import { TILE_COUNT, capitalize, segments, tileAt, tileCount } from "./tiles"
import { Legend } from "./Tray"

import styles from "./mosaic.module.css"

type Cell = { readonly kind: TaskKind; readonly state: "solid" | "hatch" } | null

interface DayMosaic {
  readonly day: PastDay
  readonly cells: readonly Cell[]
  readonly planned: number
  readonly focused: number
  readonly done: number
}

/** A past day as tiles: focused quarter-hours solid, planned but unfocused ones hatched. */
function dayMosaic(day: PastDay): DayMosaic {
  const cells: Cell[] = Array.from({ length: TILE_COUNT }, () => null)
  let planned = 0
  let focused = 0
  for (const task of day.tasks) {
    const count = tileCount(task.minutes)
    const solid = Math.min(count, Math.round(task.focused / 15))
    planned += count
    focused += solid
    for (const seg of segments(tileAt(task.start), count)) {
      for (let i = 0; i < seg.span; i += 1) {
        const index = seg.row * 4 + seg.col + i
        cells[index] = { kind: task.kind, state: seg.offset + i < solid ? "solid" : "hatch" }
      }
    }
  }
  return { day, cells, planned, focused, done: day.tasks.filter((task) => task.done).length }
}

const WEEK = PAST_WEEK.map(dayMosaic)
const SUMMARY = summarizeWeek(PAST_WEEK)
const PLANNED = WEEK.reduce((sum, day) => sum + day.planned, 0)
const FOCUSED = WEEK.reduce((sum, day) => sum + day.focused, 0)

/** The past week as one mosaic: seven day grids side by side, each with its tally beneath. */
export function WeekReview() {
  const best = PAST_WEEK[SUMMARY.bestDay]?.weekday ?? ""
  const weakest = PAST_WEEK[SUMMARY.weakestDay]?.weekday ?? ""
  return (
    <section className={styles.review} aria-labelledby="mosaic-week-heading">
      <div className={styles.reviewHead}>
        <div>
          <h2 id="mosaic-week-heading" className={styles.reviewTitle}>
            Last week
          </h2>
          <p className={styles.reviewLede}>
            {capitalize(numberWords(FOCUSED))} of {numberWords(PLANNED)} planned tiles focused, and{" "}
            {numberWords(SUMMARY.tasksDone)} of {numberWords(SUMMARY.tasksPlanned)} tasks done.{" "}
            {best} was the fullest day, {weakest} the thinnest.
          </p>
        </div>
        <Legend />
      </div>
      <ol className={styles.week}>
        {WEEK.map(({ day, cells, planned, focused, done }, dayIndex) => (
          <li key={day.weekday} className={styles.weekDay} style={vars({ "--day": dayIndex })}>
            <h3 className={styles.weekName}>
              <span aria-hidden="true">{day.short}</span>
              <span className={styles.srOnly}>{day.weekday}</span>
            </h3>
            <div className={styles.weekGrid} aria-hidden="true">
              {cells.map((cell, index) => (
                <span
                  key={index}
                  className={`${styles.weekCell} ${cell === null ? "" : styles[cell.kind]}`}
                  data-state={cell?.state ?? "empty"}
                  style={vars({ "--i": Math.floor(index / 4) })}
                />
              ))}
            </div>
            <p className={styles.tally}>
              <span className={styles.tallyBig} aria-hidden="true">
                {focused}
              </span>
              <span className={styles.tallyOf} aria-hidden="true">
                of {planned}
              </span>
              <span className={styles.srOnly}>
                {focused} of {planned} planned tiles focused, {done} of {day.tasks.length} tasks
                done.
              </span>
            </p>
          </li>
        ))}
      </ol>
      <div className={styles.weekWords}>
        <h3 className={styles.weekWordsTitle}>Day by day</h3>
        <ul className={styles.weekList}>
          {WEEK.map(({ day, planned, focused, done }) => (
            <li key={day.weekday}>
              <span className={styles.weekListDay}>{day.weekday}</span>
              <span className={styles.weekListCount}>
                {capitalize(numberWords(focused))} of {numberWords(planned)} tiles,{" "}
                {numberWords(done)} of {numberWords(day.tasks.length)} done
              </span>
              <span className={styles.weekListRemark}>{day.remark}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
