"use client"

import {
  DAY_END,
  DAY_START,
  PREVIOUS_WEEK,
  REVIEW_WEEK,
  TAG_LABEL,
  TAGS,
  formatDelta,
  formatDuration,
  formatDurationShort,
  formatHour,
  summarizeWeek,
} from "../../../lib/tide"
import styles from "./broadsheet.module.css"

const week = summarizeWeek(REVIEW_WEEK)
const maxPlanned = Math.max(...REVIEW_WEEK.map((d) => Math.max(d.plannedMin, d.focusedMin)))
const SPAN = DAY_END - DAY_START

function hoursInWords(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  const words = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
    "nineteen", "twenty",
  ]
  const hourText = h <= 20 ? (words[h] ?? String(h)) : String(h)
  const cap = hourText.charAt(0).toUpperCase() + hourText.slice(1)
  return m === 0 ? `${cap} hours of focus` : `${cap} hours, ${m} minutes of focus`
}

function Delta({ value, label }: { readonly value: number; readonly label: string }) {
  const dir = Math.round(value * 100) === 0 ? "flat" : value > 0 ? "up" : "down"
  return (
    <span className={styles.delta} data-dir={dir}>
      <span aria-hidden="true">{dir === "up" ? "▲" : dir === "down" ? "▼" : "◆"}</span>{" "}
      {formatDelta(value)}
      <span className={styles.srOnly}> {label} against the week before</span>
    </span>
  )
}

export function Review() {
  const best = week.bestDay
  const quiet = week.quietestDay
  const totalTag = week.byTag.reduce((s, t) => s + t.minutes, 0)
  const peakHour = week.byHour.reduce((best, v, i, all) => (v > (all[best] ?? 0) ? i : best), 0)
  const maxHour = Math.max(...week.byHour)

  return (
    <article className={styles.review} aria-labelledby="bs-review-title">
      <header className={styles.reviewHead}>
        <p className={styles.kicker}>The week in review · Monday to Sunday</p>
        <h2 id="bs-review-title" className={styles.reviewHeadline}>
          {hoursInWords(week.focusedMin)}
        </h2>
        <p className={styles.standfirst}>
          You planned {formatDuration(week.plannedMin)} and sat down for {formatDuration(week.focusedMin)} of
          it — a focus ratio of {Math.round(week.focusRatio * 100)}%. {best.dayLong} carried the week;{" "}
          {quiet.dayLong} was the quietest. {week.tasksDone} of {week.tasksPlanned} stories were filed.
        </p>
      </header>

      <div className={styles.reviewGrid}>
        <section className={styles.reviewMain} aria-labelledby="bs-days-title">
          <h3 id="bs-days-title" className={styles.columnHead}>
            <span>Day by day</span>
            <small>Planned rule, focused ink</small>
          </h3>
          <figure className={styles.multiples}>
            <div className={styles.multiplesRow} aria-hidden="true">
              {REVIEW_WEEK.map((day, i) => (
                <div key={day.day} className={styles.multiple} data-best={day === best ? "" : undefined}>
                  <div className={styles.multipleBars}>
                    <span
                      className={styles.barPlanned}
                      style={{ height: `${(day.plannedMin / maxPlanned) * 100}%`, animationDelay: `${i * 50}ms` }}
                    />
                    <span
                      className={styles.barFocused}
                      style={{ height: `${(day.focusedMin / maxPlanned) * 100}%`, animationDelay: `${i * 50 + 120}ms` }}
                    />
                  </div>
                  <span className={styles.multipleDay}>{day.day}</span>
                  <span className={styles.multipleNum}>{formatDurationShort(day.focusedMin)}</span>
                  <span className={styles.multipleSub}>of {formatDurationShort(day.plannedMin)}</span>
                </div>
              ))}
            </div>
            <figcaption className={styles.figcaption}>
              Focused against planned time for each day. The figures are repeated in the box score below.
            </figcaption>
          </figure>

          <h3 className={styles.columnHead}>
            <span>Where the hours went</span>
            <small>
              {formatHour(DAY_START / 60)} to midnight
            </small>
          </h3>
          <figure className={styles.strips}>
            <div aria-hidden="true">
              {REVIEW_WEEK.map((day) => (
                <div key={day.day} className={styles.stripRow}>
                  <span className={styles.stripDay}>{day.day}</span>
                  <span className={styles.stripTrack}>
                    {day.blocks.map((block) => (
                      <span
                        key={block.startMin}
                        className={styles.stripBlock}
                        data-tag={block.tag}
                        style={{
                          left: `${((block.startMin - DAY_START) / SPAN) * 100}%`,
                          width: `${((block.endMin - block.startMin) / SPAN) * 100}%`,
                        }}
                      />
                    ))}
                  </span>
                </div>
              ))}
              <div className={styles.stripScale}>
                <span />
                <span className={styles.stripTicks}>
                  {[6, 9, 12, 15, 18, 21].map((h) => (
                    <span key={h} style={{ left: `${((h * 60 - DAY_START) / SPAN) * 100}%` }}>
                      {formatHour(h)}
                    </span>
                  ))}
                </span>
              </div>
            </div>
            <figcaption className={styles.figcaption}>
              Focus sessions by time of day. Most focus fell around {formatHour(peakHour)}; the longest
              sitting ran {formatDuration(week.longestBlockMin)}.
            </figcaption>
          </figure>
        </section>

        <aside className={styles.reviewSide} aria-labelledby="bs-figures-title">
          <h3 id="bs-figures-title" className={styles.columnHead}>
            <span>The figures</span>
            <small>vs the week before</small>
          </h3>
          <dl className={styles.figures}>
            <div>
              <dt>Focused</dt>
              <dd>
                <span className={styles.figure}>{formatDurationShort(week.focusedMin)}</span>
                <Delta value={week.delta.focusedMin} label="focus time" />
              </dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>
                <span className={styles.figure}>{formatDurationShort(week.plannedMin)}</span>
                <Delta value={week.delta.plannedMin} label="planned time" />
              </dd>
            </div>
            <div>
              <dt>Stories filed</dt>
              <dd>
                <span className={styles.figure}>
                  {week.tasksDone}
                  <small>/{week.tasksPlanned}</small>
                </span>
                <Delta value={week.delta.tasksDone} label="tasks done" />
              </dd>
            </div>
            <div>
              <dt>Sittings</dt>
              <dd>
                <span className={styles.figure}>{week.sessions}</span>
                <span className={styles.meta}>longest {formatDuration(week.longestBlockMin)}</span>
              </dd>
            </div>
          </dl>
          <p className={styles.meta}>
            The week before: {formatDuration(PREVIOUS_WEEK.focusedMin)} focused of{" "}
            {formatDuration(PREVIOUS_WEEK.plannedMin)} planned, {PREVIOUS_WEEK.tasksDone} of{" "}
            {PREVIOUS_WEEK.tasksPlanned} done.
          </p>
          <blockquote className={styles.pullQuote}>
            <p>{best.note}</p>
            <footer>— {best.dayLong}, the best day of the week</footer>
          </blockquote>
        </aside>
      </div>

      <section className={styles.boxScoreSection} aria-labelledby="bs-box-title">
        <h3 id="bs-box-title" className={styles.columnHead}>
          <span>Box score</span>
          <small>Seven days at a glance</small>
        </h3>
        <div className={styles.tableScroll}>
          <table className={styles.boxScore}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Ratio</th>
                <th scope="col">Done</th>
                <th scope="col">Sittings</th>
              </tr>
            </thead>
            <tbody>
              {REVIEW_WEEK.map((day) => (
                <tr key={day.day} data-best={day === best ? "" : undefined}>
                  <th scope="row">{day.dayLong}</th>
                  <td>{formatDurationShort(day.plannedMin)}</td>
                  <td>{formatDurationShort(day.focusedMin)}</td>
                  <td>{day.plannedMin ? `${Math.round((day.focusedMin / day.plannedMin) * 100)}%` : "—"}</td>
                  <td>
                    {day.tasksDone}/{day.tasksPlanned}
                  </td>
                  <td>{day.blocks.length}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{formatDurationShort(week.plannedMin)}</td>
                <td>{formatDurationShort(week.focusedMin)}</td>
                <td>{Math.round(week.focusRatio * 100)}%</td>
                <td>
                  {week.tasksDone}/{week.tasksPlanned}
                </td>
                <td>{week.sessions}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className={styles.reviewLower}>
        <section aria-labelledby="bs-desk-title">
          <h3 id="bs-desk-title" className={styles.columnHead}>
            <span>By desk</span>
            <small>Share of focus</small>
          </h3>
          <div className={styles.deskBar} aria-hidden="true">
            {week.byTag.map((t) => (
              <span key={t.tag} data-tag={t.tag} style={{ flexGrow: t.minutes }} />
            ))}
          </div>
          <ul className={styles.deskLegend}>
            {TAGS.map((tag) => {
              const minutes = week.byTag.find((t) => t.tag === tag.id)?.minutes ?? 0
              return (
                <li key={tag.id}>
                  <span className={styles.swatch} data-tag={tag.id} aria-hidden="true" />
                  <span>{TAG_LABEL[tag.id]}</span>
                  <span className={styles.deskValue}>
                    {formatDurationShort(minutes)} · {Math.round((minutes / totalTag) * 100)}%
                  </span>
                </li>
              )
            })}
          </ul>
          <h3 className={styles.columnHead}>
            <span>By the hour</span>
            <small>All seven days</small>
          </h3>
          <div className={styles.hourBars} aria-hidden="true">
            {week.byHour.slice(6).map((v, i) => (
              <span key={i + 6} style={{ height: `${(v / maxHour) * 100}%` }} data-peak={i + 6 === peakHour ? "" : undefined} />
            ))}
          </div>
          <div className={styles.hourScale} aria-hidden="true">
            <span>6 AM</span>
            <span>Noon</span>
            <span>6 PM</span>
            <span>Midnight</span>
          </div>
        </section>

        <section aria-labelledby="bs-dispatch-title">
          <h3 id="bs-dispatch-title" className={styles.columnHead}>
            <span>Dispatches</span>
            <small>Notes from each day</small>
          </h3>
          <div className={styles.dispatches}>
            {REVIEW_WEEK.map((day) => (
              <div key={day.day} className={styles.dispatch}>
                <span className={styles.dispatchDay}>{day.dayLong}</span>
                <p>{day.note}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </article>
  )
}
