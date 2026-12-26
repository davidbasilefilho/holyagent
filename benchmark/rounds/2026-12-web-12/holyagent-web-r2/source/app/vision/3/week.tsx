"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import {
  byStart,
  clock,
  dayMonth,
  isScheduled,
  length,
  progress,
  weekday,
  weekdayShort,
} from "../../tide/plan"
import { type Tide, totalsOf, useWeek } from "../../tide/use-tide"
import { vars } from "./ring"

import s from "./vision.module.css"

/** The weekly review: a small ring for each day, and the chosen day in detail beneath. */
export const Week = ({ tide, today }: { readonly tide: Tide; readonly today: Date }) => {
  const week = useWeek(tide, today)
  const totals = totalsOf(week)
  const [chosen, choose] = useState(String(week.length - 1))
  const day = week[Number(chosen)]
  const most = Math.max(...totals.categories.map(({ focused }) => focused))
  const share = (part: number, whole: number) => Math.min(1, part / Math.max(1, whole))

  return (
    <section className={s.week} aria-labelledby="week-title">
      <h2 id="week-title" className={s.weekTitle}>
        {length(totals.focused)} focused <span>of {length(totals.planned)} planned this week</span>
      </h2>
      <ToggleGroup
        className={s.rings}
        aria-label="Day of the week"
        value={[chosen]}
        onValueChange={([next]) => {
          if (next !== undefined) choose(next)
        }}
      >
        {week.map(({ date, today: live, summary }, index) => {
          const part = share(summary.focused, summary.planned)
          return (
            <Toggle key={date.getTime()} value={String(index)} className={s.moon}>
              <span className={s.disc}>
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="43" />
                  <circle
                    className={s.lit}
                    cx="50"
                    cy="50"
                    r="43"
                    pathLength={1}
                    style={vars({ "--share": part, "--order": index })}
                  />
                </svg>
                <b>
                  {Math.round(part * 100)}
                  <small>%</small>
                </b>
              </span>
              <span className={s.moonDay}>{live ? "Today" : weekdayShort(date)}</span>
              <span className={s.moonTime}>{length(summary.focused)}</span>
            </Toggle>
          )
        })}
      </ToggleGroup>

      {day !== undefined && (
        <div className={s.night}>
          <div className={s.panel} key={chosen}>
            <h3>
              {day.today ? "Today" : weekday(day.date)}, {dayMonth(day.date)}
            </h3>
            <p className={s.quietly}>
              {length(day.summary.focused)} of {length(day.summary.planned)} focused,{" "}
              {day.summary.done} of {day.summary.total} tasks done
            </p>
            <ul className={s.log}>
              {day.tasks
                .filter(isScheduled)
                .toSorted(byStart)
                .map((task) => (
                  <li key={task.id} data-kind={task.category}>
                    <span className={s.badge}>
                      <CategoryIcon category={task.category} />
                    </span>
                    <span className={s.logName}>
                      {task.title}
                      {task.done && (
                        <>
                          {" "}
                          <IconCheck aria-hidden="true" size={16} />
                          <span className="sr-only">done</span>
                        </>
                      )}
                    </span>
                    <span className={s.time}>{clock(task.start)}</span>
                    <span className={s.meter} aria-hidden="true">
                      <i style={vars({ "--share": progress(task) })} />
                    </span>
                    <span className={s.time}>
                      {Math.round(task.focused / 60)} of {task.minutes} min
                    </span>
                  </li>
                ))}
            </ul>
          </div>
          <div className={s.panel}>
            <h3>The week by kind</h3>
            <p className={s.quietly}>
              {totals.done} of {totals.total} tasks done
              {totals.best && `, most focus on ${weekday(totals.best.date)}`}
            </p>
            <ul className={s.kinds}>
              {totals.categories.map(({ id, name, focused }) => (
                <li key={id} data-kind={id}>
                  <span className={s.badge}>
                    <CategoryIcon category={id} />
                  </span>
                  <span>{name}</span>
                  <span className={s.time}>{length(focused)}</span>
                  <span className={s.meter} aria-hidden="true">
                    <i style={vars({ "--share": focused / most })} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
