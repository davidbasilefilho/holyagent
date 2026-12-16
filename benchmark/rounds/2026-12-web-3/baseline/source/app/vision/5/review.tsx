import { IconCheck, IconClockExclamation } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { formatDuration, formatDurationShort, PREVIOUS_WEEK, REVIEW_WEEK, type TagId } from "../../../lib/tide"
import styles from "./signal.module.css"
import { TRACKS } from "./tracks"

const ON_TIME_TARGET = 80

const sum = (pick: (day: (typeof REVIEW_WEEK)[number]) => number) =>
  REVIEW_WEEK.reduce((total, day) => total + pick(day), 0)

const WEEK = {
  plannedMin: sum((day) => day.plannedMin),
  focusedMin: sum((day) => day.focusedMin),
  tasksPlanned: sum((day) => day.tasksPlanned),
  tasksDone: sum((day) => day.tasksDone),
  sessions: sum((day) => day.sessions),
}

const BY_TAG = Object.fromEntries(
  TRACKS.map((track) => [track.id, sum((day) => day.byTag[track.id])]),
) as Record<TagId, number>

const SCALE_HOURS = Math.ceil(Math.max(...REVIEW_WEEK.map((day) => day.plannedMin)) / 60)
const SCALE_TICKS = Array.from({ length: SCALE_HOURS / 2 + 1 }, (_, index) => index * 2)
const TRACK_MAX = Math.max(...Object.values(BY_TAG))
const TOP_TRACK = TRACKS.toSorted((a, b) => BY_TAG[b.id] - BY_TAG[a.id])[0]!

const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100))

function signedDuration(minutes: number): string {
  if (minutes === 0) return "No change"
  return `${minutes > 0 ? "+" : "−"}${formatDurationShort(Math.abs(minutes))}`
}

function signedCount(count: number): string {
  if (count === 0) return "No change"
  return `${count > 0 ? "+" : "−"}${Math.abs(count)}`
}

const vars = (values: Record<string, number | string>) => values as CSSProperties

/** The weekly review as a punctuality report: totals, a day-by-day timetable and time per track. */
export function Review() {
  const onTimeWeek = percent(WEEK.tasksDone, WEEK.tasksPlanned)
  const onTimePrevious = percent(PREVIOUS_WEEK.tasksDone, PREVIOUS_WEEK.tasksPlanned)
  const totals = [
    {
      label: "Planned",
      now: formatDurationShort(WEEK.plannedMin),
      before: formatDurationShort(PREVIOUS_WEEK.plannedMin),
      change: signedDuration(WEEK.plannedMin - PREVIOUS_WEEK.plannedMin),
    },
    {
      label: "Focused",
      now: formatDurationShort(WEEK.focusedMin),
      before: formatDurationShort(PREVIOUS_WEEK.focusedMin),
      change: signedDuration(WEEK.focusedMin - PREVIOUS_WEEK.focusedMin),
    },
    {
      label: "Tasks done",
      now: `${WEEK.tasksDone}/${WEEK.tasksPlanned}`,
      before: `${PREVIOUS_WEEK.tasksDone}/${PREVIOUS_WEEK.tasksPlanned}`,
      change: signedCount(WEEK.tasksDone - PREVIOUS_WEEK.tasksDone),
    },
    {
      label: "On time",
      now: `${onTimeWeek}%`,
      before: `${onTimePrevious}%`,
      change: `${onTimeWeek - onTimePrevious > 0 ? "+" : "−"}${Math.abs(onTimeWeek - onTimePrevious)} pts`,
    },
    {
      label: "Sessions",
      now: String(WEEK.sessions),
      before: String(PREVIOUS_WEEK.sessions),
      change: signedCount(WEEK.sessions - PREVIOUS_WEEK.sessions),
    },
  ]

  return (
    <div className={styles.review}>
      <header className={styles.reviewHead}>
        <h2 className={styles.reviewTitle}>Punctuality report</h2>
        <p className={styles.reviewLede}>
          Last week, Monday to Sunday. You focused for {formatDuration(WEEK.focusedMin)} of the{" "}
          {formatDuration(WEEK.plannedMin)} you planned ({percent(WEEK.focusedMin, WEEK.plannedMin)}%) and
          finished {WEEK.tasksDone} of {WEEK.tasksPlanned} tasks. A day runs on time when at least {ON_TIME_TARGET}%
          of its tasks are done.
        </p>
      </header>

      <div className={styles.reviewTop}>
        <section className={styles.reviewPanel} aria-labelledby="v5-totals-title">
          <h3 id="v5-totals-title" className={styles.reviewPanelTitle}>
            Week totals
          </h3>
          <table className={styles.totals}>
            <thead>
              <tr>
                <th scope="col">
                  <span className={styles.srOnly}>Measure</span>
                </th>
                <th scope="col">Last week</th>
                <th scope="col">Week before</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {totals.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className={styles.totalsNow}>{row.now}</td>
                  <td>{row.before}</td>
                  <td>{row.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className={styles.reviewPanel} aria-labelledby="v5-tracks-title">
          <h3 id="v5-tracks-title" className={styles.reviewPanelTitle}>
            Focus by track
          </h3>
          <ul className={styles.trackBars}>
            {TRACKS.map((track) => (
              <li key={track.id} className={styles.trackBar}>
                <span className={styles.trackBarName}>
                  <span className={styles.boardTrackNo} aria-hidden="true">
                    {track.number}
                  </span>
                  <span className={styles.srOnly}>Track {track.number}, </span>
                  {track.name}
                </span>
                <span className={styles.trackBarBed} aria-hidden="true">
                  <span
                    className={styles.trackBarTrain}
                    data-kind={track.id}
                    style={vars({ "--w": BY_TAG[track.id] / TRACK_MAX })}
                  />
                </span>
                <span className={styles.trackBarValue}>
                  {formatDurationShort(BY_TAG[track.id])}
                  <span className={styles.trackBarShare}>
                    {" "}
                    {percent(BY_TAG[track.id], WEEK.focusedMin)}%
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.trackBarsNote}>
            {TOP_TRACK.name} took {percent(BY_TAG[TOP_TRACK.id], WEEK.focusedMin)}% of your focused time. All four
            bars share one scale.
          </p>
        </section>
      </div>

      <section className={styles.reviewPanel} aria-labelledby="v5-timetable-title">
        <div className={styles.timetableHead}>
          <h3 id="v5-timetable-title" className={styles.reviewPanelTitle}>
            Day by day
          </h3>
          <p className={styles.legend} aria-hidden="true">
            <span className={styles.legendItem}>
              <span className={styles.legendPlanned} /> Planned
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendFocused} /> Focused
            </span>
          </p>
        </div>
        <table className={styles.timetable}>
          <caption className={styles.srOnly}>
            Each day of last week: time planned and time focused in hours, tasks done of planned, whether it ran on
            time, and a note.
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.timetableScaleHead}>
                <span className={styles.srOnly}>Planned and focused</span>
                <span className={styles.scale} aria-hidden="true">
                  {SCALE_TICKS.map((hour) => (
                    <span key={hour} className={styles.scaleTick} style={vars({ "--x": hour / SCALE_HOURS })}>
                      {hour}h
                    </span>
                  ))}
                </span>
              </th>
              <th scope="col">Done</th>
              <th scope="col">On time</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {REVIEW_WEEK.map((day) => {
              const onTime = percent(day.tasksDone, day.tasksPlanned)
              const good = onTime >= ON_TIME_TARGET
              return (
                <tr key={day.short} className={styles.timetableRow}>
                  <th scope="row" className={styles.timetableDay}>
                    {day.name}
                  </th>
                  <td className={styles.timetableBars}>
                    <span className={styles.barPair} aria-hidden="true" style={vars({ "--ticks": SCALE_HOURS / 2 })}>
                      <span className={styles.barRow}>
                        <span className={styles.barPlanned} style={vars({ "--w": day.plannedMin / 60 / SCALE_HOURS })} />
                        <span className={styles.barValue}>{formatDurationShort(day.plannedMin)}</span>
                      </span>
                      <span className={styles.barRow}>
                        <span className={styles.barFocused} style={vars({ "--w": day.focusedMin / 60 / SCALE_HOURS })} />
                        <span className={styles.barValue}>{formatDurationShort(day.focusedMin)}</span>
                      </span>
                    </span>
                    <span className={styles.srOnly}>
                      Planned {formatDuration(day.plannedMin)}, focused {formatDuration(day.focusedMin)}
                    </span>
                  </td>
                  <td className={styles.timetableDone}>
                    <span className={styles.cellLabel} aria-hidden="true">
                      Done{" "}
                    </span>
                    {day.tasksDone} of {day.tasksPlanned}
                  </td>
                  <td className={styles.timetableOnTime}>
                    <span className={styles.onTime} data-good={good ? "" : undefined}>
                      {good ? (
                        <IconCheck aria-hidden="true" size={16} stroke={3} />
                      ) : (
                        <IconClockExclamation aria-hidden="true" size={16} stroke={2.25} />
                      )}
                      {onTime}% {good ? "on time" : "late"}
                    </span>
                  </td>
                  <td className={styles.timetableNote}>
                    {day.note}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
