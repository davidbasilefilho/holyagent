import { PAST_WEEK } from "../../tide/data"
import { formatClockPadded, pastStatus, summarizeWeek, type PastStatus } from "../../tide/time"
import { durationCode } from "./format"

import styles from "./departures.module.css"

const TONE: Record<PastStatus, "go" | "late" | "quiet"> = {
  "on time": "go",
  delayed: "late",
  cancelled: "quiet",
}

const week = summarizeWeek(PAST_WEEK)
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`

/**
 * The operator's log: last week's services day by day, scheduled against actual departure and
 * planned against focused length, each marked on time, delayed or cancelled, with the week's
 * totals at the foot.
 */
export function OperatorsLog() {
  const best = PAST_WEEK[week.bestDay]
  const weakest = PAST_WEEK[week.weakestDay]
  return (
    <section className={styles.log} aria-labelledby="log-heading">
      <h2 id="log-heading" className={styles.logHeading}>
        Operator&apos;s log
      </h2>
      <p className={styles.logLede}>
        Last week, Monday to Sunday. Each task&apos;s scheduled departure against when it really
        left, and its planned length against the focus it got.
      </p>
      <div className={styles.logFrame}>
        <table className={styles.logTable}>
          <caption className={styles.sr}>
            Last week&apos;s tasks by day, with scheduled and actual start, planned and focused
            length, and status
          </caption>
          <thead>
            <tr>
              <th scope="col" className={styles.logTime}>
                <span>Sched</span>
                <span className={styles.logSub}>Actual</span>
              </th>
              <th scope="col">Task</th>
              <th scope="col" className={styles.logDur}>
                <span>Plan</span>
                <span className={styles.logSub}>Focus</span>
              </th>
              <th scope="col" className={styles.logStatus}>
                Status
              </th>
            </tr>
          </thead>
          {PAST_WEEK.map((day, index) => {
            const summary = week.days[index]
            return (
              <tbody key={day.weekday}>
                <tr className={styles.dayRow}>
                  <th scope="rowgroup" colSpan={4}>
                    <span className={styles.dayName}>{day.weekday}</span>
                    {summary === undefined ? null : (
                      <span className={styles.daySum}>
                        {summary.tasksDone} of {summary.tasksPlanned} done, focus{" "}
                        <span className={styles.mono}>{durationCode(summary.focusedMinutes)}</span>{" "}
                        of{" "}
                        <span className={styles.mono}>{durationCode(summary.plannedMinutes)}</span>
                      </span>
                    )}
                    <span className={styles.remark}>{day.remark}</span>
                  </th>
                </tr>
                {day.tasks.map((task) => {
                  const status = pastStatus(task)
                  return (
                    <tr key={`${task.title}-${task.start}`}>
                      <td className={styles.logTime}>
                        <span className={styles.mono}>
                          <span className={styles.sr}>Scheduled </span>
                          {formatClockPadded(task.start)}
                        </span>
                        <span className={styles.logSub}>
                          <span className={styles.sr}>, actual </span>
                          {task.actualStart === null ? (
                            <>
                              <span aria-hidden="true">--:--</span>
                              <span className={styles.sr}>none</span>
                            </>
                          ) : (
                            formatClockPadded(task.actualStart)
                          )}
                        </span>
                      </td>
                      <td className={styles.logName}>{task.title}</td>
                      <td className={styles.logDur}>
                        <span className={styles.mono}>
                          <span className={styles.sr}>Planned </span>
                          {durationCode(task.minutes)}
                        </span>
                        <span className={styles.logSub}>
                          <span className={styles.sr}>, focused </span>
                          {durationCode(task.focused)}
                        </span>
                      </td>
                      <td className={styles.logStatus} data-tone={TONE[status]}>
                        {status}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
          <tfoot>
            <tr>
              <th scope="row" className={styles.logTime}>
                Week
              </th>
              <td className={styles.logName}>
                {week.tasksDone} of {week.tasksPlanned} done, {percent(week.ratio)} of plan focused
              </td>
              <td className={styles.logDur}>
                <span className={styles.mono}>
                  <span className={styles.sr}>Planned </span>
                  {durationCode(week.plannedMinutes)}
                </span>
                <span className={styles.logSub}>
                  <span className={styles.sr}>, focused </span>
                  {durationCode(week.focusedMinutes)}
                </span>
              </td>
              <td className={styles.logStatus}>
                <span data-tone="go">{week.onTime} on time</span>
                <span data-tone="late">{week.delayed} delayed</span>
                <span data-tone="quiet">{week.cancelled} cancelled</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {best === undefined || weakest === undefined ? null : (
        <p className={styles.logLede}>
          Best run: {best.weekday}, {percent(week.days[week.bestDay]?.ratio ?? 0)} of plan focused.
          Weakest: {weakest.weekday}, {percent(week.days[week.weakestDay]?.ratio ?? 0)}.
        </p>
      )}
    </section>
  )
}
