"use client"

import { IconCheck } from "@tabler/icons-react"
import { Fragment, useState } from "react"

import type { ReviewDay } from "../../../lib/tide/data"
import { durationLong, monthDay } from "../../../lib/tide/format"
import type { TideState } from "../../../lib/tide/store"
import { cx, hm, pebbleRadius, weekRange } from "./util"

import s from "./shoreline.module.css"

interface ReviewProps {
  readonly state: TideState | null
  readonly reduced: boolean
}

const PLACEHOLDER_DAYS = 7

/** The week as a tide chart: seven slim shorelines, each showing how far the water reached. */
export function Review({ state }: ReviewProps) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const week = state?.week ?? []
  const totals = state?.totals ?? null

  // The chart spans the hours the week was lived in, on whole hours.
  let first = 7 * 60
  let last = 22 * 60
  if (week.length > 0) {
    const starts = week.flatMap((day) => day.tasks.map((task) => task.start))
    const ends = week.flatMap((day) => day.tasks.map((task) => task.start + task.duration))
    first = Math.floor(Math.min(...starts) / 60) * 60
    last = Math.ceil(Math.max(...ends) / 60) * 60
  }
  const length = last - first
  const at = (minute: number) => `${((minute - first) / length) * 100}%`
  const hours: number[] = []
  for (let minute = first; minute <= last; minute += 60) hours.push(minute / 60)

  const firstDay = week[0]
  const lastDay = week.at(-1)

  return (
    <div className={s.review}>
      <div className={s.reviewIntro}>
        <h2 className={s.reviewTitle}>
          {firstDay && lastDay ? weekRange(firstDay.date, lastDay.date) : "The past week"}
        </h2>
        {totals ? (
          <>
            <p className={s.reviewSummary}>
              The water reached {hm(totals.focused)} of the {hm(totals.planned)} you set.{" "}
              {totals.done} of {totals.total} tasks were done, and {totals.bestDay.weekday} ran
              highest.
            </p>
            <p className={s.reviewAside}>
              {totals.onTime} began on time, {totals.delayed} began late and {totals.cancelled}{" "}
              never started.
            </p>
          </>
        ) : (
          <p className={s.reviewSummary}>{"\u00a0"}</p>
        )}
      </div>

      <div className={s.chart}>
        <div className={s.chartScale} aria-hidden>
          <span />
          <span className={s.chartHours}>
            {hours.map((h) => (
              <span
                key={h}
                className={cx(s.chartHour, h % 3 !== 0 && s.chartHourMinor)}
                style={{ left: at(h * 60) }}
              >
                {h % 3 === 0 ? h : ""}
              </span>
            ))}
          </span>
          <span />
        </div>
        <ol className={s.days} aria-label="Each day of the past week">
          {week.length === 0
            ? Array.from({ length: PLACEHOLDER_DAYS }, (_, index) => (
                <li key={index} className={s.dayItem}>
                  <div className={s.dayRow} aria-hidden>
                    <span className={s.dayName}>{"\u00a0"}</span>
                    <span className={s.dayBand} />
                    <span className={s.tally}>{"\u00a0"}</span>
                  </div>
                </li>
              ))
            : week.map((day, index) => (
                <DayRow
                  key={day.key}
                  day={day}
                  index={index}
                  at={at}
                  length={length}
                  open={openKey === day.key}
                  onToggle={() => setOpenKey((current) => (current === day.key ? null : day.key))}
                />
              ))}
        </ol>
        <ul className={s.legend} aria-label="How to read the chart">
          <li>
            <span className={cx(s.legendSwatch, s.legendDry)} aria-hidden />
            set
          </li>
          <li>
            <span className={cx(s.legendSwatch, s.legendWater)} aria-hidden />
            reached by the tide
          </li>
          <li>
            <span className={s.legendDoneMark} aria-hidden>
              <IconCheck className={s.legendCheck} size={11} stroke={2.6} />
              <span className={cx(s.legendSwatch, s.legendDone)} />
            </span>
            done
          </li>
          <li>
            <span className={cx(s.legendSwatch, s.legendNever)} aria-hidden />
            never started
          </li>
        </ul>
      </div>
    </div>
  )
}

interface DayRowProps {
  readonly day: ReviewDay
  readonly index: number
  readonly at: (minute: number) => string
  readonly length: number
  readonly open: boolean
  readonly onToggle: () => void
}

function DayRow({ day, index, at, length, open, onToggle }: DayRowProps) {
  const noteId = `shore-note-${day.key}`
  const label = `${day.weekday}, ${monthDay(day.date)}. ${durationLong(day.focused)} focused of ${durationLong(day.planned)} set. ${day.done} of ${day.total} tasks done.`

  return (
    <li className={s.dayItem}>
      <button
        type="button"
        className={cx(s.dayRow, open && s.dayRowOpen)}
        aria-expanded={open}
        aria-controls={noteId}
        aria-label={label}
        onClick={onToggle}
        style={{ "--row": index } as never}
      >
        <span className={s.dayName} aria-hidden>
          {day.short}
          <span className={s.dayDate}>{day.date.getDate()}</span>
        </span>
        <span className={s.dayBand} aria-hidden>
          <span className={s.dayLine} />
          {day.tasks.map((task) => (
            <Fragment key={task.id}>
              <span
                className={cx(
                  s.slimStone,
                  task.done && s.slimDone,
                  task.status === "cancelled" && s.slimNever,
                )}
                style={{
                  left: at(task.start),
                  width: `calc(${(task.duration / length) * 100}% - 2px)`,
                  borderRadius: pebbleRadius(task.id, 18),
                  ...({ "--at": parseFloat(at(task.start)) / 100 } as object),
                }}
              >
                <span
                  className={s.slimWater}
                  style={{ width: `${Math.min(1, task.focused / task.duration) * 100}%` }}
                />
              </span>
              {task.done ? (
                <IconCheck
                  aria-hidden
                  className={s.slimCheck}
                  size={11}
                  stroke={2.6}
                  style={{ left: at(task.start + task.duration / 2) }}
                />
              ) : null}
            </Fragment>
          ))}
        </span>
        <span className={s.tally} aria-hidden>
          <span className={s.tallyMain}>
            {hm(day.focused)}
            <span className={s.tallyOf}> of {hm(day.planned)}</span>
          </span>
          <span className={s.tallyDone}>
            {day.done} of {day.total} done
          </span>
        </span>
      </button>
      <div id={noteId} className={cx(s.note, open && s.noteOpen)} hidden={!open}>
        <p className={s.noteText}>{day.note}</p>
        <ul className={s.noteTasks}>
          {day.tasks.map((task) => (
            <li key={task.id} className={s.noteTask}>
              <span className={s.noteTaskTitle}>{task.title}</span>
              <span className={s.noteTaskMeta}>
                {task.status === "cancelled"
                  ? "never started"
                  : `${hm(task.focused)} of ${hm(task.duration)}, ${task.status}${task.done ? ", done" : ""}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}
