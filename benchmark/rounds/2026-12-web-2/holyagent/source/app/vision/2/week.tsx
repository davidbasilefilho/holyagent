"use client"

/** The weekly review, "Tides of the week": seven small dials around the totals, a wave chart and notes. */

import { Meter } from "@base-ui/react/meter"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconMoon, IconTrendingDown, IconTrendingUp } from "@tabler/icons-react"
import { useState, type CSSProperties } from "react"

import {
  DAY_END_MIN,
  PREVIOUS_WEEK_TOTALS,
  REVIEW_WEEK,
  TAGS,
  TAG_LABELS,
  weekTotals,
  type ReviewDay,
} from "../../_tide/data"
import { formatDuration, speakDuration } from "../../_tide/time"
import { END_DEG, START_DEG, TAG_COLOR, minuteToDeg, polar } from "./geometry"
import { TagGlyph, tagStyle } from "./ui"
import { WaveChart } from "./wave-chart"
import styles from "./week.module.css"

const DIAL = 100
const MID = DIAL / 2

/** A thin arc on a 100-unit dial between two angles. */
function dialArc(radius: number, fromDeg: number, toDeg: number): string {
  const from = polar(radius, fromDeg, MID)
  const to = polar(radius, toDeg, MID)
  const large = toDeg - fromDeg > 180 ? 1 : 0
  return `M${from.x.toFixed(2)} ${from.y.toFixed(2)}A${radius} ${radius} 0 ${large} 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`
}

const WINDOW_RING = dialArc(40, START_DEG, END_DEG)

function DayDial({ day, index }: { readonly day: ReviewDay; readonly index: number }) {
  const ratio = day.plannedMin === 0 ? 0 : Math.min(1, day.focusedMin / day.plannedMin)
  const gaugeEnd = START_DEG + ratio * (END_DEG - START_DEG)
  return (
    <svg className={styles.dayDial} viewBox={`0 0 ${DIAL} ${DIAL}`} aria-hidden="true">
      <path className={styles.dialTrack} d={WINDOW_RING} strokeWidth={9} />
      {day.blocks.map((block) => {
        // A hair off each end keeps neighbouring blocks from fusing into one.
        const from = minuteToDeg(block.startMin) + 0.5
        const to = minuteToDeg(Math.min(DAY_END_MIN, block.startMin + block.durationMin)) - 0.5
        if (to <= from) return null
        return (
          <path
            key={`${block.startMin}-${block.tag}`}
            className={styles.dialBlock}
            d={dialArc(40, from, to)}
            stroke={TAG_COLOR[block.tag]}
            strokeWidth={9}
            pathLength={1}
            style={{ "--delay": `${index * 70}ms` } as CSSProperties}
          />
        )
      })}
      <path className={styles.gaugeTrack} d={dialArc(29, START_DEG, END_DEG)} strokeWidth={2.5} />
      <path
        className={styles.gauge}
        d={dialArc(29, START_DEG, Math.max(START_DEG + 0.5, gaugeEnd))}
        strokeWidth={2.5}
        pathLength={1}
        style={{ "--delay": `${index * 70 + 200}ms` } as CSSProperties}
      />
      <text className={styles.dialName} x={MID} y={MID} textAnchor="middle" dominantBaseline="central">
        {day.day}
      </text>
    </svg>
  )
}

function percentChange(current: number, previous: number): number {
  return Math.round(((current - previous) / previous) * 100)
}

function dayLabel(day: ReviewDay): string {
  return `${day.dayLong}: ${speakDuration(day.focusedMin)} focused of ${speakDuration(day.plannedMin)} planned, ${day.tasksDone} of ${day.tasksPlanned} tasks done`
}

function Energy({ level }: { readonly level: number }) {
  return (
    <span className={styles.energy}>
      <span className={styles.energyLabel}>Energy</span>
      <span className={styles.srOnly}>{level} of 5</span>
      {[1, 2, 3, 4, 5].map((step) => (
        <IconMoon
          key={step}
          size={16}
          stroke={1.7}
          className={styles.energyMoon}
          data-lit={step <= level ? "" : undefined}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

export function Week() {
  const week = REVIEW_WEEK
  const totals = weekTotals(week)
  const previous = PREVIOUS_WEEK_TOTALS
  const [openDay, setOpenDay] = useState<string | null>(null)
  const focusChange = percentChange(totals.focusedMin, previous.focusedMin)
  const taskChange = totals.tasksDone - previous.tasksDone
  const planShare = Math.round((totals.focusedMin / totals.plannedMin) * 100)
  const day = week.find((entry) => entry.day === openDay) ?? null
  const TrendIcon = focusChange >= 0 ? IconTrendingUp : IconTrendingDown
  const longest = day === null ? 0 : Math.max(...day.blocks.map((block) => block.durationMin))

  return (
    <div className={styles.week}>
      <div className={styles.weekHead}>
        <h2 className={styles.viewTitle}>Tides of the week</h2>
        <p className={styles.viewMeta}>Monday to Sunday, the seven days before today</p>
      </div>

      <div className={styles.orbitCell}>
        <div className={styles.orbit}>
          <svg className={styles.orbitLine} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx={50} cy={50} r={36} />
          </svg>
          <section className={styles.totals} aria-labelledby="mp-totals-title">
            <h3 id="mp-totals-title" className={styles.label}>
              Focused this week
            </h3>
            <p className={styles.bigTime}>{formatDuration(totals.focusedMin)}</p>
            <p className={styles.totalsLine}>
              of {formatDuration(totals.plannedMin)} planned, {planShare}%
            </p>
            <p className={styles.delta} data-down={focusChange < 0 ? "" : undefined}>
              <TrendIcon size={17} stroke={1.8} aria-hidden="true" />
              <span>
                {focusChange >= 0 ? "+" : "−"}
                {Math.abs(focusChange)}% on last week
              </span>
              <span className={styles.srOnly}>
                , {focusChange >= 0 ? "up" : "down"} from {speakDuration(previous.focusedMin)} the
                week before
              </span>
            </p>
            <p className={styles.totalsFine}>
              {totals.tasksDone} of {totals.tasksPlanned} tasks done,{" "}
              {taskChange >= 0 ? `${taskChange} more` : `${Math.abs(taskChange)} fewer`} than last week
            </p>
          </section>
          <ToggleGroup
            className={styles.days}
            aria-label="Days of the week, choose one to read its note"
            value={openDay === null ? [] : [openDay]}
            onValueChange={(next) => setOpenDay(next[0] ?? null)}
          >
            {week.map((entry, index) => (
              <Toggle
                key={entry.day}
                value={entry.day}
                className={styles.dayToggle}
                aria-label={dayLabel(entry)}
                style={{ "--i": index } as CSSProperties}
              >
                <DayDial day={entry} index={index} />
                <span className={styles.dayCaption}>{formatDuration(entry.focusedMin)}</span>
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        <ul className={styles.tagKey} aria-label="Focus time by kind">
          {TAGS.map((tag) => (
            <li key={tag} className={styles.tagKeyItem} style={tagStyle(tag)}>
              <TagGlyph tag={tag} size={15} />
              <span>{TAG_LABELS[tag]}</span>
              <span className={styles.tagKeyTime}>{formatDuration(totals.focusByTag[tag])}</span>
            </li>
          ))}
        </ul>
        <p className={styles.orbitNote}>
          Each dial runs from 07:00 to 22:00, its colored arcs are focus blocks, and the inner ring
          is how much of the day&rsquo;s plan was focused.
        </p>
      </div>

      <div className={styles.details}>
        <WaveChart week={week} />

        <section className={styles.done} aria-labelledby="mp-done-title">
          <h3 id="mp-done-title" className={styles.label}>
            Tasks done per day
          </h3>
          <ul className={styles.doneList}>
            {week.map((entry, index) => (
              <li key={entry.day} className={styles.doneRow}>
                <span className={styles.doneDay}>{entry.day}</span>
                <Meter.Root
                  className={styles.meter}
                  value={entry.tasksDone}
                  min={0}
                  max={entry.tasksPlanned}
                  aria-label={`${entry.dayLong} tasks done`}
                  getAriaValueText={() => `${entry.tasksDone} of ${entry.tasksPlanned} tasks done`}
                >
                  <Meter.Track className={styles.meterTrack}>
                    <Meter.Indicator
                      className={styles.meterFill}
                      style={{ "--delay": `${index * 60}ms` } as CSSProperties}
                    />
                  </Meter.Track>
                </Meter.Root>
                <span className={styles.doneCount}>
                  {entry.tasksDone}
                  <span className={styles.doneOf}>/{entry.tasksPlanned}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={styles.note}
          aria-live="polite"
          aria-label="Note for the chosen day"
          data-open={day === null ? undefined : ""}
        >
          {day === null ? (
            <p className={styles.noteHint}>Choose a day dial to read how it went.</p>
          ) : (
            <>
              <div className={styles.noteHead}>
                <h3 className={styles.noteDay}>{day.dayLong}</h3>
                <Energy level={day.energy} />
              </div>
              <p className={styles.noteText}>&ldquo;{day.note}&rdquo;</p>
              <dl className={styles.noteStats}>
                <div>
                  <dt>Focused</dt>
                  <dd>{formatDuration(day.focusedMin)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{formatDuration(day.plannedMin)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {day.tasksDone}/{day.tasksPlanned}
                  </dd>
                </div>
                <div>
                  <dt>Longest block</dt>
                  <dd>{formatDuration(longest)}</dd>
                </div>
              </dl>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
