"use client"

import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORY_NAMES } from "../../tide/data"
import type { Week } from "../../tide/plan"
import { clock, duration } from "../../tide/time"

import css from "./nocturne.module.css"

/** Seven small rings, each filled to the focused share of its day's plan, and one day in detail. */
export function WeekRings({ week }: { readonly week: Week }) {
  const { days, totals, categories, best } = week
  const [chosen, choose] = useState(best.id)
  const day = days.find((candidate) => candidate.id === chosen) ?? best
  const most = Math.max(1, ...categories.map(({ focused }) => focused))
  return (
    <section aria-labelledby="week" className={css.week}>
      <div className={css.weekHead}>
        <h2 id="week">The past seven days</h2>
        <p>
          {duration(totals.focused)} focused of {duration(totals.planned)} planned, {totals.done} of{" "}
          {totals.count} tasks done
        </p>
      </div>
      <ul className={css.rings}>
        {days.map((candidate, index) => (
          <li key={candidate.id}>
            <button
              type="button"
              aria-pressed={candidate.id === day.id}
              onClick={() => choose(candidate.id)}
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="42" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  pathLength={1}
                  strokeDasharray={`${candidate.share} 2`}
                  style={{ "--order": index }}
                />
              </svg>
              <span className={css.ringNumber}>
                {Math.round(candidate.share * 100)}
                <span>%</span>
              </span>
              <span className={css.ringDay}>
                <span>{candidate.weekday.slice(0, 3)}</span> <span>{candidate.date}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className={css.weekDetail}>
        <section aria-labelledby="chosen" className={css.chosen} key={day.id}>
          <h3 id="chosen">{day.today ? "Today so far" : `${day.weekday} ${day.date}`}</h3>
          <p>
            {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
            {day.count} done
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title} data-category={task.category}>
                <span className={css.disc} data-category={task.category}>
                  <CategoryIcon category={task.category} />
                </span>
                <span>{clock(task.start)}</span>
                <span>{task.title}</span>
                <span className={css.taskShare} aria-hidden="true">
                  <span style={{ width: `${Math.min(1, task.focused / task.minutes) * 100}%` }} />
                </span>
                <span>
                  {duration(task.focused)} of {duration(task.minutes)}
                </span>
                <span>
                  {task.done ? (
                    <>
                      <IconCheck aria-hidden="true" size={18} />
                      <span className="sr-only">done</span>
                    </>
                  ) : (
                    <span className="sr-only">not done</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="tones" className={css.tones}>
          <h3 id="tones">Focus by category</h3>
          <ul>
            {categories.map(({ category, focused }) => (
              <li key={category} data-category={category}>
                <span className={css.disc} data-category={category}>
                  <CategoryIcon category={category} />
                </span>
                <span>{CATEGORY_NAMES[category]}</span>
                <span>{duration(focused)}</span>
                <span className={css.taskShare} aria-hidden="true">
                  <span style={{ width: `${(focused / most) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  )
}
