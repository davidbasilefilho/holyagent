"use client"

import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName } from "../../tide/data"
import { bestDay, type Day, focusByCategory, weekTotals } from "../../tide/state"
import { length, month, span, weekday, weekdayShort } from "../../tide/time"

import styles from "./nocturne.module.css"

const portion = (day: Pick<Day, "focused" | "planned">) =>
  day.planned === 0 ? 0 : Math.min(1, day.focused / day.planned)

/** The week as seven small rings, with the chosen day's tasks beneath. */
export function WeekRings({ days }: { readonly days: ReadonlyArray<Day> }) {
  const [chosen, setChosen] = useState(6)
  const day = days[chosen]
  const totals = weekTotals(days)
  const best = bestDay(days)
  return (
    <div className={styles.week}>
      <p className={styles.weekSum}>
        <strong>{length(totals.focused)}</strong> focused of {length(totals.planned)} planned
        {best === undefined ? "." : `. ${weekday(best.date)} shone brightest.`}
      </p>
      <ul className={styles.rings} aria-label="The past seven days">
        {days.map((item, index) => {
          const part = portion(item)
          return (
            <li key={item.date.getTime()}>
              <button
                type="button"
                aria-pressed={index === chosen}
                onClick={() => setChosen(index)}
              >
                <span className={styles.small}>
                  <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                    <circle className={styles.smallTrack} cx={60} cy={60} r={50} />
                    <circle
                      className={styles.smallFill}
                      cx={60}
                      cy={60}
                      r={50}
                      pathLength={1}
                      style={{ strokeDashoffset: 1 - part, animationDelay: `${index * 60}ms` }}
                      data-empty={part === 0 || undefined}
                    />
                  </svg>
                  <span>
                    {Math.round(part * 100)}
                    <small>%</small>
                  </span>
                </span>
                <strong>
                  {item.today ? "Today" : weekdayShort(item.date)}{" "}
                  <span>{item.date.getDate()}</span>
                </strong>
                <span className={styles.ringTime}>{length(item.focused)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className={styles.weekDetail}>
        {day === undefined ? null : (
          <section aria-labelledby="chosen-day" key={chosen} aria-live="polite">
            <h2 id="chosen-day">
              {day.today
                ? "Today, so far"
                : `${weekday(day.date)}, ${day.date.getDate()} ${month(day.date)}`}
            </h2>
            <p>
              {length(day.focused)} focused of {length(day.planned)} planned, {day.done} of{" "}
              {day.count} tasks done
            </p>
            <ul>
              {day.items.map((item) => (
                <li key={`${item.start}-${item.title}`} data-category={item.category}>
                  <CategoryIcon category={item.category} size={20} />
                  <span className={styles.past}>
                    <strong>{item.title}</strong>
                    <span>
                      {categoryName(item.category)}, {span(item.start, item.minutes)}
                    </span>
                  </span>
                  <span className={styles.pastTime}>
                    {length(item.focused)}
                    <span className={styles.meter} aria-hidden="true">
                      <i
                        style={{ transform: `scaleX(${Math.min(1, item.focused / item.minutes)})` }}
                      />
                    </span>
                  </span>
                  <span className={styles.pastDone}>
                    {item.done ? <IconCheck size={18} aria-hidden="true" /> : null}
                    <span className={item.done ? "sr-only" : undefined}>
                      {item.done ? "Done" : "Open"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="by-kind">
          <h2 id="by-kind">The week by kind</h2>
          <p>Where {length(totals.focused)} of focus went</p>
          <ul>
            {focusByCategory(days).map(({ category, focused }) => (
              <li key={category} data-category={category}>
                <CategoryIcon category={category} size={20} />
                <span className={styles.past}>
                  <strong>{categoryName(category)}</strong>
                </span>
                <span className={styles.pastTime}>
                  {length(focused)}
                  <span className={styles.meter} aria-hidden="true">
                    <i style={{ transform: `scaleX(${focused / Math.max(totals.focused, 1)})` }} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
