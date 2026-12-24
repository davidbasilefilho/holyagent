"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { Hidden } from "../../tide/controls"
import { WEEK, WEEK_LABEL } from "../../tide/data"
import {
  bestDay,
  categoryName,
  dayTotals,
  duration,
  type PastDay,
  weekByCategory,
  weekTotals,
} from "../../tide/model"
import { shapeOf } from "./pebble"

import s from "./vision.module.css"

/** The pebbles of a past day, one on another: the finished ones below, the missed ones on top. */
function Stack({ day }: { readonly day: PastDay }) {
  const sorted = day.tasks.toSorted(
    (a, b) => Number(a.done) - Number(b.done) || a.minutes - b.minutes,
  )
  return (
    <span className={s.stack}>
      {sorted.map((task, index) => (
        <span
          key={task.title}
          className={s.stone}
          data-category={task.category}
          data-missed={task.done ? undefined : ""}
          style={{
            "--stone": `${Math.round(9 + 2.35 * Math.sqrt(task.minutes))}px`,
            "--lean": `${((index * 5) % 7) - 3}px`,
            borderRadius: shapeOf(task.title),
          }}
        >
          <CategoryIcon category={task.category} size={task.minutes < 45 ? 12 : 16} />
        </span>
      ))}
    </span>
  )
}

/** Last week: a stack of pebbles for each day, and the pressed day in full. */
export function WeekPanel({ side, aside }: { readonly side: string; readonly aside: string }) {
  const [name, setName] = useState(bestDay(WEEK).name)
  const week = weekTotals(WEEK)
  const day = WEEK.find((other) => other.name === name) ?? bestDay(WEEK)
  const sum = dayTotals(day)
  return (
    <section
      className={s.panel}
      data-panel="week"
      data-side={side}
      data-aside={aside}
      aria-labelledby="week-title"
    >
      <div className={s.panelHead}>
        <h2 id="week-title">Last week</h2>
        <p className={s.small}>{WEEK_LABEL}</p>
      </div>
      {/* The keyboard has to reach the week to scroll it. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <section className={s.weekBody} tabIndex={0} aria-label="Last week, day by day">
        <ToggleGroup
          className={s.days}
          aria-label="Day"
          value={[name]}
          onValueChange={([value]) => value !== undefined && setName(value)}
        >
          {WEEK.map((other) => {
            const figures = dayTotals(other)
            return (
              <Toggle key={other.name} value={other.name} className={s.day}>
                <Stack day={other} />
                <span className={s.dayName}>
                  {other.short}
                  <Hidden>
                    , {figures.done} of {figures.count} done
                  </Hidden>
                </span>
              </Toggle>
            )
          })}
        </ToggleGroup>
        <p className={s.key}>
          <span className={s.keyDone} aria-hidden="true" /> finished
          <span className={s.keyMissed} aria-hidden="true" /> only planned
        </p>
        <div key={name} className={s.dayCard} data-day={name}>
          <h3>
            {day.name} {day.date}
          </h3>
          <p className={s.small}>
            {duration(sum.focused)} focused of {duration(sum.planned)}
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title} data-missed={task.done ? undefined : ""}>
                <span className={s.dot} data-category={task.category}>
                  <CategoryIcon category={task.category} size={14} />
                </span>
                <span>
                  {task.title}
                  <Hidden>
                    , {categoryName(task.category)}, {task.done ? "finished" : "not finished"}
                  </Hidden>
                </span>
                {task.done ? <IconCheck size={16} aria-hidden="true" /> : null}
              </li>
            ))}
          </ul>
        </div>
        <div className={s.dayCard}>
          <h3>The whole week</h3>
          <p className={s.small}>
            {duration(week.focused)} focused of {duration(week.planned)}, {week.done} of{" "}
            {week.count} pebbles finished
          </p>
          <ul>
            {weekByCategory(WEEK).map((category) => (
              <li key={category.id}>
                <span className={s.dot} data-category={category.id}>
                  <CategoryIcon category={category.id} size={14} />
                </span>
                <span>{category.name}</span>
                <span className={s.small}>{duration(category.focused)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </section>
  )
}
