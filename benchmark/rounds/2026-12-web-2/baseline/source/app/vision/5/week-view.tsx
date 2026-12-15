"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconTrendingDown, IconTrendingUp } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import {
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  TAG_LABEL,
  formatClock,
  formatDelta,
  formatDuration,
  formatHour,
  summarizeWeek,
} from "../../../lib/tide"

import s from "./shoreline.module.css"

const summary = summarizeWeek(REVIEW_WEEK)
const MAX = Math.max(...REVIEW_WEEK.map((d) => Math.max(d.plannedMin, d.focusedMin))) * 1.08

const xAt = (i: number) => 6 + (i * 88) / (REVIEW_WEEK.length - 1)
const yAt = (minutes: number) => 90 - (minutes / MAX) * 76

/** A smooth curve through points (Catmull-Rom as cubic Béziers). */
function smooth(points: readonly (readonly [number, number])[]): string {
  if (points.length === 0) return ""
  const [first] = points
  let d = `M ${first?.[0]} ${first?.[1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    if (!p0 || !p1 || !p2 || !p3) continue
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`
  }
  return d
}

const focusPoints = REVIEW_WEEK.map((d, i) => [xAt(i), yAt(d.focusedMin)] as const)
const planPoints = REVIEW_WEEK.map((d, i) => [xAt(i), yAt(d.plannedMin)] as const)
const focusLine = smooth(focusPoints)
const planLine = smooth(planPoints)
const focusArea = `${focusLine} L ${xAt(REVIEW_WEEK.length - 1)} 100 L ${xAt(0)} 100 Z`

const DAY_FROM = 7 * 60
const DAY_TO = 21 * 60

function Delta({ value, label }: { readonly value: number; readonly label: string }) {
  const up = value >= 0
  return (
    <span className={s.delta} data-up={up ? "" : undefined}>
      {up ? (
        <IconTrendingUp size={16} aria-hidden="true" />
      ) : (
        <IconTrendingDown size={16} aria-hidden="true" />
      )}
      <span>
        {formatDelta(value)} <span className={s.srOnly}>{label}</span>
      </span>
    </span>
  )
}

/** The Week tab: a tide chart of the past week, day buoys and summary pebbles. */
export function WeekView() {
  const bestIndex = REVIEW_WEEK.indexOf(summary.bestDay)
  const [selected, setSelected] = useState(bestIndex)
  const day = REVIEW_WEEK[selected] ?? summary.bestDay
  const hourMax = Math.max(...summary.byHour)

  return (
    <div className={s.scroller}>
      <div className={s.week}>
        <header className={s.weekHead}>
          <p className={s.eyebrow}>Weekly review · Monday to Sunday</p>
          <h1 className={s.greeting}>Last week on the shore</h1>
          <p className={s.summary}>
            {formatDuration(summary.focusedMin)} focused of {formatDuration(summary.plannedMin)}{" "}
            planned, {summary.tasksDone} of {summary.tasksPlanned} tasks done.
          </p>
        </header>

        <figure className={s.tideCard}>
          <figcaption className={s.tideCaption}>
            <span className={s.cardHeading}>The tide chart</span>
            <span className={s.legend}>
              <span className={s.legendItem}>
                <span className={s.legendSwatch} data-kind="focus" aria-hidden="true" /> Focused
              </span>
              <span className={s.legendItem}>
                <span className={s.legendSwatch} data-kind="plan" aria-hidden="true" /> Planned
              </span>
            </span>
          </figcaption>
          <div className={s.chart}>
            <svg
              className={s.chartSvg}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="shore-tide-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#5FB8A6" stopOpacity="0.75" />
                  <stop offset="100%" stopColor="#CDEDE5" stopOpacity="0.35" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((f) => (
                <line
                  key={f}
                  x1="0"
                  x2="100"
                  y1={yAt(MAX * f)}
                  y2={yAt(MAX * f)}
                  className={s.chartGrid}
                />
              ))}
              <path d={focusArea} className={s.chartArea} fill="url(#shore-tide-fill)" />
              <g className={s.chartLines}>
                <path d={planLine} className={s.chartPlan} />
                <path d={focusLine} className={s.chartFocus} />
              </g>
              <line
                x1={xAt(selected)}
                x2={xAt(selected)}
                y1={yAt(Math.max(day.focusedMin, day.plannedMin))}
                y2="100"
                className={s.chartMast}
              />
            </svg>
            <ToggleGroup
              className={s.buoys}
              aria-label="Days of the week"
              value={[String(selected)]}
              onValueChange={(value) => {
                const next = value[0]
                if (next !== undefined) setSelected(Number(next))
              }}
            >
              {REVIEW_WEEK.map((d, i) => (
                <Toggle
                  key={d.day}
                  value={String(i)}
                  className={s.buoy}
                  aria-label={`${d.dayLong}: ${formatDuration(d.focusedMin)} focused of ${formatDuration(d.plannedMin)} planned`}
                  style={{ "--x": `${xAt(i)}%`, "--y": `${yAt(d.focusedMin)}%` } as CSSProperties}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setSelected(i)
                  }}
                >
                  <span className={s.buoyDot} aria-hidden="true" />
                </Toggle>
              ))}
            </ToggleGroup>
            <div className={s.axis} aria-hidden="true">
              {REVIEW_WEEK.map((d, i) => (
                <span
                  key={d.day}
                  className={s.axisLabel}
                  data-selected={i === selected ? "" : undefined}
                  style={{ left: `${xAt(i)}%` }}
                >
                  {d.day}
                </span>
              ))}
            </div>
          </div>
        </figure>

        <article className={s.dayCard} aria-live="polite" aria-labelledby="shore-day-title">
          <div className={s.dayCardHead}>
            <h2 className={s.dayTitle} id="shore-day-title">
              {day.dayLong}
              {day === summary.bestDay && <span className={s.bestBadge}>Highest tide</span>}
            </h2>
            <p className={s.dayStats}>
              <span>
                <strong>{formatDuration(day.focusedMin)}</strong> focused
              </span>
              <span>
                <strong>{formatDuration(day.plannedMin)}</strong> planned
              </span>
              <span>
                <strong>
                  {day.tasksDone}/{day.tasksPlanned}
                </strong>{" "}
                tasks
              </span>
            </p>
          </div>
          <p className={s.dayNote}>{day.note}</p>
          <div className={s.dayStrip}>
            {[8, 10, 12, 14, 16, 18, 20].map((h) => (
              <span
                key={h}
                className={s.dayStripHour}
                style={{ left: `${((h * 60 - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100}%` }}
                aria-hidden="true"
              >
                {formatHour(h)}
              </span>
            ))}
            <ul className={s.dayBlocks} aria-label={`Focus blocks on ${day.dayLong}`}>
              {day.blocks.map((b) => (
                <li
                  key={`${day.day}-${b.startMin}`}
                  className={s.dayBlock}
                  data-tag={b.tag}
                  style={{
                    left: `${((Math.max(b.startMin, DAY_FROM) - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100}%`,
                    width: `${((Math.min(b.endMin, DAY_TO) - Math.max(b.startMin, DAY_FROM)) / (DAY_TO - DAY_FROM)) * 100}%`,
                  }}
                >
                  <span className={s.srOnly}>
                    {TAG_LABEL[b.tag]}, {formatClock(b.startMin)} to {formatClock(b.endMin)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </article>

        <ul className={s.pebbleStats} aria-label="Week totals">
          <li className={s.stat} data-tone="sea">
            <span className={s.statLabel}>Focused</span>
            <span className={s.statValue}>{formatDuration(summary.focusedMin)}</span>
            <Delta value={summary.delta.focusedMin} label="against the week before" />
          </li>
          <li className={s.stat}>
            <span className={s.statLabel}>Planned</span>
            <span className={s.statValue}>{formatDuration(summary.plannedMin)}</span>
            <Delta value={summary.delta.plannedMin} label="against the week before" />
          </li>
          <li className={s.stat}>
            <span className={s.statLabel}>Tasks done</span>
            <span className={s.statValue}>
              {summary.tasksDone}
              <span className={s.statOf}>/{summary.tasksPlanned}</span>
            </span>
            <Delta value={summary.delta.tasksDone} label="against the week before" />
          </li>
          <li className={s.stat} data-tone="coral">
            <span className={s.statLabel}>Completion</span>
            <span className={s.statValue}>{Math.round(summary.completion * 100)}%</span>
            <span className={s.statHint}>
              was {Math.round((PREVIOUS_WEEK.tasksDone / PREVIOUS_WEEK.tasksPlanned) * 100)}%
            </span>
          </li>
          <li className={s.stat}>
            <span className={s.statLabel}>Of plan focused</span>
            <span className={s.statValue}>{Math.round(summary.focusRatio * 100)}%</span>
            <span className={s.statHint}>{summary.sessions} sessions</span>
          </li>
          <li className={s.stat}>
            <span className={s.statLabel}>Longest swim</span>
            <span className={s.statValue}>{formatDuration(summary.longestBlockMin)}</span>
            <span className={s.statHint}>quietest: {summary.quietestDay.dayLong}</span>
          </li>
        </ul>

        <div className={s.weekPair}>
          <section className={s.softCard} aria-labelledby="shore-mix-title">
            <h2 className={s.cardHeading} id="shore-mix-title">
              Where the time went
            </h2>
            <div className={s.mixBar} aria-hidden="true">
              {summary.byTag.map((t) => (
                <span
                  key={t.tag}
                  className={s.mixPart}
                  data-tag={t.tag}
                  style={{ flexGrow: t.minutes }}
                />
              ))}
            </div>
            <ul className={s.mixList}>
              {summary.byTag.map((t) => (
                <li key={t.tag}>
                  <span className={s.chipDotInline} data-tag={t.tag} aria-hidden="true" />
                  <span className={s.mixName}>{TAG_LABEL[t.tag]}</span>
                  <span className={s.mixValue}>
                    {formatDuration(t.minutes)} ·{" "}
                    {Math.round((t.minutes / summary.focusedMin) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className={s.softCard} aria-labelledby="shore-hours-title">
            <h2 className={s.cardHeading} id="shore-hours-title">
              When the tide runs high
            </h2>
            <ol className={s.hours} aria-label="Focus by hour of day">
              {summary.byHour.slice(7, 21).map((minutes, i) => (
                <li
                  key={i}
                  className={s.hourBar}
                  style={{ "--v": hourMax === 0 ? 0 : minutes / hourMax } as CSSProperties}
                >
                  <span className={s.srOnly}>
                    {formatHour(i + 7)}: {formatDuration(minutes)}
                  </span>
                  <span className={s.hourFill} aria-hidden="true" />
                  <span className={s.hourLabel} aria-hidden="true">
                    {(i + 7) % 3 === 1 ? formatHour(i + 7).replace(" ", "") : ""}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section aria-labelledby="shore-notes-title">
          <h2 className={s.cardHeading} id="shore-notes-title">
            Notes in the sand
          </h2>
          <ol className={s.notes}>
            {REVIEW_WEEK.map((d, i) => (
              <li key={d.day} className={s.note} style={{ "--i": i } as CSSProperties}>
                <span className={s.noteDay}>{d.day}</span>
                <span className={s.noteText}>{d.note}</span>
                <span className={s.noteMeta}>
                  {formatDuration(d.focusedMin)} · {d.tasksDone}/{d.tasksPlanned}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
