"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconMinus } from "@tabler/icons-react"

import { CategoryIcon } from "../../tide/category-icon"
import { Hidden } from "../../tide/controls"
import { WEEK, WEEK_LABEL } from "../../tide/data"
import {
  bestDay,
  categoryName,
  clock,
  dayTotals,
  duration,
  percent,
  weekTotals,
} from "../../tide/model"

import s from "./vision.module.css"

const RADIUS = 42

/** Last week as seven small rings, each filled to the share of its plan that was focused. */
export function Week() {
  const week = weekTotals(WEEK)
  return (
    <section className={s.week} aria-labelledby="week-title">
      <div className={s.weekHead}>
        <h2 id="week-title">Last week, {WEEK_LABEL}</h2>
        <p>
          {duration(week.focused)} focused of {duration(week.planned)} planned, {week.done} of{" "}
          {week.count} tasks done
        </p>
      </div>
      <Tabs.Root defaultValue={bestDay(WEEK).name}>
        <Tabs.List className={s.rings} aria-label="Days of last week">
          {WEEK.map((day, index) => {
            const sum = dayTotals(day)
            const filled = percent(sum.focused, sum.planned)
            return (
              <Tabs.Tab key={day.name} value={day.name} className={s.dayRing}>
                <span className={s.dayDial}>
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle className={s.dialTrack} cx="50" cy="50" r={RADIUS} />
                    <circle
                      className={s.dialFill}
                      cx="50"
                      cy="50"
                      r={RADIUS}
                      pathLength="100"
                      style={{ "--filled": filled, "--wait": `${index * 70}ms` }}
                    />
                  </svg>
                  <span className={s.dialText}>{filled}%</span>
                </span>
                <span className={s.dayName}>
                  {day.short} <span className={s.dayDate}>{day.date}</span>
                </span>
                <span className={s.dayFocused}>{duration(sum.focused)}</span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {WEEK.map((day) => {
          const sum = dayTotals(day)
          return (
            <Tabs.Panel key={day.name} value={day.name} className={s.dayPanel}>
              <div className={s.daySum}>
                <h3>{day.name}</h3>
                <dl>
                  <div>
                    <dt>Focused</dt>
                    <dd>{duration(sum.focused)}</dd>
                  </div>
                  <div>
                    <dt>Planned</dt>
                    <dd>{duration(sum.planned)}</dd>
                  </div>
                  <div>
                    <dt>Tasks done</dt>
                    <dd>
                      {sum.done} of {sum.count}
                    </dd>
                  </div>
                </dl>
              </div>
              <ul className={s.dayTasks}>
                {day.tasks.map((task) => (
                  <li key={task.title} data-category={task.category}>
                    <span className={s.badge}>
                      <CategoryIcon category={task.category} />
                      <Hidden>{categoryName(task.category)}, </Hidden>
                    </span>
                    <span className={s.taskName}>{task.title}</span>
                    <span className={s.faint}>{clock(task.start)}</span>
                    <span className={s.taskShare}>
                      {duration(task.focused)}
                      <span className={s.faint}> of {duration(task.minutes)}</span>
                    </span>
                    <span className={s.outcome}>
                      {task.done ? (
                        <IconCheck size={18} stroke={2} aria-hidden="true" />
                      ) : (
                        <IconMinus size={18} stroke={2} aria-hidden="true" />
                      )}
                      <Hidden>{task.done ? "Done" : "Not finished"}</Hidden>
                    </span>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
    </section>
  )
}
