"use client"

import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORIES, categoryName, type PastDay, WEEK, WEEK_TOTALS } from "../../tide/data"
import { clockTime, lastWeek, length, shortDate, weekRange } from "../../tide/time"

import styles from "./week-rings.module.css"

const share = (day: PastDay) => Math.round((day.focused / day.planned) * 100)

/** A day as a small ring: the whole turn is its plan, filled as far as it was focused. */
function DayRing({ day }: { readonly day: PastDay }) {
  const parts = CATEGORIES.map((category) => ({
    id: category.id,
    turn:
      (day.tasks
        .filter((task) => task.category === category.id)
        .reduce((sum, task) => sum + task.focused, 0) /
        day.planned) *
      360,
  })).filter((part) => part.turn > 0)
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle className={styles["track"]} r={42} />
      {parts.map((part, index) => (
        <circle
          key={part.id}
          className={styles["part"]}
          data-category={part.id}
          r={42}
          pathLength={360}
          strokeDasharray={`${part.turn} 360`}
          transform={`rotate(${parts.slice(0, index).reduce((sum, before) => sum + before.turn, 0) - 90})`}
        />
      ))}
    </svg>
  )
}

/** Last week as seven rings side by side; choosing one opens that day beneath. */
export function WeekRings({ today }: { readonly today: Date }) {
  const [chosen, setChosen] = useState(WEEK_TOTALS.best.name)
  const dates = lastWeek(today)
  const { planned, focused, done, count, best, categories } = WEEK_TOTALS
  const day = WEEK.find((entry) => entry.name === chosen) ?? best
  return (
    <main className={styles["week"]}>
      <div className={styles["summary"]}>
        <h2>
          {length(focused)} <span>focused of {length(planned)} planned</span>
        </h2>
        <p>
          {weekRange(today)}. {done} of {count} tasks done, and the fullest day was {best.name}.
        </p>
      </div>

      <ul className={styles["rings"]} aria-label="Days of last week">
        {WEEK.map((entry, index) => {
          const date = dates[index]
          return (
            <li key={entry.name} style={{ "--order": index } as CSSProperties}>
              <button
                type="button"
                aria-pressed={entry.name === day.name}
                onClick={() => setChosen(entry.name)}
              >
                <span className={styles["circle"]}>
                  <DayRing day={entry} />
                  <strong>{share(entry)}%</strong>
                  <span className={styles["spoken"]}>of the plan focused on</span>
                </span>
                <span className={styles["name"]}>{entry.short}</span>
                <span className={styles["date"]}>{date === undefined ? "" : shortDate(date)}</span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className={styles["beneath"]}>
        <section key={day.name} className={styles["day"]} aria-labelledby="night-day">
          <h3 id="night-day">{day.name}</h3>
          <p>
            {length(day.focused)} focused of {length(day.planned)} planned, {day.done} of{" "}
            {day.tasks.length} tasks done
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={`${task.start}`} data-category={task.category}>
                <time>{clockTime(task.start)}</time>
                <span className={styles["tone"]}>
                  <CategoryIcon category={task.category} />
                  <span className={styles["spoken"]}>{categoryName(task.category)}</span>
                </span>
                <strong>{task.title}</strong>
                <span className={styles["spent"]}>
                  {length(task.focused)} of {length(task.duration)}
                </span>
                <span className={styles["done"]}>
                  {task.done ? (
                    <>
                      <IconCheck aria-hidden="true" size={16} /> Done
                    </>
                  ) : (
                    "Not done"
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles["kinds"]} aria-labelledby="night-kinds">
          <h3 id="night-kinds">Across the week</h3>
          <ul>
            {categories.map(({ category, focused: minutes }) => (
              <li key={category.id} data-category={category.id}>
                <span className={styles["tone"]}>
                  <CategoryIcon category={category.id} />
                </span>
                {category.name}
                <span>{length(minutes)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
