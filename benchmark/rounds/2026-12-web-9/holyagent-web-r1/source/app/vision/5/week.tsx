"use client"

import { type CSSProperties, useState } from "react"

import { BEST_DAY, LAST_WEEK, WEEK_TOTALS } from "../../tide/data"
import { duration, lastWeekDates, lastWeekLabel } from "../../tide/time"
import { Pebble } from "./pebble"

import styles from "./pebbles.module.css"

/** Last week: a stack for each day, a pebble for each task finished, a dashed one for the rest. */
export function Week({ today }: { readonly today: number }) {
  const [chosen, setChosen] = useState(BEST_DAY)
  const dates = lastWeekDates(today)
  const day = LAST_WEEK[chosen]
  return (
    <>
      <p className={styles.range}>
        {lastWeekLabel(today)}: {duration(WEEK_TOTALS.focused)} focused of{" "}
        {duration(WEEK_TOTALS.planned)} planned, {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} done
      </p>
      <div className={styles.stacks}>
        {LAST_WEEK.map((other, index) => (
          <button
            key={other.name}
            type="button"
            aria-pressed={index === chosen}
            onClick={() => setChosen(index)}
          >
            <span className={styles.stack}>
              {other.tasks.map((task, order) => (
                <span
                  key={task.start}
                  className={styles.stone}
                  style={{ "--order": index + order } as CSSProperties}
                  data-planned={task.done ? undefined : ""}
                >
                  <Pebble
                    id={`${other.name}${task.title}`}
                    category={task.category}
                    minutes={task.minutes}
                    scale={0.3}
                  />
                </span>
              ))}
            </span>
            <b>{other.short}</b>
            <span className={styles.srOnly}>
              , {duration(other.focused)} focused, {other.done} of {other.tasks.length} done
            </span>
          </button>
        ))}
      </div>
      {day !== undefined && (
        <div className={styles.dayCard} key={day.name}>
          <h3>
            {day.name} {dates[chosen]?.day}
          </h3>
          <p>
            {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
            {day.tasks.length} done{chosen === BEST_DAY ? ". The fullest day." : ""}
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.start}>
                <span className={styles.stone} data-planned={task.done ? undefined : ""}>
                  <Pebble
                    id={`${day.name}${task.title}`}
                    category={task.category}
                    minutes={45}
                    scale={0.42}
                  />
                </span>
                <span>
                  {task.title}
                  <small>
                    {task.done ? "Done" : "Not done"}, {duration(task.focused)} of{" "}
                    {duration(task.minutes)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
