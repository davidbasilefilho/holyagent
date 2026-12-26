"use client"

import { type CSSProperties, useState } from "react"

import { useWeek } from "../../planner/planner"
import { formatDuration, formatHours, shortWeekday, weekday } from "../../planner/time"
import { kindClass, Pebble } from "./pebble"

import styles from "./pebbles.module.css"

/** The past seven days as stacks: a pebble for each task finished, an outline for the rest. */
export function Week() {
  const week = useWeek()
  const [chosen, choose] = useState(week.length - 1)
  const day = week[chosen]
  const total = (of: (each: (typeof week)[number]) => number) =>
    week.reduce((sum, each) => sum + of(each), 0)
  return (
    <>
      <header className={styles["panelHead"]}>
        <h2 id="pebbles-week">Past seven days</h2>
      </header>
      <dl className={styles["totals"]}>
        <div>
          <dt>Focused</dt>
          <dd>{formatHours(total((each) => each.focused))}</dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{formatHours(total((each) => each.planned))}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {total((each) => each.done)}/{total((each) => each.tasks.length)}
          </dd>
        </div>
      </dl>
      <fieldset className={styles["stacks"]}>
        <legend className="sr-only">Days</legend>
        {week.map((each, index) => (
          <button
            key={each.date.getTime()}
            type="button"
            aria-pressed={index === chosen}
            onClick={() => choose(index)}
          >
            <span className={styles["stack"]} aria-hidden="true">
              {each.tasks.map((task, place) => (
                <span
                  key={task.title}
                  className={kindClass(task.category)}
                  data-done={task.done || undefined}
                  style={
                    {
                      height: 9 + task.planned * 0.21,
                      width: `${58 + Math.min(42, task.planned * 0.38)}%`,
                      "--index": index + place,
                    } as CSSProperties
                  }
                />
              ))}
            </span>
            <span className={styles["stackDay"]}>
              {each.today ? "Today" : shortWeekday(each.date)}
            </span>
            <span className={styles["stackHours"]}>{formatHours(each.focused)}</span>
            <span className="sr-only">
              hours focused of {formatHours(each.planned)}, {each.done} of {each.tasks.length} done
            </span>
          </button>
        ))}
      </fieldset>
      {day !== undefined && (
        <div className={styles["dayDetail"]}>
          <h3>{day.today ? "Today" : `${weekday(day.date)} ${day.date.getDate()}`}</h3>
          <p className={styles["quiet"]}>
            {formatDuration(day.focused)} of {formatDuration(day.planned)} focused, {day.done} of{" "}
            {day.tasks.length} done
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title}>
                <Pebble
                  seed={task.title}
                  category={task.category}
                  width={34}
                  height={26}
                  done={task.done}
                />
                <span className={styles["dayTask"]}>{task.title}</span>
                <span className={styles["quiet"]}>
                  {formatHours(task.focused)}
                  <span className="sr-only">
                    {" "}
                    hours of {formatHours(task.planned)}
                    {task.done ? ", done" : ", not done"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
