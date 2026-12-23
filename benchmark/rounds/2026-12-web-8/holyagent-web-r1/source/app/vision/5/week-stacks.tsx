"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { type CSSProperties, useState } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import {
  BEST_DAY,
  categoryName,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_RANGE,
  WEEK_TOTALS,
  type WeekTask,
} from "../../../tide/data"
import { duration } from "../../../tide/time"

import styles from "./pebbles.module.css"

/** How large a pebble of a stack is: enough smaller than in the stream for seven to stand up. */
const stackSize = (minutes: number): CSSProperties => ({
  width: Math.round(23 + minutes * 0.085),
  height: Math.round(17 + minutes * 0.115),
})

/** What got done lies at the bottom, long tasks first, and what was only planned on top of it. */
const stacked = (tasks: ReadonlyArray<WeekTask>) =>
  tasks.toSorted(
    (left, right) => Number(right.done) - Number(left.done) || right.minutes - left.minutes,
  )

/** The weekly review: a stack of pebbles for every day, and the tasks of the day that is picked. */
export function WeekStacks() {
  const [id, setId] = useState(BEST_DAY.id)
  const day = WEEK.find((entry) => entry.id === id) ?? BEST_DAY
  return (
    <section className={styles.weekPanel} data-pane="week" aria-labelledby="week-title">
      <div className={styles.panelHead}>
        <h2 id="week-title">Last week</h2>
        <span>{WEEK_RANGE}</span>
      </div>
      <div className={styles.weekStacks}>
        <ToggleGroup
          className={styles.stacks}
          aria-label="Day"
          value={[id]}
          onValueChange={([next]) => next !== undefined && setId(next)}
        >
          {WEEK.map((entry, column) => (
            <Toggle key={entry.id} value={entry.id} className={styles.stack}>
              <span className={styles.stackPebbles} aria-hidden="true">
                {stacked(entry.tasks).map((task, index) => (
                  <i
                    key={task.title}
                    data-category={task.category}
                    data-planned={task.done ? undefined : ""}
                    style={
                      { ...stackSize(task.minutes), "--index": column * 3 + index } as CSSProperties
                    }
                  >
                    <CategoryIcon category={task.category} size={12} stroke={2.25} />
                  </i>
                ))}
              </span>
              <strong>{entry.short}</strong>
              <span className="unseen">
                {entry.day} May, {entry.done} of {entry.tasks.length} tasks done
              </span>
            </Toggle>
          ))}
        </ToggleGroup>
        <p className={styles.weekKey}>
          <i /> finished <i data-planned="" /> only planned
        </p>
      </div>
      <div className={styles.weekCard} aria-live="polite">
        <h3>
          {day.name} {day.day} May
        </h3>
        <p>
          {day.done} of {day.tasks.length} finished, {duration(day.focused)} of{" "}
          {duration(day.planned)}
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.title} data-planned={task.done ? undefined : ""}>
              <i data-category={task.category}>
                <CategoryIcon category={task.category} size={12} stroke={2.25} />
              </i>
              <span>
                {task.title}
                <span className="unseen">
                  , {categoryName(task.category)}, {task.done ? "done" : "not done"},
                </span>
              </span>
              <span>{duration(task.done ? task.minutes : task.focused)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.weekCard}>
        <h3>The whole week</h3>
        <p>
          {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} finished, {duration(WEEK_TOTALS.focused)} of{" "}
          {duration(WEEK_TOTALS.planned)}
        </p>
        <ul>
          {WEEK_CATEGORIES.map((category) => (
            <li key={category.id}>
              <i data-category={category.id}>
                <CategoryIcon category={category.id} size={12} stroke={2.25} />
              </i>
              <span>{category.name}</span>
              <span>{duration(category.focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
