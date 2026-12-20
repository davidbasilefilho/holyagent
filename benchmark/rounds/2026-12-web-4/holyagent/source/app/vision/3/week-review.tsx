"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useId, useState } from "react"

import { PAST_WEEK, type PastDay, type PastTask } from "../../tide/data"
import { formatClock, formatDuration, pastStatus, summarizeWeek } from "../../tide/time"
import { arcPath, bands, MIDNIGHT, sectorPath, segments, WAKE_FROM, WAKE_TO } from "./geometry"

import styles from "./review.module.css"

const WEEK = summarizeWeek(PAST_WEEK)
const C = 100
const BANDS = bands(200)
const EDGE = {
  wake: {
    inner: BANDS.wake.mid - BANDS.wake.width / 2,
    outer: BANDS.wake.mid + BANDS.wake.width / 2,
  },
  night: {
    inner: BANDS.night.mid - BANDS.night.width / 2,
    outer: BANDS.night.mid + BANDS.night.width / 2,
  },
}

/** Minutes as hours with one decimal, such as "4.6". */
function hours(minutes: number): string {
  return (Math.round(minutes / 6) / 10).toFixed(1)
}

function started(task: PastTask): string {
  const status = pastStatus(task)
  if (status === "cancelled" || task.actualStart === null) return "not started"
  if (status === "on time") return "on time"
  return `${formatDuration(task.actualStart - task.start)} late`
}

/** One past day as a small dial: planned arcs as outlines, focused time as solid shade. */
function SmallDial({ day, index }: { readonly day: PastDay; readonly index: number }) {
  const maskId = `wind-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  return (
    <svg className={styles.dial} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
          <path
            className={styles.wind}
            style={{ animationDelay: `${index * 120}ms` }}
            d={arcPath(C, 60, MIDNIGHT, MIDNIGHT + 359.9)}
            strokeWidth={130}
            pathLength={1}
          />
        </mask>
      </defs>
      <path
        className={styles.trackWake}
        d={arcPath(C, BANDS.wake.mid, WAKE_FROM, WAKE_TO)}
        strokeWidth={BANDS.wake.width}
      />
      <path
        className={styles.trackNight}
        d={arcPath(C, BANDS.night.mid, WAKE_TO, WAKE_FROM + 360)}
        strokeWidth={BANDS.night.width}
      />
      <g mask={`url(#${maskId})`}>
        {day.tasks.map((task) =>
          task.actualStart === null || task.focused === 0
            ? null
            : segments(task.actualStart, task.actualStart + task.focused, 0.6).map((piece) => (
                <path
                  key={`f${task.title}${piece.a0}`}
                  className={styles.focused}
                  d={arcPath(C, BANDS[piece.band].mid, piece.a0, piece.a1)}
                  strokeWidth={BANDS[piece.band].width}
                />
              )),
        )}
        {day.tasks.map((task) =>
          segments(task.start, task.start + task.minutes, 0.6).map((piece) => (
            <path
              key={`p${task.title}${piece.a0}`}
              className={styles.planned}
              d={sectorPath(C, EDGE[piece.band].inner, EDGE[piece.band].outer, piece.a0, piece.a1)}
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
      </g>
    </svg>
  )
}

/** The past week: seven small dials in one even line, with the week's totals above. */
export function WeekReview() {
  const [dayIndex, setDayIndex] = useState(0)
  const best = PAST_WEEK[WEEK.bestDay]
  const weakest = PAST_WEEK[WEEK.weakestDay]
  return (
    <div className={styles.review}>
      <h2 className={styles.heading}>last week</h2>
      <dl className={styles.totals}>
        <div className={styles.total}>
          <dt className={styles.totalLabel}>hours focused</dt>
          <dd className={styles.totalFigure}>{hours(WEEK.focusedMinutes)}</dd>
        </div>
        <div className={styles.total}>
          <dt className={styles.totalLabel}>hours planned</dt>
          <dd className={styles.totalFigure}>{hours(WEEK.plannedMinutes)}</dd>
        </div>
        <div className={styles.total}>
          <dt className={styles.totalLabel}>tasks done</dt>
          <dd className={styles.totalFigure}>
            {WEEK.tasksDone}
            <span className={styles.totalOf}> of {WEEK.tasksPlanned}</span>
          </dd>
        </div>
        <div className={styles.total}>
          <dt className={styles.totalLabel}>plan kept</dt>
          <dd className={styles.totalFigure}>
            {Math.round(WEEK.ratio * 100)}
            <span className={styles.totalOf}>%</span>
          </dd>
        </div>
      </dl>
      <p className={styles.note}>
        steadiest on {best?.weekday.toLowerCase() ?? ""}, thinnest on{" "}
        {weakest?.weekday.toLowerCase() ?? ""}
      </p>

      <Tabs.Root
        className={styles.days}
        value={dayIndex}
        onValueChange={(value) => setDayIndex(typeof value === "number" ? value : 0)}
      >
        <p className={styles.legend} aria-hidden="true">
          <span className={styles.legendPlanned} /> planned
          <span className={styles.legendFocused} /> focused
          <span className={styles.legendUnit}>figures: hours focused</span>
        </p>
        <Tabs.List className={styles.dayList} aria-label="days of last week">
          {PAST_WEEK.map((day, index) => {
            const summary = WEEK.days[index]
            return (
              <Tabs.Tab key={day.weekday} value={index} className={styles.dayTab}>
                <span className={styles.dayName}>{day.short.toLowerCase()}</span>
                <SmallDial day={day} index={index} />
                <span className={styles.dayFigure}>{hours(summary?.focusedMinutes ?? 0)}</span>
                <span className={styles.srOnly}>
                  {` hours focused of ${hours(summary?.plannedMinutes ?? 0)} planned`}
                </span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {PAST_WEEK.map((day, index) => {
          const summary = WEEK.days[index]
          return (
            <Tabs.Panel key={day.weekday} value={index} className={styles.dayPanel}>
              <h3 className={styles.dayTitle}>{day.weekday.toLowerCase()}</h3>
              <p className={styles.remark}>{day.remark}</p>
              <p className={styles.daySums}>
                {formatDuration(summary?.focusedMinutes ?? 0)} focused of{" "}
                {formatDuration(summary?.plannedMinutes ?? 0)} planned, {summary?.tasksDone ?? 0} of{" "}
                {summary?.tasksPlanned ?? 0} done
              </p>
              <table className={styles.table}>
                <caption
                  className={styles.srOnly}
                >{`${day.weekday}: each task, planned and as it went`}</caption>
                <thead>
                  <tr>
                    <th scope="col">planned</th>
                    <th scope="col">task</th>
                    <th scope="col">focused</th>
                    <th scope="col">started</th>
                  </tr>
                </thead>
                <tbody>
                  {day.tasks.map((task) => (
                    <tr key={task.title} data-undone={task.done ? undefined : ""}>
                      <td className={styles.num}>
                        {formatClock(task.start)}
                        <span className={styles.cellSub}>{formatDuration(task.minutes)}</span>
                      </td>
                      <th scope="row" className={styles.taskCell}>
                        {task.title}
                        {task.done ? null : <span className={styles.cellSub}>not finished</span>}
                      </th>
                      <td className={styles.num}>
                        {task.focused === 0 ? "none" : formatDuration(task.focused)}
                      </td>
                      <td>{started(task)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
    </div>
  )
}
