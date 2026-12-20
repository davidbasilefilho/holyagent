"use client"

/**
 * The operator's log: the past seven days in the board's columns, each day a line that opens to
 * its services with scheduled against actual time, and a totals line at the foot.
 */

import { Meter } from "@base-ui/react/meter"
import { IconChevronDown } from "@tabler/icons-react"
import { Fragment, useState } from "react"

import type { ReviewDay, ReviewTotals } from "../../../lib/tide/data"
import { clock24, durationLong, monthDay, numberWord } from "../../../lib/tide/format"
import type { TideState } from "../../../lib/tide/store"
import styles from "./departures.module.css"
import { FlapText } from "./Flap"
import { dur4, REVIEW_STATUS, STATUS_WORD, upper } from "./model"

const SEGMENTS = 10

function dayStatus(day: ReviewDay): { word: string; status: "ontime" | "delayed" | "cancelled"; spoken: string } {
  const delayed = day.tasks.filter((task) => task.status === "delayed").length
  const cancelled = day.tasks.filter((task) => task.status === "cancelled").length
  if (delayed > 0) return { word: `${delayed} DELAYED`, status: "delayed", spoken: `${numberWord(delayed)} delayed` }
  if (cancelled > 0) {
    return { word: `${cancelled} CANCELLED`, status: "cancelled", spoken: `${numberWord(cancelled)} cancelled` }
  }
  return { word: "ON TIME", status: "ontime", spoken: "all on time" }
}

function share(day: { planned: number; focused: number }): number {
  return day.planned > 0 ? Math.round((day.focused / day.planned) * 100) : 0
}

function Gauge({ value, label }: { readonly value: number; readonly label: string }) {
  const lit = Math.round((value / 100) * SEGMENTS)
  return (
    <Meter.Root className={styles.gauge} value={value} aria-label={label} aria-valuetext={`${value}% focused`}>
      {Array.from({ length: SEGMENTS }, (_, index) => (
        // oxlint-disable-next-line react/no-array-index-key
        <span key={index} className={styles.gaugeCell} data-lit={index < lit ? "" : undefined} />
      ))}
    </Meter.Root>
  )
}

export function Log({ state }: { readonly state: TideState | null }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const week = state?.week ?? []
  const totals: ReviewTotals | null = state?.totals ?? null
  const allOpen = week.length > 0 && week.every((day) => open.has(day.key))
  const first = week[0]
  const last = week.at(-1)

  function toggle(key: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <section className={styles.log} aria-labelledby="v2-log-title">
      <div className={styles.logHead}>
        <h2 id="v2-log-title" className={styles.logTitle}>
          Operator’s log
        </h2>
        <span className={styles.logRange}>
          {first && last ? `${upper(monthDay(first.date))} – ${upper(monthDay(last.date))}` : ""}
        </span>
        <button
          type="button"
          className={styles.secondary}
          disabled={!state}
          aria-pressed={allOpen}
          onClick={() => setOpen(allOpen ? new Set() : new Set(week.map((day) => day.key)))}
        >
          {allOpen ? "Fold all days" : "Open all days"}
        </button>
      </div>

      <div className={styles.logScroll}>
        <table className={styles.logTable}>
          <caption className="sr-only">
            The past seven days: each day’s services with scheduled and actual times, planned and
            focused minutes, and whether they left on time, delayed or were cancelled.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={styles.lcSched}>
                Sched
              </th>
              <th scope="col" className={`${styles.lAct} ${styles.lcAct}`}>
                Actual
              </th>
              <th scope="col">Service</th>
              <th scope="col" className={`${styles.lPlan} ${styles.lcPlan}`}>
                Plan
              </th>
              <th scope="col" className={`${styles.lFocus} ${styles.lcFocus}`}>
                Focus
              </th>
              <th scope="col" className={styles.lcStatus}>
                Status
              </th>
            </tr>
          </thead>
          {week.map((day, dayIndex) => {
            const expanded = open.has(day.key)
            const status = dayStatus(day)
            const cancelled = day.tasks.filter((task) => task.status === "cancelled").length
            const delay = dayIndex * 60
            const best = totals?.bestDay.key === day.key
            return (
              <tbody key={day.key} className={styles.logDay} data-open={expanded ? "" : undefined}>
                <tr className={styles.dayRow}>
                  <th scope="rowgroup" className={styles.dayCell}>
                    <button
                      type="button"
                      className={styles.dayButton}
                      aria-expanded={expanded}
                      aria-controls={`v2-log-${day.key}`}
                      onClick={() => toggle(day.key)}
                    >
                      <IconChevronDown aria-hidden="true" size="1em" stroke={2.5} className={styles.chevron} />
                      <FlapText text={upper(day.short)} delay={delay} label={`${day.weekday} ${monthDay(day.date)}`} />
                    </button>
                  </th>
                  <td className={styles.lAct}>
                    <FlapText text={String(day.date.getDate()).padStart(2, "0")} cells={2} delay={delay + 40} label={null} />
                  </td>
                  <td>
                    <span className={styles.daySummary}>
                      <FlapText
                        text={`${day.total} SERVICES · ${day.done} ARRIVED${cancelled ? ` · ${cancelled} CANCELLED` : ""}`}
                        delay={delay + 60}
                        step={8}
                        label={`${numberWord(day.total)} services, ${numberWord(day.done)} done`}
                      />
                      {best ? <span className={styles.best}>Best day</span> : null}
                    </span>
                    <span className={styles.logMeta}>
                      {`Plan ${dur4(day.planned).trim()} · focus ${dur4(day.focused).trim()}`}
                    </span>
                    <Gauge value={share(day)} label={`${day.weekday}, share of planned time focused`} />
                  </td>
                  <td className={styles.lPlan}>
                    <FlapText text={dur4(day.planned)} cells={4} delay={delay + 120} label={durationLong(day.planned)} />
                  </td>
                  <td className={styles.lFocus}>
                    <FlapText text={dur4(day.focused)} cells={4} delay={delay + 160} label={durationLong(day.focused)} />
                  </td>
                  <td className={styles.lStatus} data-status={status.status}>
                    <FlapText text={status.word} delay={delay + 200} label={status.spoken} />
                  </td>
                </tr>
                {expanded ? (
                  <>
                    {day.tasks.map((task, index) => {
                      const st = REVIEW_STATUS[task.status]
                      const d = index * 45
                      return (
                        <tr key={task.id} className={styles.serviceRow} id={index === 0 ? `v2-log-${day.key}` : undefined}>
                          <td>
                            <FlapText text={clock24(task.start)} cells={5} delay={d} label={clock24(task.start)} />
                          </td>
                          <td className={styles.lAct}>
                            <FlapText
                              text={task.actualStart === null ? "--:--" : clock24(task.actualStart)}
                              cells={5}
                              delay={d + 30}
                              label={task.actualStart === null ? "never started" : clock24(task.actualStart)}
                            />
                          </td>
                          <td>
                            <span className={styles.serviceName}>
                              <FlapText text={upper(task.title)} delay={d + 50} step={8} label={task.title} />
                            </span>
                            <span className={styles.logMeta}>
                              {`Act ${task.actualStart === null ? "--:--" : clock24(task.actualStart)} · plan ${dur4(task.duration).trim()} · focus ${dur4(task.focused).trim()}`}
                            </span>
                          </td>
                          <td className={styles.lPlan}>
                            <FlapText text={dur4(task.duration)} cells={4} delay={d + 80} label={durationLong(task.duration)} />
                          </td>
                          <td className={styles.lFocus}>
                            <FlapText text={dur4(task.focused)} cells={4} delay={d + 110} label={durationLong(task.focused)} />
                          </td>
                          <td className={styles.lStatus} data-status={st}>
                            <FlapText text={STATUS_WORD[st]} delay={d + 140} label={task.status} />
                          </td>
                        </tr>
                      )
                    })}
                    <tr className={styles.remarkRow}>
                      <td colSpan={6}>
                        <span className={styles.remarkLabel}>Remarks</span> {day.note}
                      </td>
                    </tr>
                  </>
                ) : null}
              </tbody>
            )
          })}
          <tfoot>
            <tr className={styles.totalRow}>
              <th scope="row">Week</th>
              <td className={styles.lAct}>
                <span className={styles.dim}>7 days</span>
              </td>
              <td>
                {totals ? (
                  <Fragment>
                    <FlapText
                      text={`${totals.total} SERVICES · ${totals.done} ARRIVED`}
                      delay={480}
                      step={8}
                      label={`${totals.total} services, ${totals.done} done`}
                    />
                    <span className={styles.logMeta}>
                      {`Plan ${dur4(totals.planned).trim()} · focus ${dur4(totals.focused).trim()}`}
                    </span>
                    <Gauge value={share(totals)} label="The week, share of planned time focused" />
                  </Fragment>
                ) : null}
              </td>
              <td className={styles.lPlan}>
                {totals ? (
                  <FlapText text={dur4(totals.planned)} cells={4} delay={520} label={durationLong(totals.planned)} />
                ) : null}
              </td>
              <td className={styles.lFocus}>
                {totals ? (
                  <FlapText text={dur4(totals.focused)} cells={4} delay={560} label={durationLong(totals.focused)} />
                ) : null}
              </td>
              <td className={styles.lStatus}>
                {totals ? (
                  <span className={styles.totalStatus}>
                    <span data-status="ontime">
                      <FlapText text={`${totals.onTime} ON TIME`} delay={600} />
                    </span>
                    <span data-status="delayed">
                      <FlapText text={`${totals.delayed} DELAYED`} delay={640} />
                    </span>
                    <span data-status="cancelled">
                      <FlapText text={`${totals.cancelled} CANCELLED`} delay={680} />
                    </span>
                  </span>
                ) : null}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
