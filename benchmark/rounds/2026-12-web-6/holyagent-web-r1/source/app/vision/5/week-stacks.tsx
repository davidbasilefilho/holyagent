"use client"

import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "@/lib/tide/category-icon"
import { WEEK_CATEGORIES, WEEK_RANGE, WEEK_SUM, WEEK_TOTALS } from "@/lib/tide/example"
import { Hidden } from "@/lib/tide/parts"
import { length, percent, share } from "@/lib/tide/plan"

import { pebbleShape } from "./stream"

import styles from "./week-stacks.module.css"

/** The past week: a stack of pebbles for each day, with a hollow for each one left behind. */
export function WeekStacks() {
  const [chosen, setChosen] = useState<number | null>(null)
  const day = chosen === null ? undefined : WEEK_TOTALS[chosen]
  return (
    <div className={styles.week}>
      <h2>Last week</h2>
      <p className={styles.range}>
        {WEEK_RANGE.first} to {WEEK_RANGE.last} {WEEK_RANGE.month}
      </p>
      <ul className={styles.stacks} aria-label="Days">
        {WEEK_TOTALS.map((past, index) => (
          <li key={past.day}>
            <button
              type="button"
              aria-pressed={index === chosen}
              onClick={() => setChosen(index === chosen ? null : index)}
            >
              <span aria-hidden="true" className={styles.stack}>
                {[...past.tasks]
                  .sort((a, b) => Number(b.done) - Number(a.done))
                  .map((task) => (
                    <span
                      key={task.title}
                      data-category={task.category}
                      data-left={task.done ? undefined : ""}
                      style={{
                        ...pebbleShape(task.title),
                        "--heft": 0.72 + Math.sqrt(task.planned) * 0.021,
                      }}
                    >
                      {task.done ? (
                        <CategoryIcon category={task.category} size={13} stroke={2.4} />
                      ) : undefined}
                    </span>
                  ))}
              </span>
              <span className={styles.name}>{past.short}</span>
              <Hidden>
                {past.day}, {past.done} of {past.count} tasks finished
              </Hidden>
            </button>
          </li>
        ))}
      </ul>

      <section
        key={chosen ?? "week"}
        className={styles.detail}
        aria-label={day === undefined ? "The whole week" : day.weekday}
      >
        <h3>{day === undefined ? "The whole week" : `${day.weekday} ${day.day}`}</h3>
        <p>
          {length((day ?? WEEK_SUM).focused)} focused of {length((day ?? WEEK_SUM).planned)}
          {", "}
          {percent(share(day ?? WEEK_SUM))}
        </p>
        <p>
          {(day ?? WEEK_SUM).done} of {(day ?? WEEK_SUM).count} pebbles finished
        </p>
        {day === undefined ? (
          <ul className={styles.list}>
            {WEEK_CATEGORIES.map((category) => (
              <li key={category.id}>
                <span aria-hidden="true" className={styles.dot} data-category={category.id}>
                  <CategoryIcon category={category.id} size={15} />
                </span>
                <span>{category.name}</span>
                <span className={styles.figure}>{length(category.focused)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className={styles.list}>
            {day.tasks.map((task) => (
              <li key={task.title}>
                <span
                  aria-hidden="true"
                  className={styles.dot}
                  data-category={task.category}
                  data-left={task.done ? undefined : ""}
                >
                  {task.done ? (
                    <IconCheck size={15} stroke={3} />
                  ) : (
                    <CategoryIcon category={task.category} size={15} />
                  )}
                </span>
                <span>
                  {task.title}
                  <Hidden>{task.done ? ", finished" : ", not finished"}</Hidden>
                </span>
                <span className={styles.figure}>{Math.round(task.focused)} min</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
