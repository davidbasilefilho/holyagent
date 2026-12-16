"use client"

import { IconCaretDownFilled, IconCaretUpFilled, IconMinus, IconStarFilled } from "@tabler/icons-react"
import { type CSSProperties, useId } from "react"

import {
  formatDurationShort,
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  type ReviewDay,
  todaySummary,
  useNow,
  visuallyHidden,
} from "../../../lib/tide"
import { useQuest } from "./context"
import s from "./scores.module.css"

/** A day "hits" when at least this share of its planned quests got done. */
const HIT = 0.8
const TICKS = [0, 120, 240, 360, 480]

const sum = (pick: (day: ReviewDay) => number) => REVIEW_WEEK.reduce((total, day) => total + pick(day), 0)

const TOTALS = {
  plannedMin: sum((day) => day.plannedMin),
  focusedMin: sum((day) => day.focusedMin),
  tasksPlanned: sum((day) => day.tasksPlanned),
  tasksDone: sum((day) => day.tasksDone),
  sessions: sum((day) => day.sessions),
}

const RANKED = REVIEW_WEEK.toSorted((a, b) => b.focusedMin - a.focusedMin)
const HITS = REVIEW_WEEK.map((day) => day.tasksDone / day.tasksPlanned >= HIT)

function streaks() {
  let longest = 0
  let longestEnd = -1
  let run = 0
  HITS.forEach((hit, index) => {
    run = hit ? run + 1 : 0
    if (run > longest) {
      longest = run
      longestEnd = index
    }
  })
  return { longest, from: longestEnd - longest + 1, to: longestEnd, current: run }
}
const STREAK = streaks()

const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`)

function Delta({ now, before, unit }: { readonly now: number; readonly before: number; readonly unit: "min" | "count" }) {
  const diff = now - before
  const amount = unit === "min" ? formatDurationShort(Math.abs(diff)) : String(Math.abs(diff))
  const previous = unit === "min" ? formatDurationShort(before) : String(before)
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "flat"
  return (
    <p className={s.delta} data-direction={direction}>
      {direction === "up" ? (
        <IconCaretUpFilled aria-hidden="true" size={18} />
      ) : direction === "down" ? (
        <IconCaretDownFilled aria-hidden="true" size={18} />
      ) : (
        <IconMinus aria-hidden="true" size={18} />
      )}
      <span>
        {direction === "flat" ? "Same as" : `${direction === "up" ? "Up" : "Down"} ${amount} on`} the week before (
        {previous})
      </span>
    </p>
  )
}

export function HighScores() {
  const { state } = useQuest()
  const now = useNow("minute")
  const headingId = useId()
  const chartId = useId()
  const tableId = useId()
  const today = todaySummary(state, now)
  const best = RANKED[0]
  const ratio = (TOTALS.focusedMin / TOTALS.plannedMin) * 100

  return (
    <section className={s.scores} aria-labelledby={headingId}>
      <div className={s.head}>
        <h2 id={headingId} className={s.title}>
          High scores
        </h2>
        <p className={s.subtitle}>Last week, Monday to Sunday. You focused for {Math.round(ratio)}% of the time you planned.</p>
      </div>

      <ul className={s.stats} aria-label="Week totals">
        <li className={s.stat} data-tone="sun">
          <h3 className={s.statLabel}>Focused</h3>
          <p className={s.statValue}>{formatDurationShort(TOTALS.focusedMin)}</p>
          <Delta now={TOTALS.focusedMin} before={PREVIOUS_WEEK.focusedMin} unit="min" />
        </li>
        <li className={s.stat} data-tone="paper">
          <h3 className={s.statLabel}>Planned</h3>
          <p className={s.statValue}>{formatDurationShort(TOTALS.plannedMin)}</p>
          <Delta now={TOTALS.plannedMin} before={PREVIOUS_WEEK.plannedMin} unit="min" />
        </li>
        <li className={s.stat} data-tone="mint">
          <h3 className={s.statLabel}>Quests done</h3>
          <p className={s.statValue}>
            {TOTALS.tasksDone}
            <span className={s.statOf}>/{TOTALS.tasksPlanned}</span>
          </p>
          <Delta now={TOTALS.tasksDone} before={PREVIOUS_WEEK.tasksDone} unit="count" />
        </li>
        <li className={s.stat} data-tone="paper">
          <h3 className={s.statLabel}>Focus sessions</h3>
          <p className={s.statValue}>{TOTALS.sessions}</p>
          <Delta now={TOTALS.sessions} before={PREVIOUS_WEEK.sessions} unit="count" />
        </li>
      </ul>

      <div className={s.middle}>
        <figure className={s.chartCard} aria-labelledby={chartId}>
          <div className={s.chartHead}>
            <h3 id={chartId} className={s.h3}>
              Focused against planned, by day
            </h3>
            <ul className={s.legend} aria-hidden="true">
              <li>
                <span className={s.swatchPlanned} />
                Planned
              </li>
              <li>
                <span className={s.swatchFocused} />
                Focused
              </li>
            </ul>
          </div>
          <div className={s.chart} aria-hidden="true">
            {REVIEW_WEEK.map((day) => (
              <div key={day.short} className={s.row} data-best={day === best || undefined}>
                <span className={s.rowDay}>
                  {day.short}
                  {day === best ? <IconStarFilled aria-hidden="true" size={14} className={s.rowStar} /> : null}
                </span>
                <div className={s.bars}>
                  <span className={s.barPlanned} style={{ "--v": day.plannedMin } as CSSProperties}>
                    <span className={s.barValue}>{formatDurationShort(day.plannedMin)}</span>
                  </span>
                  <span className={s.barFocused} style={{ "--v": day.focusedMin } as CSSProperties}>
                    <span className={s.barValue}>{formatDurationShort(day.focusedMin)}</span>
                  </span>
                </div>
              </div>
            ))}
            <div className={s.axis}>
              <span />
              <div className={s.axisTicks}>
                {TICKS.map((tick) => (
                  <span key={tick} style={{ "--v": tick } as CSSProperties}>
                    {tick / 60}h
                  </span>
                ))}
              </div>
            </div>
          </div>
          <figcaption className={s.caption}>
            Each cell is 30 minutes. {best?.name} was the best day with {formatDurationShort(best?.focusedMin ?? 0)} of
            focus. Every figure is in the ranked table below.
          </figcaption>
        </figure>

        <div className={s.side}>
          <section className={s.streak} aria-labelledby={`${chartId}-streak`}>
            <h3 id={`${chartId}-streak`} className={s.h3}>
              Longest streak
            </h3>
            <p className={s.streakValue}>
              {STREAK.longest}
              <span className={s.streakUnit}> {STREAK.longest === 1 ? "day" : "days"}</span>
            </p>
            <p className={s.streakText}>
              Days with at least 80% of planned quests done
              {STREAK.longest > 0
                ? `, ${REVIEW_WEEK[STREAK.from]?.name} to ${REVIEW_WEEK[STREAK.to]?.name}.`
                : "."}{" "}
              The week ended on a run of {STREAK.current}.
            </p>
            <ol className={s.streakDays}>
              {REVIEW_WEEK.map((day, index) => (
                <li key={day.short} data-hit={HITS[index] || undefined}>
                  <span aria-hidden="true">{day.short.slice(0, 2)}</span>
                  <span style={visuallyHidden}>
                    {day.name}: {day.tasksDone} of {day.tasksPlanned} done, {HITS[index] ? "hit" : "missed"}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className={s.today} aria-labelledby={`${chartId}-today`}>
            <h3 id={`${chartId}-today`} className={s.h3}>
              Today so far
            </h3>
            <p className={s.todayValue}>{formatDurationShort(today.focusedMin)}</p>
            <p className={s.streakText}>
              {today.tasksDone} of {today.tasksPlanned} placed quests done.{" "}
              {best && today.focusedMin >= best.focusedMin
                ? "That beats every day last week."
                : `${best?.name}’s ${formatDurationShort(best?.focusedMin ?? 0)} is the score to beat.`}
            </p>
          </section>
        </div>
      </div>

      <div className={s.tableCard}>
        <table className={s.table} aria-describedby={tableId}>
          <caption className={s.tableCaption}>
            <span className={s.h3}>Days ranked by focus</span>
            <span id={tableId} className={s.tableNote}>
              The star marks the best day.
            </span>
          </caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Day</th>
              <th scope="col" className={s.num}>
                Focused
              </th>
              <th scope="col" className={s.num}>
                Planned
              </th>
              <th scope="col" className={s.num}>
                Of plan
              </th>
              <th scope="col" className={s.num}>
                Done
              </th>
            </tr>
          </thead>
          <tbody>
            {RANKED.map((day, index) => (
              <tr key={day.short} data-best={index === 0 || undefined}>
                <td className={s.rank}>
                  {index === 0 ? (
                    <>
                      <IconStarFilled aria-hidden="true" size={20} className={s.star} />
                      <span style={visuallyHidden}>Best day, </span>
                    </>
                  ) : null}
                  {ordinal(index + 1)}
                </td>
                <th scope="row" className={s.dayCell}>
                  <span className={s.dayName}>{day.name}</span>
                  <span className={s.dayShort}>{day.short}</span>
                  <span className={s.dayNote}>{day.note}</span>
                </th>
                <td className={`${s.num} ${s.score}`}>{formatDurationShort(day.focusedMin)}</td>
                <td className={s.num}>{formatDurationShort(day.plannedMin)}</td>
                <td className={s.num}>{Math.round((day.focusedMin / day.plannedMin) * 100)}%</td>
                <td className={s.num}>
                  {day.tasksDone} of {day.tasksPlanned}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
