"use client"

import { Fragment, type CSSProperties, type ReactNode } from "react"

import { PAST_WEEK, type PastDay, type PastTask } from "../../tide/data"
import {
  formatDuration,
  numberWords,
  pastStatus,
  summarizeWeek,
  type DaySummary,
} from "../../tide/time"
import { capitalize, durationWords } from "./words"

import s from "./daybook.module.css"

const delay = (task: PastTask) => (task.actualStart ?? task.start) - task.start

/** "both", "all six", "four", "none": how many of `total` were finished. */
function finishedClause(done: number, total: number): string {
  if (done === total)
    return total === 2 ? "both were finished" : `all ${numberWords(total)} were finished`
  if (done === 0) return "none was finished"
  return `${numberWords(done)} ${done === 1 ? "was" : "were"} finished`
}

/** "ninety-five per cent of the plan", or how far beyond it. */
function shareClause(ratio: number): string {
  const percent = Math.round(ratio * 100)
  if (percent === 100) return "exactly the plan"
  if (percent > 100) return `${numberWords(percent - 100)} per cent more than planned`
  return `${numberWords(percent)} per cent of the plan`
}

function titles(tasks: readonly PastTask[]): ReactNode {
  return tasks.map((task, index) => (
    <Fragment key={task.title}>
      {index === 0 ? "" : index === tasks.length - 1 ? " and " : ", "}
      <em>{task.title}</em>
    </Fragment>
  ))
}

/** How the day's starts went, in one sentence. */
function timingSentence(day: PastDay, summary: DaySummary): ReactNode {
  if (summary.onTime === summary.tasksPlanned) return "Every one began on time."
  const late = day.tasks
    .filter((task) => pastStatus(task) === "delayed")
    .toSorted((a, b) => delay(b) - delay(a))
  const missed = day.tasks.filter((task) => pastStatus(task) === "cancelled")
  const parts: ReactNode[] = [
    summary.onTime === 0
      ? "None began on time"
      : `${capitalize(numberWords(summary.onTime))} began on time`,
  ]
  const latest = late[0]
  if (latest !== undefined) {
    const others = late.length - 1
    parts.push(
      <Fragment key="late">
        <em>{latest.title}</em> began {durationWords(delay(latest))} late
        {others > 0 ? ` and ${numberWords(others)} more slipped a little` : ""}
      </Fragment>,
    )
  }
  if (missed.length > 0) {
    parts.push(<Fragment key="missed">{titles(missed)} never began</Fragment>)
  }
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index === 0 ? "" : "; "}
      {part}
    </Fragment>
  ))
}

function dayParagraph(day: PastDay, summary: DaySummary): ReactNode {
  const count = numberWords(summary.tasksPlanned)
  return (
    <>
      {day.remark} {capitalize(count)} tasks went down for {durationWords(summary.plannedMinutes)},
      and {finishedClause(summary.tasksDone, summary.tasksPlanned)}. Focus came to{" "}
      {durationWords(summary.focusedMinutes)}, {shareClause(summary.ratio)}.{" "}
      {timingSentence(day, summary)}
      {summary.onTime === summary.tasksPlanned ? "" : "."}
    </>
  )
}

const reveal = (order: number) => ({ "--order": order }) as CSSProperties

/**
 * The weekly review as a letter written at the end of the week: a paragraph for each day with its
 * figures woven into the sentences, and the totals in a slim table in the margin.
 */
export function Letter() {
  const week = summarizeWeek(PAST_WEEK)
  const best = PAST_WEEK[week.bestDay]?.weekday ?? ""
  const weakest = PAST_WEEK[week.weakestDay]?.weekday ?? ""
  const closing = PAST_WEEK.length + 1
  const totals: readonly [string, string][] = [
    ["Tasks set down", String(week.tasksPlanned)],
    ["Finished", String(week.tasksDone)],
    ["Time planned", formatDuration(week.plannedMinutes)],
    ["Time in focus", formatDuration(week.focusedMinutes)],
    ["Share of plan", `${Math.round(week.ratio * 100)}%`],
    ["Began on time", String(week.onTime)],
    ["Began late", String(week.delayed)],
    ["Never began", String(week.cancelled)],
  ]

  return (
    <section aria-labelledby="daybook-letter" className={s.letter}>
      <div className={s.pageHead}>
        <div className={s.headText}>
          <h2 id="daybook-letter" className={s.heading}>
            The week’s letter
          </h2>
          <p className={s.date}>Written on Sunday evening</p>
        </div>
      </div>
      <div className={s.letterBody}>
        <p className={`${s.salutation} ${s.reveal}`} style={reveal(0)}>
          Dear self,
        </p>
        {PAST_WEEK.map((day, index) => {
          const summary = week.days[index]
          if (summary === undefined) return null
          return (
            <Fragment key={day.weekday}>
              <h3 className={`${s.dayName} ${s.reveal}`} style={reveal(index + 1)}>
                {day.weekday}
              </h3>
              <p className={`${s.paragraph} ${s.reveal}`} style={reveal(index + 1)}>
                {dayParagraph(day, summary)}
              </p>
            </Fragment>
          )
        })}
        <p className={`${s.paragraph} ${s.closing} ${s.reveal}`} style={reveal(closing)}>
          Altogether the week held {durationWords(week.focusedMinutes)} of focus against{" "}
          {durationWords(week.plannedMinutes)} planned, {shareClause(week.ratio)}, and{" "}
          {numberWords(week.tasksDone)} of {numberWords(week.tasksPlanned)} tasks were finished.{" "}
          {best} was the steadiest day and {weakest} the most scattered. Next week, more days like{" "}
          {best}.
        </p>
        <p className={`${s.signature} ${s.reveal}`} style={reveal(closing + 1)}>
          Until next Sunday,
          <br />
          <em>Tide</em>
        </p>
        <table className={s.totals}>
          <caption className={s.totalsCaption}>The week in figures</caption>
          <tbody>
            {totals.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
