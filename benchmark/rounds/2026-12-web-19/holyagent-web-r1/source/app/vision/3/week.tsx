"use client"

import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import { BEST_DAY, share, WEEK, WEEK_CATEGORIES, WEEK_TOTAL } from "../../tide/example"
import { CATEGORY_NAMES, duration, span } from "../../tide/model"
import { dayNumber, lastWeekOf, lastWeekRange, monthName, useToday } from "../../tide/time"
import { CATEGORY_ICONS } from "../../tide/ui"

import styles from "./week.module.css"

const RADIUS = 42

/** The week as seven small rings, each filled to the share of its plan that was focused. */
export function Week() {
  const today = useToday()
  const dates = lastWeekOf(today)
  const [chosen, setChosen] = useState(() => WEEK.indexOf(BEST_DAY))
  const day = WEEK[chosen] ?? BEST_DAY
  const date = dates[chosen] ?? today
  return (
    <div className={styles.week}>
      <header>
        <h2>{lastWeekRange(today)}</h2>
        <p>
          {duration(WEEK_TOTAL.focused)} focused of {duration(WEEK_TOTAL.planned)} planned,{" "}
          {WEEK_TOTAL.done} of {WEEK_TOTAL.count} tasks done
        </p>
      </header>
      <ul className={styles.rings}>
        {WEEK.map((each, index) => {
          const part = share(each.focused, each.planned)
          return (
            <li key={each.name} style={{ "--index": index } as CSSProperties}>
              <button
                type="button"
                aria-pressed={index === chosen}
                onClick={() => setChosen(index)}
              >
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx={50} cy={50} r={RADIUS} />
                  <circle
                    cx={50}
                    cy={50}
                    r={RADIUS}
                    pathLength={100}
                    strokeDasharray={`${part} 100`}
                    data-filled=""
                  />
                </svg>
                <b>
                  {part}
                  <small>%</small>
                </b>
                <span>{each.short}</span>
                <span className={styles.hidden}>
                  {each.name}, {duration(each.focused)} of {duration(each.planned)} focused
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <section key={day.name} className={styles.day} aria-labelledby="chosen-day">
        <header>
          <h3 id="chosen-day">
            {day.name} <span>{`${dayNumber(date)} ${monthName(date)}`}</span>
          </h3>
          <dl>
            <div>
              <dt>Focused</dt>
              <dd>{duration(day.focused)}</dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{duration(day.planned)}</dd>
            </div>
            <div>
              <dt>Tasks done</dt>
              <dd>
                {day.done} of {day.tasks.length}
              </dd>
            </div>
          </dl>
        </header>
        <ol>
          {day.tasks.map((task) => {
            const Icon = CATEGORY_ICONS[task.category]
            return (
              <li key={task.start} data-category={task.category}>
                <Icon aria-hidden="true" size={20} stroke={1.75} />
                <span>
                  {task.title}
                  <small>
                    <time>{span(task.start, task.planned)}</time>
                  </small>
                </span>
                <span className={styles.line} aria-hidden="true">
                  <span style={{ width: `${share(task.focused, task.planned)}%` }} />
                </span>
                <b>
                  {task.focused} of {task.planned} min
                </b>
                <span className={styles.done}>
                  {task.done && (
                    <>
                      <IconCheck aria-hidden="true" size={18} />
                      <span className={styles.hidden}>Done</span>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ol>
      </section>
      <section className={styles.kinds} aria-labelledby="kinds-title">
        <h3 id="kinds-title">Where the week went</h3>
        <ul>
          {WEEK_CATEGORIES.map(({ category, focused }) => {
            const Icon = CATEGORY_ICONS[category]
            return (
              <li key={category} data-category={category}>
                <Icon aria-hidden="true" size={20} stroke={1.75} />
                <span>{CATEGORY_NAMES[category]}</span>
                <b>{duration(focused)}</b>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
