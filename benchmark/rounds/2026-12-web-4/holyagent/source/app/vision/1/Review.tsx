"use client"

import type { CSSProperties } from "react"

import { DAY_START, PAST_WEEK } from "../../tide/data"
import { formatDuration, pastStatus, summarizeWeek } from "../../tide/time"
import { SPAN } from "./coastline"

import css from "./review.module.css"

const WEEK = summarizeWeek(PAST_WEEK)
const MARKS = [9, 12, 15, 18, 21]
const pct = (minutes: number) => `${(minutes / SPAN) * 100}%`

/** The past week as a tide chart: seven shorelines, each showing how far the water reached. */
export function Review() {
  const best = PAST_WEEK[WEEK.bestDay]
  const weakest = PAST_WEEK[WEEK.weakestDay]
  return (
    <section className={css.review} aria-labelledby="shoreline-week">
      <h2 id="shoreline-week" className={css.heading}>
        Last week&rsquo;s tides
      </h2>
      <p className={css.summary}>
        The water reached {Math.round(WEEK.ratio * 100)}% of what you set:{" "}
        {formatDuration(WEEK.focusedMinutes)} of focus against {formatDuration(WEEK.plannedMinutes)}{" "}
        planned, and {WEEK.tasksDone} of {WEEK.tasksPlanned} stones done.{" "}
        {best === undefined || weakest === undefined
          ? ""
          : `${best.weekday} ran fullest; ${weakest.weekday} stayed shallow.`}
      </p>

      <div className={css.chart}>
        <div className={css.scale} aria-hidden="true">
          <span />
          <span className={css.marks}>
            {MARKS.map((hour) => (
              <span key={hour} className={css.mark} style={{ left: pct(hour * 60 - DAY_START) }}>
                {hour}
              </span>
            ))}
          </span>
          <span />
        </div>
        <ol className={css.days}>
          {PAST_WEEK.map((day, index) => {
            const summary = WEEK.days[index]
            if (summary === undefined) return null
            return (
              <li
                key={day.weekday}
                className={css.day}
                style={{ "--order": index } as CSSProperties}
              >
                <span className={css.srOnly}>
                  {day.weekday}: {formatDuration(summary.focusedMinutes)} focused of{" "}
                  {formatDuration(summary.plannedMinutes)} planned, {summary.tasksDone} of{" "}
                  {summary.tasksPlanned} done. {day.remark}
                </span>
                <span className={css.weekday} aria-hidden="true">
                  {day.short}
                </span>
                <span className={css.band} aria-hidden="true">
                  {day.tasks.map((task) => (
                    <span
                      key={task.title + task.start}
                      className={css.stone}
                      data-done={task.done ? "" : undefined}
                      data-status={pastStatus(task)}
                      style={{ left: pct(task.start - DAY_START), width: pct(task.minutes) }}
                    />
                  ))}
                  <span className={css.tide}>
                    {day.tasks.map((task) => (
                      <span
                        key={task.title + task.start}
                        className={css.water}
                        style={{
                          left: pct(task.start - DAY_START),
                          width: `max(0px, calc(${pct(Math.min(task.minutes, task.focused))} - 6px))`,
                        }}
                      />
                    ))}
                  </span>
                </span>
                <span className={css.tally} aria-hidden="true">
                  <span className={css.tallyMain}>{formatDuration(summary.focusedMinutes)}</span>
                  <span className={css.tallySub}>
                    {summary.tasksDone} of {summary.tasksPlanned} done
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
        <p className={css.legend} aria-hidden="true">
          <span className={css.keyWater} /> water reached
          <span className={css.keyDone} /> done
          <span className={css.keyOpen} /> left dry
        </p>
      </div>
    </section>
  )
}
