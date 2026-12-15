"use client"

/** "The Week in Review": the past week set as an editorial spread, written from the data. */

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconArrowDownRight, IconArrowUpRight, IconEqual } from "@tabler/icons-react"
import { useState } from "react"

import {
  PREVIOUS_WEEK_TOTALS,
  REVIEW_WEEK,
  TAGS,
  TAG_LABELS,
  weekTotals,
  type ReviewDay,
} from "../../_tide/data"
import { formatDuration, speakDuration } from "../../_tide/time"
import { lastWeekRange, type CssVars } from "./lib"
import styles from "./review.module.css"
import { Numerals, TagSwatch } from "./ui"

const TOTALS = weekTotals()
const PREVIOUS = PREVIOUS_WEEK_TOTALS

/** The scale shared by every day's bars: the tallest planned day is under 6 h 30 m. */
const SCALE_MIN = 420
const GRIDLINES = [120, 240, 360] as const

interface Figure {
  readonly label: string
  readonly value: string
  readonly direction: "up" | "down" | "level"
  readonly change: string
}

function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100)
}

/** A figure compared with the week before, in words as well as an arrow. */
function compare(
  label: string,
  current: number,
  previous: number,
  show: (value: number) => string,
  unit = "",
): Figure {
  const difference = current - previous
  const direction = difference > 0 ? "up" : difference < 0 ? "down" : "level"
  const share = previous === 0 ? "" : ` (${Math.round((Math.abs(difference) / previous) * 1000) / 10}%)`
  const amount = `${show(Math.abs(difference))}${unit}${share}`
  return {
    label,
    value: `${show(current)}${unit}`,
    direction,
    change:
      direction === "level"
        ? `Level with ${show(previous)}${unit} the week before`
        : `${direction === "up" ? "Up" : "Down"} ${amount} on ${show(previous)}${unit} the week before`,
  }
}

const FIGURES: readonly Figure[] = [
  compare("Focused", TOTALS.focusedMin, PREVIOUS.focusedMin, formatDuration),
  compare("Planned", TOTALS.plannedMin, PREVIOUS.plannedMin, formatDuration),
  compare("Tasks done", TOTALS.tasksDone, PREVIOUS.tasksDone, String),
  (() => {
    const kept = percentOf(TOTALS.focusedMin, TOTALS.plannedMin)
    const before = percentOf(PREVIOUS.focusedMin, PREVIOUS.plannedMin)
    const figure = compare("Plan kept", kept, before, String, "%")
    // Percentages compare in points, not as a percentage of a percentage.
    const points = Math.abs(kept - before)
    return {
      ...figure,
      change:
        kept === before
          ? `Level with ${before}% the week before`
          : `${kept > before ? "Up" : "Down"} ${points} ${points === 1 ? "point" : "points"} on ${before}% the week before`,
    }
  })(),
]

function figureIcon(direction: Figure["direction"]) {
  if (direction === "up") return <IconArrowUpRight aria-hidden="true" size={16} stroke={2} />
  if (direction === "down") return <IconArrowDownRight aria-hidden="true" size={16} stroke={2} />
  return <IconEqual aria-hidden="true" size={16} stroke={2} />
}

function leastEnergetic(): ReviewDay {
  return REVIEW_WEEK.reduce((low, day) => (day.energy < low.energy ? day : low), REVIEW_WEEK[0] ?? TOTALS.bestDay)
}

function weakestWeekday(): ReviewDay {
  const weekdays = REVIEW_WEEK.slice(0, 5)
  return weekdays.reduce((low, day) => (day.focusedMin < low.focusedMin ? day : low), weekdays[0] ?? TOTALS.bestDay)
}

/** Three day notes to set as pull quotes, each with the reason it was picked. */
function pullQuotes(): readonly { readonly day: ReviewDay; readonly reason: string }[] {
  const best = TOTALS.bestDay
  const rough = leastEnergetic()
  const rest = REVIEW_WEEK.filter((day) => day.day !== best.day && day.day !== rough.day)
  const busiest = rest.reduce((top, day) => (day.tasksDone > top.tasksDone ? day : top), rest[0] ?? best)
  return [
    { day: best, reason: `Best focus of the week, ${formatDuration(best.focusedMin)}` },
    { day: rough, reason: `Lowest energy, ${rough.energy} out of 5` },
    { day: busiest, reason: `${busiest.tasksDone} of ${busiest.tasksPlanned} tasks closed` },
  ]
}

const QUOTES = pullQuotes()

const LEAD = TOTALS.bestDay
const LEAD_OVER = LEAD.focusedMin - LEAD.plannedMin
const WEAKEST = weakestWeekday()
const FOCUS_CHANGE = Math.round(((TOTALS.focusedMin - PREVIOUS.focusedMin) / PREVIOUS.focusedMin) * 1000) / 10

const HEADLINE = `${LEAD.dayLong} led the week with ${formatDuration(LEAD.focusedMin)} of focus`
const DECK = [
  `${LEAD.dayLong} ran ${formatDuration(Math.abs(LEAD_OVER))} ${LEAD_OVER >= 0 ? "over" : "under"} its plan and closed ${LEAD.tasksDone} of ${LEAD.tasksPlanned} tasks, with energy at ${LEAD.energy} out of 5.`,
  `Across the week Tide logged ${formatDuration(TOTALS.focusedMin)} of focus, ${FOCUS_CHANGE >= 0 ? "up" : "down"} ${Math.abs(FOCUS_CHANGE)}% on the week before. ${WEAKEST.dayLong} trailed the working days at ${formatDuration(WEAKEST.focusedMin)}.`,
].join(" ")

const TAG_ROWS = TAGS.map((tag) => ({ tag, minutes: TOTALS.focusByTag[tag] })).sort(
  (a, b) => b.minutes - a.minutes,
)

function dayFigures(day: ReviewDay): string {
  const gap = day.focusedMin - day.plannedMin
  const against =
    gap === 0
      ? "exactly on plan"
      : `${formatDuration(Math.abs(gap))} ${gap > 0 ? "over" : "under"} plan`
  return `${day.dayLong}: ${formatDuration(day.focusedMin)} focused of ${formatDuration(day.plannedMin)} planned, ${against}. ${day.tasksDone} of ${day.tasksPlanned} tasks done. Energy ${day.energy} out of 5.`
}

export function Review({ now }: { readonly now: number | null }) {
  const [selected, setSelected] = useState<string>(LEAD.day)
  const day = REVIEW_WEEK.find((candidate) => candidate.day === selected) ?? LEAD
  const range = now === null ? null : lastWeekRange(now)

  return (
    <article className={styles.spread} aria-labelledby="week-heading">
      <header className={styles.lead}>
        <h2 id="week-heading" className={styles.kicker}>
          The Week in Review
          <span className={styles.range} data-ready={range === null ? undefined : ""}>
            {range ?? ""}
          </span>
        </h2>
        <p className={styles.headline}>{HEADLINE}</p>
        <p className={styles.deck}>{DECK}</p>
      </header>

      <section className={styles.figures} aria-label="Against the week before">
        <dl className={styles.figureList}>
          {FIGURES.map((figure) => (
            <div key={figure.label} className={styles.figure}>
              <dt className={styles.figureLabel}>{figure.label}</dt>
              <dd className={styles.figureValue}>
                <Numerals text={figure.value} className={styles.figureNumerals} />
              </dd>
              <dd className={styles.figureChange}>
                {figureIcon(figure.direction)}
                {figure.change}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <figure className={styles.chart}>
        <figcaption className={styles.chartHead}>
          <h3 className={styles.chartTitle}>Planned against focused, day by day</h3>
          <ul className={styles.legend} aria-label="How to read the chart">
            <li>
              <span className={styles.keyPlanned} aria-hidden="true" />
              Planned time
            </li>
            <li>
              <span className={styles.keyFocused} aria-hidden="true" />
              Focused time
            </li>
            <li>
              <span className={styles.keyDone} aria-hidden="true" />
              Task done
            </li>
            <li>
              <span className={styles.keyOpen} aria-hidden="true" />
              Task not done
            </li>
          </ul>
        </figcaption>

        <div className={styles.plotFrame}>
          <div className={styles.axis} aria-hidden="true">
            {GRIDLINES.map((minutes) => (
              <span
                key={minutes}
                className={styles.gridline}
                style={{ "--v": minutes / SCALE_MIN } as CssVars}
              >
                <span className={styles.gridlabel}>{minutes / 60}h</span>
              </span>
            ))}
          </div>
          <ToggleGroup
            className={styles.days}
            aria-label="Choose a day to read its figures"
            value={[selected]}
            onValueChange={(value) => {
              const next = value[0]
              if (next !== undefined) setSelected(next)
            }}
          >
            {REVIEW_WEEK.map((entry, index) => (
              <Toggle
                key={entry.day}
                value={entry.day}
                className={styles.day}
                style={{ "--i": index } as CssVars}
              >
                <span className={styles.plot} aria-hidden="true">
                  <span
                    className={styles.barPlanned}
                    style={{ "--v": entry.plannedMin / SCALE_MIN } as CssVars}
                  />
                  <span
                    className={styles.barFocused}
                    style={{ "--v": entry.focusedMin / SCALE_MIN } as CssVars}
                  />
                </span>
                <span className={styles.dayName} aria-hidden="true">
                  {entry.day}
                </span>
                <span className={styles.dayFigures} aria-hidden="true">
                  <span className={styles.dayFocused}>{formatDuration(entry.focusedMin)}</span>
                  <span className={styles.dayPlanned}>of {formatDuration(entry.plannedMin)}</span>
                </span>
                <span className={styles.tally} aria-hidden="true">
                  {Array.from({ length: entry.tasksPlanned }, (_, task) => (
                    <span
                      // A tally mark has no identity beyond its place in the row.
                      key={task}
                      className={styles.tick}
                      data-done={task < entry.tasksDone ? "" : undefined}
                    />
                  ))}
                </span>
                <span className={styles.srOnly}>{dayFigures(entry)}</span>
              </Toggle>
            ))}
          </ToggleGroup>
        </div>

        <p className={styles.detail} aria-live="polite">
          <span className={styles.detailDay}>{day.dayLong}</span>
          {formatDuration(day.focusedMin)} focused against {formatDuration(day.plannedMin)} planned,{" "}
          {day.focusedMin >= day.plannedMin
            ? `${formatDuration(day.focusedMin - day.plannedMin)} over`
            : `${formatDuration(day.plannedMin - day.focusedMin)} short`}
          . {day.tasksDone} of {day.tasksPlanned} tasks done, energy {day.energy} out of 5.
        </p>
      </figure>

      <section className={styles.tags} aria-labelledby="tags-heading">
        <table className={styles.table}>
          <caption id="tags-heading" className={styles.tableCaption}>
            Focus by tag
          </caption>
          <thead>
            <tr>
              <th scope="col" className={styles.colTag}>
                Tag
              </th>
              <th scope="col" className={styles.colTime}>
                Time
              </th>
              <th scope="col" className={styles.colShare}>
                Share
              </th>
            </tr>
          </thead>
          <tbody>
            {TAG_ROWS.map((row) => (
              <tr key={row.tag}>
                <th scope="row" className={styles.rowTag}>
                  <span className={styles.tagName}>
                    <TagSwatch tag={row.tag} />
                    {TAG_LABELS[row.tag]}
                  </span>
                </th>
                <td className={styles.cellTime}>
                  <span className={styles.srOnly}>{speakDuration(row.minutes)}</span>
                  <span aria-hidden="true">{formatDuration(row.minutes)}</span>
                </td>
                <td className={styles.cellShare}>{percentOf(row.minutes, TOTALS.focusedMin)}%</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={styles.rowTag}>
                All focus
              </th>
              <td className={styles.cellTime}>
                <span className={styles.srOnly}>{speakDuration(TOTALS.focusedMin)}</span>
                <span aria-hidden="true">{formatDuration(TOTALS.focusedMin)}</span>
              </td>
              <td className={styles.cellShare}>100%</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className={styles.quotes} aria-labelledby="quotes-heading">
        <h3 id="quotes-heading" className={styles.quotesHeading}>
          From the day notes
        </h3>
        <ul className={styles.quoteList}>
          {QUOTES.map(({ day: quoted, reason }) => (
            <li key={quoted.day}>
              <figure className={styles.quote}>
                <blockquote className={styles.quoteText}>
                  <p>{quoted.note}</p>
                </blockquote>
                <figcaption className={styles.quoteBy}>
                  <span className={styles.quoteDay}>{quoted.dayLong}</span>
                  {reason}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </section>
    </article>
  )
}
