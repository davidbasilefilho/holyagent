"use client"

import { type CSSProperties, useState } from "react"

import {
  formatClock,
  formatDelta,
  formatDuration,
  formatDurationShort,
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  summarizeWeek,
  TAG_LABEL,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { cx, minutesByHour, TAG_CODE, TAG_COLOR, tagVar } from "./signal-lib"

const SUMMARY = summarizeWeek(REVIEW_WEEK)
const MAX_PLANNED = Math.max(...REVIEW_WEEK.map((d) => Math.max(d.plannedMin, d.focusedMin)))
const HEAT_HOURS = Array.from({ length: 16 }, (_, i) => i + 7)
const HEAT = REVIEW_WEEK.map((day) => minutesByHour(day.blocks))
const PEAK_HOUR = SUMMARY.byHour.indexOf(Math.max(...SUMMARY.byHour))
const BEST_INDEX = REVIEW_WEEK.indexOf(SUMMARY.bestDay)

/** The weekly review as instrument telemetry. */
export function Telemetry({ className }: { readonly className?: string }) {
  const [dayIndex, setDayIndex] = useState(BEST_INDEX)
  const day = REVIEW_WEEK[dayIndex] ?? SUMMARY.bestDay

  return (
    <section className={cx(styles.panel, styles.telemetry, className)} aria-labelledby="sig-tel-title">
      <div className={styles.panelHead}>
        <h2 id="sig-tel-title" className={styles.panelTitle}>
          <span className={styles.panelIndex}>04</span> Telemetry
        </h2>
        <p className={styles.panelMeta}>Last week · Mon—Sun · vs week before</p>
      </div>

      <dl className={styles.totals}>
        <Total
          label="Focused"
          value={formatDurationShort(SUMMARY.focusedMin)}
          delta={SUMMARY.delta.focusedMin}
          before={formatDurationShort(PREVIOUS_WEEK.focusedMin)}
          tone="cyan"
        />
        <Total
          label="Planned"
          value={formatDurationShort(SUMMARY.plannedMin)}
          delta={SUMMARY.delta.plannedMin}
          before={formatDurationShort(PREVIOUS_WEEK.plannedMin)}
        />
        <Total
          label="Tasks"
          value={`${SUMMARY.tasksDone}/${SUMMARY.tasksPlanned}`}
          delta={SUMMARY.delta.tasksDone}
          before={`${PREVIOUS_WEEK.tasksDone}/${PREVIOUS_WEEK.tasksPlanned}`}
        />
        <Total
          label="Ratio"
          value={`${Math.round(SUMMARY.focusRatio * 100)}%`}
          note={`${Math.round(SUMMARY.completion * 100)}% done`}
        />
      </dl>

      <div className={styles.telGrid}>
        <div>
          <h3 className={styles.subTitle}>
            Plan vs focus <span className={styles.legendPlan}>plan</span>{" "}
            <span className={styles.legendFocus}>focus</span>
          </h3>
          <ul className={styles.days} aria-label="Days of last week">
            {REVIEW_WEEK.map((d, i) => (
              <li key={d.day}>
                <button
                  type="button"
                  className={styles.dayRow}
                  aria-pressed={i === dayIndex}
                  onClick={() => setDayIndex(i)}
                  aria-label={`${d.dayLong}: focused ${formatDuration(d.focusedMin)} of ${formatDuration(d.plannedMin)} planned, ${d.tasksDone} of ${d.tasksPlanned} tasks done`}
                >
                  <span className={styles.dayName}>{d.day}</span>
                  <span className={styles.bars} aria-hidden="true">
                    <span className={styles.barPlan} style={{ width: `${(d.plannedMin / MAX_PLANNED) * 100}%` }} />
                    <span
                      className={styles.barFocus}
                      style={{ width: `${(d.focusedMin / MAX_PLANNED) * 100}%`, animationDelay: `${i * 60}ms` }}
                    />
                  </span>
                  <span className={styles.dayNum} aria-hidden="true">
                    {formatDurationShort(d.focusedMin)}
                  </span>
                  <span className={styles.dayTasks} aria-hidden="true">
                    {d.tasksDone}/{d.tasksPlanned}
                  </span>
                  {i === BEST_INDEX ? (
                    <span className={styles.peak} aria-hidden="true">
                      ▲
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className={styles.subTitle}>Focus by hour</h3>
          <p className={styles.srOnly}>
            Across the week, the busiest hour for focus was {formatClock(PEAK_HOUR * 60, "24h")} to{" "}
            {formatClock((PEAK_HOUR + 1) * 60, "24h")}.
          </p>
          <div className={styles.heat} aria-hidden="true">
            <span />
            {HEAT_HOURS.map((h) => (
              <span key={h} className={styles.heatHour}>
                {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
              </span>
            ))}
            {REVIEW_WEEK.map((d, row) => (
              <HeatRow key={d.day} label={d.day.slice(0, 2)} hours={HEAT[row] ?? []} active={row === dayIndex} />
            ))}
          </div>

          <h3 className={styles.subTitle}>Mix</h3>
          <div className={styles.mix} aria-hidden="true">
            {SUMMARY.byTag.map(({ tag, minutes }) => (
              <span
                key={tag}
                style={{ flexGrow: minutes, background: TAG_COLOR[tag] }}
                title={`${TAG_LABEL[tag]} ${formatDuration(minutes)}`}
              />
            ))}
          </div>
          <ul className={styles.mixLegend}>
            {SUMMARY.byTag.map(({ tag, minutes }) => (
              <li key={tag} style={tagVar(tag)}>
                <span className={styles.mixCode}>{TAG_CODE[tag]}</span> {formatDurationShort(minutes)}
                <span className={styles.srOnly}> of {TAG_LABEL[tag]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={styles.dayLog} aria-live="polite">
        <p className={styles.dayLogHead}>
          <span>Log · {day.dayLong}</span>
          <span>
            {formatDurationShort(day.focusedMin)} / {formatDurationShort(day.plannedMin)} ·{" "}
            {day.blocks.length} sessions
          </span>
        </p>
        <p className={styles.dayNote}>{day.note}</p>
        <ol className={styles.dayBlocks}>
          {day.blocks.map((b) => (
            <li key={b.startMin} style={tagVar(b.tag)}>
              <span>
                {formatClock(b.startMin, "24h")}–{formatClock(b.endMin, "24h")}
              </span>
              <span className={styles.mixCode}>{TAG_CODE[b.tag]}</span>
              <span>{formatDurationShort(b.endMin - b.startMin)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function HeatRow({
  label,
  hours,
  active,
}: {
  readonly label: string
  readonly hours: readonly number[]
  readonly active: boolean
}) {
  return (
    <>
      <span className={styles.heatDay} data-active={active ? "" : undefined}>
        {label}
      </span>
      {HEAT_HOURS.map((h) => {
        const v = (hours[h] ?? 0) / 60
        return (
          <span
            key={h}
            className={styles.heatCell}
            data-active={active ? "" : undefined}
            style={{ "--v": v.toFixed(2) } as CSSProperties}
          />
        )
      })}
    </>
  )
}

function Total({
  label,
  value,
  delta,
  before,
  note,
  tone,
}: {
  readonly label: string
  readonly value: string
  readonly delta?: number
  readonly before?: string
  readonly note?: string
  readonly tone?: "cyan"
}) {
  return (
    <div className={styles.total} data-tone={tone}>
      <dt>{label}</dt>
      <dd>
        <span className={styles.totalValue}>{value}</span>
        {delta !== undefined ? (
          <span className={styles.delta} data-dir={delta >= 0 ? "up" : "down"}>
            {formatDelta(delta)}
            <span className={styles.srOnly}> versus {before} the week before</span>
          </span>
        ) : (
          <span className={styles.delta}>{note}</span>
        )}
      </dd>
    </div>
  )
}
