"use client"

import type { CSSProperties } from "react"

import type { ReviewDay, ReviewTotals } from "../../../lib/tide/data"
import type { TideState } from "../../../lib/tide/store"
import styles from "./review.module.css"
import { Words, dateWords, hm, hoursWords, minutesWords, spanWords, titles, weekdayOf, words } from "./words"

/** "I planned five and a half hours and focused for nearly four of them". */
function focusClause(planned: number, focused: number): string {
  if (focused >= planned) return `I planned ${hoursWords(planned)} and kept to every minute of it`
  if (focused === 0) return `I planned ${hoursWords(planned)} and found no time to focus at all`
  if (focused >= 120 && planned >= 120) {
    return `I planned ${hoursWords(planned)} and focused for ${hoursWords(focused, false)} of them`
  }
  return `I planned ${hoursWords(planned)} and focused for ${focused < 60 ? "only " : ""}${hoursWords(focused)}`
}

function dayParagraph(day: ReviewDay): string {
  const finished =
    day.done === day.total
      ? `finishing all ${words(day.total)} things I set out to do`
      : `finishing ${words(day.done)} of ${words(day.total)} things`
  const first = `${focusClause(day.planned, day.focused)}, ${finished}.`

  const delayed = day.tasks.filter((task) => task.status === "delayed")
  const cancelled = day.tasks.filter((task) => task.status === "cancelled")
  let timing = ""
  if (delayed.length === 0 && cancelled.length === 0) {
    timing = "Everything began when it was meant to."
  } else if (delayed.length > 0) {
    const worst = delayed.reduce((a, b) =>
      (b.actualStart ?? 0) - b.start > (a.actualStart ?? 0) - a.start ? b : a,
    )
    const late = minutesWords((worst.actualStart ?? worst.start) - worst.start)
    timing =
      delayed.length === 1
        ? `Only ${titles([worst.title])} began late, by ${late}.`
        : `${Words(delayed.length)} things began late, ${titles([worst.title])} by as much as ${late}.`
  }
  if (cancelled.length > 0) {
    const never = `${titles(cancelled.map((task) => task.title))} never began.`
    timing =
      delayed.length === 0
        ? `What began, began on time; ${titles(cancelled.map((task) => task.title))} never did.`
        : `${timing} ${never}`
  }
  return `${first} ${timing} ${day.note}`
}

function closing(totals: ReviewTotals, hardest: ReviewDay | undefined): string {
  const share = `I planned ${hoursWords(totals.planned)} and focused for ${hoursWords(totals.focused, false)} of them, and ${words(totals.done)} of ${words(totals.total)} things were finished.`
  const timing = `${Words(totals.onTime)} began on time, ${words(totals.delayed)} began late and ${words(totals.cancelled)} never began at all.`
  const days =
    hardest && hardest.key !== totals.bestDay.key
      ? `${totals.bestDay.weekday} was the best of it and ${hardest.weekday} the hardest.`
      : `${totals.bestDay.weekday} was the best of it.`
  return `${share} ${timing} ${days} Next week I would like a little more white space between the lines.`
}

/** The weekly review as a letter: a paragraph a day, the figures in a slim margin table. */
export function Review({ state }: { readonly state: TideState | null }) {
  if (!state) {
    return (
      <div className={styles.review}>
        <div className={styles.placeholder} />
      </div>
    )
  }
  const { week, totals } = state
  const first = week[0]
  const last = week.at(-1)
  const today = new Date(state.dayStart)
  let hardest: ReviewDay | undefined
  for (const day of week) {
    if (!hardest || day.focused / day.planned < hardest.focused / hardest.planned) hardest = day
  }

  const paragraphs = week.length
  return (
    <article className={styles.review} aria-labelledby="daybook-letter-title">
      <header className={styles.head}>
        <p className={styles.folio} aria-hidden="true">
          {today.getFullYear()}
        </p>
        <div className={styles.heading}>
          <h1 id="daybook-letter-title" className={styles.title}>
            The week
            <span className={styles.subtitle}>a letter, written on {weekdayOf(today)} {dateWords(today)}</span>
          </h1>
        </div>
      </header>

      <div className={styles.body}>
        <div className={styles.letter}>
          <p className={styles.para} style={{ "--i": 0 } as CSSProperties}>
            <span className={styles.margin} aria-hidden="true" />
            <span className={styles.prose}>
              {first && last
                ? `A few lines on the week just gone, from ${spanWords(first.date, last.date)}, set down while it is still fresh.`
                : "A few lines on the week just gone, set down while it is still fresh."}
            </span>
          </p>
          {week.map((day, index) => (
            <p key={day.key} className={styles.para} style={{ "--i": index + 1 } as CSSProperties}>
              <span className={styles.margin} aria-hidden="true">
                <span className={styles.marginDay}>{day.short}</span>
                <span className={styles.marginDate}>{day.date.getDate()}</span>
              </span>
              <span className={styles.prose}>
                <span className={styles.runin}>On {day.weekday}</span>{" "}
                {dayParagraph(day)}
              </span>
            </p>
          ))}
          <p className={styles.para} style={{ "--i": paragraphs + 1 } as CSSProperties}>
            <span className={styles.margin} aria-hidden="true" />
            <span className={styles.prose}>
              <span className={styles.runin}>Taken together</span>, {closing(totals, hardest)}
            </span>
          </p>
          <p className={styles.signoff} style={{ "--i": paragraphs + 2 } as CSSProperties}>
            Until next week,
            <span className={styles.signature}>Tide</span>
          </p>
        </div>

        <aside
          className={styles.figures}
          style={{ "--i": paragraphs + 2 } as CSSProperties}
          aria-labelledby="daybook-figures"
        >
          <table className={styles.table}>
            <caption id="daybook-figures" className={styles.caption}>
              In figures
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Day</span>
                </th>
                <th scope="col">planned</th>
                <th scope="col">focused</th>
                <th scope="col">done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((day) => (
                <tr key={day.key} className={day.key === totals.bestDay.key ? styles.best : undefined}>
                  <th scope="row">
                    <abbr title={day.weekday}>{day.short}</abbr>
                  </th>
                  <td>{hm(day.planned)}</td>
                  <td>{hm(day.focused)}</td>
                  <td>
                    {day.done}
                    <span className={styles.of}>/{day.total}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{hm(totals.planned)}</td>
                <td>{hm(totals.focused)}</td>
                <td>
                  {totals.done}
                  <span className={styles.of}>/{totals.total}</span>
                </td>
              </tr>
            </tfoot>
          </table>
          <dl className={styles.starts}>
            <div>
              <dt>began on time</dt>
              <dd>{totals.onTime}</dd>
            </div>
            <div>
              <dt>began late</dt>
              <dd>{totals.delayed}</dd>
            </div>
            <div>
              <dt>never began</dt>
              <dd>{totals.cancelled}</dd>
            </div>
          </dl>
          <p className={styles.tableNote}>Hours and minutes. The best day is marked in red.</p>
        </aside>
      </div>
    </article>
  )
}
