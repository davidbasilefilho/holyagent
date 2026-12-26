"use client"

import type { CSSProperties } from "react"

import {
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  TAG_LABEL,
  formatDelta,
  formatDuration,
  formatDurationShort,
  summarizeWeek,
} from "../../../lib/tide"
import s from "./poster.module.css"
import { TAG_CLASS, TAG_CODE, cx, pad2 } from "./shared"

const SUMMARY = summarizeWeek(REVIEW_WEEK)
const MAX_PLANNED = Math.max(...REVIEW_WEEK.map((d) => Math.max(d.plannedMin, d.focusedMin)))
const MAX_HOUR = Math.max(...SUMMARY.byHour)
const PEAK_HOUR = SUMMARY.byHour.indexOf(MAX_HOUR)

const hours = (min: number) => (min / 60).toFixed(1)

/** WEEK: last week as a poster of big numbers and seven thick bars. */
export function Week() {
  const stats: { label: string; value: string; unit: string; delta: number | null; spoken: string }[] = [
    {
      label: "Focused",
      value: hours(SUMMARY.focusedMin),
      unit: "h",
      delta: SUMMARY.delta.focusedMin,
      spoken: `${formatDuration(SUMMARY.focusedMin)} focused`,
    },
    {
      label: "Of plan",
      value: String(Math.round(SUMMARY.focusRatio * 100)),
      unit: "%",
      delta: null,
      spoken: `${Math.round(SUMMARY.focusRatio * 100)} percent of the ${formatDuration(SUMMARY.plannedMin)} planned`,
    },
    {
      label: "Tasks done",
      value: String(SUMMARY.tasksDone),
      unit: `/${SUMMARY.tasksPlanned}`,
      delta: SUMMARY.delta.tasksDone,
      spoken: `${SUMMARY.tasksDone} of ${SUMMARY.tasksPlanned} tasks done`,
    },
    {
      label: "Planned",
      value: hours(SUMMARY.plannedMin),
      unit: "h",
      delta: SUMMARY.delta.plannedMin,
      spoken: `${formatDuration(SUMMARY.plannedMin)} planned`,
    },
  ]

  return (
    <div className={s.week}>
      <header className={s.weekHead}>
        <p className={s.kicker}>Weekly review · Mon–Sun</p>
        <h2 className={s.weekTitle}>
          Last week, <span className={s.weekHi}>{SUMMARY.bestDay.dayLong}</span> carried it.
        </h2>
      </header>

      <dl className={s.stats}>
        {stats.map((stat, i) => (
          <div key={stat.label} className={s.stat} style={{ "--i": i } as CSSProperties}>
            <dt className={s.statLabel}>{stat.label}</dt>
            <dd className={s.statValue}>
              <span className={s.srOnly}>{stat.spoken}</span>
              <span aria-hidden="true" className={s.slam}>
                {stat.value}
                <span className={s.statUnit}>{stat.unit}</span>
              </span>
            </dd>
            {stat.delta !== null ? (
              <dd className={cx(s.delta, stat.delta >= 0 ? s.deltaUp : s.deltaDown)}>
                <span aria-hidden="true">{formatDelta(stat.delta)}</span>
                <span className={s.srOnly}>
                  {`${formatDelta(stat.delta).replace("−", "minus ")} versus the week before`}
                </span>
                <span className={s.deltaNote} aria-hidden="true">
                  vs prev. week
                </span>
              </dd>
            ) : (
              <dd className={s.deltaPlain}>
                {formatDurationShort(SUMMARY.focusedMin)} of {formatDurationShort(SUMMARY.plannedMin)}
              </dd>
            )}
          </div>
        ))}
      </dl>

      <section aria-labelledby="poster-days" className={s.daysSection}>
        <div className={s.daysHead}>
          <h3 id="poster-days" className={s.miniTitle}>
            Day by day
          </h3>
          <p className={s.legend} aria-hidden="true">
            <span className={s.legendPlan} /> Planned <span className={s.legendFocus} /> Focused
          </p>
        </div>
        <ol className={s.days}>
          {REVIEW_WEEK.map((day, i) => {
            const best = day === SUMMARY.bestDay
            return (
              <li key={day.day} className={cx(s.dayRow, best && s.dayBest)} style={{ "--i": i } as CSSProperties}>
                <span className={s.dayName} aria-hidden="true">
                  {day.day}
                </span>
                <div className={s.dayBody}>
                  <p className={s.srOnly}>
                    {`${day.dayLong}: ${formatDuration(day.focusedMin)} focused of ${formatDuration(day.plannedMin)} planned, ${day.tasksDone} of ${day.tasksPlanned} tasks done.`}
                  </p>
                  <div className={s.dayTrack} aria-hidden="true">
                    <span className={s.dayPlan} style={{ width: `${(day.plannedMin / MAX_PLANNED) * 100}%` }} />
                    <span className={s.dayFocus} style={{ width: `${(day.focusedMin / MAX_PLANNED) * 100}%` }} />
                  </div>
                  <div className={s.dayNumbers} aria-hidden="true">
                    <span>
                      <b>{formatDurationShort(day.focusedMin)}</b> / {formatDurationShort(day.plannedMin)}
                    </span>
                    <span>
                      <b>{day.tasksDone}</b>/{day.tasksPlanned} tasks
                    </span>
                    {best ? <span className={s.bestChip}>Best</span> : null}
                  </div>
                  <p className={s.dayNote}>{day.note}</p>
                </div>
              </li>
            )
          })}
        </ol>
      </section>

      <div className={s.weekLower}>
        <section aria-labelledby="poster-hours" className={s.hoursSection}>
          <h3 id="poster-hours" className={s.miniTitle}>
            When you focus
          </h3>
          <p className={s.srOnly}>
            {`Focus peaks at ${PEAK_HOUR}:00, with ${MAX_HOUR} minutes across the week in that hour.`}
          </p>
          <div className={s.hourChart} aria-hidden="true">
            {SUMMARY.byHour.slice(6, 24).map((m, i) => (
              <span key={i} className={s.hourCol}>
                <span
                  className={cx(s.hourBar, i + 6 === PEAK_HOUR && s.hourPeak)}
                  style={{ height: `${(m / MAX_HOUR) * 100}%`, "--i": i } as CSSProperties}
                />
                <span className={s.hourLabel}>{i % 3 === 0 ? pad2(i + 6) : ""}</span>
              </span>
            ))}
          </div>
        </section>

        <section aria-labelledby="poster-mix" className={s.mixSection}>
          <h3 id="poster-mix" className={s.miniTitle}>
            The mix
          </h3>
          <div className={s.mixBar} aria-hidden="true">
            {SUMMARY.byTag.map((t) => (
              <span
                key={t.tag}
                className={cx(s.mixPart, TAG_CLASS[t.tag])}
                style={{ flexGrow: t.minutes }}
                title={TAG_LABEL[t.tag]}
              />
            ))}
          </div>
          <ul className={s.mixList}>
            {SUMMARY.byTag.map((t) => (
              <li key={t.tag}>
                <span className={cx(s.swatch, TAG_CLASS[t.tag])} aria-hidden="true" />
                <span className={s.mixCode}>{TAG_CODE[t.tag]}</span>
                <span className={s.mixVal}>
                  {formatDurationShort(t.minutes)} · {Math.round((t.minutes / SUMMARY.focusedMin) * 100)}%
                </span>
              </li>
            ))}
          </ul>
          <p className={s.mixFoot}>
            {SUMMARY.sessions} sessions · longest {formatDuration(SUMMARY.longestBlockMin)} · previous week{" "}
            {formatDurationShort(PREVIOUS_WEEK.focusedMin)} focused
          </p>
        </section>
      </div>
    </div>
  )
}
