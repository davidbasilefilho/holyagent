"use client"

import { Meter } from "@base-ui/react/meter"

import {
  PREVIOUS_WEEK_TOTALS,
  REVIEW_WEEK,
  TAG_LABELS,
  TAGS,
  weekTotals,
  type ReviewDay,
  type TaskTag,
} from "../../_tide/data"
import { formatDuration, speakDuration } from "../../_tide/time"
import {
  HEAT_FIRST_HOUR,
  HEAT_GLYPHS,
  blockBar,
  focusByHour,
  formatDelta,
  formatPercentChange,
  heatLevel,
} from "./lib"
import { FluidBar, TagSwatch } from "./ui"

import styles from "./review.module.css"
import ui from "./ui.module.css"

/** Splits "█████░░░" into its filled and empty parts, so the empty part can be quieter. */
function Bar({ fraction, cells }: { readonly fraction: number; readonly cells: number }) {
  return (
    <span className={styles.bar} aria-hidden="true">
      {blockBar(fraction, cells)}
    </span>
  )
}

function signed(value: number): string {
  if (value === 0) return "0"
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`
}

function LedgerRow({ day, best }: { readonly day: ReviewDay; readonly best: boolean }) {
  const ratio = day.plannedMin === 0 ? 0 : day.focusedMin / day.plannedMin
  const doneRatio = day.tasksPlanned === 0 ? 0 : day.tasksDone / day.tasksPlanned
  const delta = day.focusedMin - day.plannedMin
  return (
    <tr>
      <th scope="row" className={styles.day} data-best={best ? "" : undefined}>
        {day.day}
        {best ? <span className={ui.srOnly}> (best day)</span> : null}
        <span className={styles.doneSub}>
          {day.tasksDone}/{day.tasksPlanned} done
        </span>
      </th>
      <td className={styles.right}>
        <span aria-hidden="true">{formatDuration(day.plannedMin)}</span>
        <span className={ui.srOnly}>{speakDuration(day.plannedMin)} planned</span>
      </td>
      <td>
        <span className={styles.cell}>
          <span>
            <span aria-hidden="true">{formatDuration(day.focusedMin)}</span>
            <span className={ui.srOnly}>{speakDuration(day.focusedMin)} focused</span>
          </span>
          <Bar fraction={ratio} cells={8} />
          {ratio > 1 ? (
            <span className={styles.over} aria-hidden="true">
              +
            </span>
          ) : null}
        </span>
      </td>
      <td className={styles.wideOnly}>
        <span className={styles.cell}>
          <span>
            {day.tasksDone}/{day.tasksPlanned}
            <span className={ui.srOnly}> tasks done</span>
          </span>
          <Bar fraction={doneRatio} cells={8} />
        </span>
      </td>
      <td className={`${styles.right} ${styles.delta}`}>
        <span aria-hidden="true">{formatDelta(delta)}</span>
        <span className={ui.srOnly}>
          {delta === 0
            ? "On plan"
            : `${speakDuration(Math.abs(delta))} ${delta > 0 ? "over" : "under"} plan`}
        </span>
      </td>
    </tr>
  )
}

/** The weekly review: made-up data for the past week, drawn with character blocks. */
export function Review() {
  const totals = weekTotals()
  const previous = PREVIOUS_WEEK_TOTALS
  const heat = REVIEW_WEEK.map((day) => ({ day, hours: focusByHour(day) }))
  const hourCount = heat[0]?.hours.length ?? 0
  const tagRows = [...TAGS]
    .map((tag) => ({ tag, minutes: totals.focusByTag[tag] }))
    .sort((a, b) => b.minutes - a.minutes)
  const topTag = tagRows[0]?.minutes ?? 1
  const focusRate = totals.plannedMin === 0 ? 0 : totals.focusedMin / totals.plannedMin
  const previousRate = previous.focusedMin / previous.plannedMin

  return (
    <div className={styles.grid}>
      <section className={`${styles.panel} ${styles.ledgerPanel}`} aria-labelledby="ledger-heading">
        <header className={styles.head}>
          <span className={ui.num} aria-hidden="true">
            01
          </span>
          <h2 className={ui.panelTitle} id="ledger-heading">
            Ledger
          </h2>
          <span className={ui.panelMeta}>Last week, Monday to Sunday</span>
        </header>
        <table className={styles.table}>
          <caption className={ui.srOnly}>
            One row for each day of last week: time planned, time focused with a bar of focused over
            planned, tasks done over planned, and focused minus planned.
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.right}>
                Plan
              </th>
              <th scope="col">Focus</th>
              <th scope="col" className={styles.wideOnly}>
                Done
              </th>
              <th scope="col" className={styles.right}>
                Diff
              </th>
            </tr>
          </thead>
          <tbody>
            {REVIEW_WEEK.map((day) => (
              <LedgerRow key={day.day} day={day} best={day.day === totals.bestDay.day} />
            ))}
          </tbody>
        </table>
        <p className={styles.ledgerNote}>
          Bars show focused time over planned time, and tasks done over tasks planned. A plus sign
          after a bar means the day ran over plan.
        </p>
        <table className={`${styles.table} ${styles.compare}`}>
          <caption className={ui.srOnly}>This week compared with the week before</caption>
          <thead>
            <tr>
              <th scope="col">Totals</th>
              <th scope="col" className={styles.right}>
                Focused
              </th>
              <th scope="col" className={styles.right}>
                Planned
              </th>
              <th scope="col" className={styles.right}>
                Done
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">This week</th>
              <td className={styles.right}>{formatDuration(totals.focusedMin)}</td>
              <td className={styles.right}>{formatDuration(totals.plannedMin)}</td>
              <td className={styles.right}>
                {totals.tasksDone}/{totals.tasksPlanned}
              </td>
            </tr>
            <tr>
              <th scope="row">Previous</th>
              <td className={styles.right}>{formatDuration(previous.focusedMin)}</td>
              <td className={styles.right}>{formatDuration(previous.plannedMin)}</td>
              <td className={styles.right}>
                {previous.tasksDone}/{previous.tasksPlanned}
              </td>
            </tr>
            <tr data-change="">
              <th scope="row">Change</th>
              <td className={`${styles.right} ${styles.delta}`}>
                {formatDelta(totals.focusedMin - previous.focusedMin)}
              </td>
              <td className={`${styles.right} ${styles.delta}`}>
                {formatDelta(totals.plannedMin - previous.plannedMin)}
              </td>
              <td className={`${styles.right} ${styles.delta}`}>
                {signed(totals.tasksDone - previous.tasksDone)}
              </td>
            </tr>
            <tr data-change="" data-sub="">
              <th scope="row">Percent</th>
              <td className={styles.right}>
                {formatPercentChange(totals.focusedMin, previous.focusedMin)}
              </td>
              <td className={styles.right}>
                {formatPercentChange(totals.plannedMin, previous.plannedMin)}
              </td>
              <td className={styles.right}>
                {formatPercentChange(totals.tasksDone, previous.tasksDone)}
              </td>
            </tr>
          </tbody>
        </table>
        <p className={styles.ledgerNote}>
          Best day: {totals.bestDay.dayLong}, {formatDuration(totals.bestDay.focusedMin)} focused.
          Focused time was {Math.round(focusRate * 100)}% of planned time, against{" "}
          {Math.round(previousRate * 100)}% the week before.
        </p>
      </section>

      <section className={`${styles.panel} ${styles.heatPanel}`} aria-labelledby="heat-heading">
        <header className={styles.head}>
          <span className={ui.num} aria-hidden="true">
            02
          </span>
          <h2 className={ui.panelTitle} id="heat-heading">
            Focus by hour
          </h2>
          <span className={ui.panelMeta}>Each cell is one hour</span>
        </header>
        <div className={styles.heatBody}>
          <table className={styles.heat}>
            <caption className={ui.srOnly}>
              Minutes of focus in each hour of each day, from 07:00 to 22:00. Empty cells had none.
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className={ui.srOnly}>Day</span>
                </th>
                {Array.from({ length: hourCount }, (_, index) => (
                  <th
                    key={index}
                    scope="col"
                    className={index % 2 === 1 ? styles.hourOdd : undefined}
                  >
                    {String(HEAT_FIRST_HOUR + index).padStart(2, "0")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heat.map(({ day, hours }) => (
                <tr key={day.day}>
                  <th scope="row">{day.day}</th>
                  {hours.map((minutes, index) => {
                    const level = heatLevel(minutes)
                    return (
                      <td key={index}>
                        <span
                          className={styles.glyph}
                          data-empty={level === 0 ? "" : undefined}
                          aria-hidden="true"
                        >
                          {level === 0 ? "·" : HEAT_GLYPHS[level]}
                        </span>
                        {level === 0 ? null : (
                          <span className={ui.srOnly}>{Math.round(minutes)} minutes</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.heatKey} aria-hidden="true">
            <span>
              <span className={styles.glyph}>░</span> to 15m
            </span>
            <span>
              <span className={styles.glyph}>▒</span> to 30m
            </span>
            <span>
              <span className={styles.glyph}>▓</span> to 45m
            </span>
            <span>
              <span className={styles.glyph}>█</span> to 60m
            </span>
          </p>
        </div>
      </section>

      <section className={`${styles.panel} ${styles.tagsPanel}`} aria-labelledby="tags-heading">
        <header className={styles.head}>
          <span className={ui.num} aria-hidden="true">
            03
          </span>
          <h2 className={ui.panelTitle} id="tags-heading">
            Focus by tag
          </h2>
          <span className={ui.panelMeta}>Share of {formatDuration(totals.focusedMin)}</span>
        </header>
        <ul className={styles.tagList}>
          {tagRows.map(({ tag, minutes }) => (
            <TagRow key={tag} tag={tag} minutes={minutes} top={topTag} total={totals.focusedMin} />
          ))}
        </ul>
      </section>
    </div>
  )
}

function TagRow({
  tag,
  minutes,
  top,
  total,
}: {
  readonly tag: TaskTag
  readonly minutes: number
  readonly top: number
  readonly total: number
}) {
  const share = total === 0 ? 0 : Math.round((minutes / total) * 100)
  return (
    <li className={styles.tagRow}>
      <Meter.Root
        className={styles.tagItem}
        value={minutes}
        min={0}
        max={total}
        aria-label={TAG_LABELS[tag]}
        getAriaValueText={() => `${speakDuration(minutes)}, ${share} percent of the week's focus`}
      >
        <span className={styles.tagLabel}>
          <TagSwatch tag={tag} />
          {TAG_LABELS[tag]}
        </span>
        <Meter.Track className={styles.tagBar}>
          <FluidBar fraction={minutes / top} />
        </Meter.Track>
        <span className={styles.tagValue}>{formatDuration(minutes)}</span>
        <span className={styles.tagShare}>{share}%</span>
      </Meter.Root>
    </li>
  )
}
