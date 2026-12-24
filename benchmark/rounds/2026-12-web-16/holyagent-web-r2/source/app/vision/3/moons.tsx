"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import { CategoryIcon } from "../../../components/category-icon"
import { Unseen } from "../../../components/parts"
import { CATEGORY_NAMES } from "../../../lib/example-data"
import {
  byCategory,
  type Planner,
  type PlannerState,
  totalsOf,
  useWeek,
} from "../../../lib/planner"
import { clock, dateParts, duration } from "../../../lib/time"

import styles from "./nocturne.module.css"

/** The week: seven small rings, each filled to the share of its plan that was focused. */
export function Moons({
  planner,
  state,
}: {
  readonly planner: Planner
  readonly state: PlannerState
}) {
  const week = useWeek(planner, state)
  const days = week.map((day) => {
    const totals = totalsOf(day.tasks)
    return {
      ...day,
      ...totals,
      name: dateParts(day.date),
      share: totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned),
    }
  })
  const [chosen, setChosen] = useState(5)
  const day = days[chosen] ?? days[0]
  const sum = totalsOf(week.flatMap(({ tasks }) => tasks))
  const best = days.reduce((top, one) => (one.focused > top.focused ? one : top))
  const kinds = byCategory(week)
  if (day === undefined) return null
  return (
    <div className={styles.week}>
      <header className={styles.sum}>
        <h2>Past seven days</h2>
        <p>
          {duration(Math.floor(sum.focused))} focused of {duration(sum.planned)} planned. {sum.done}{" "}
          of {sum.count} tasks done. {best.today ? "Today" : best.name.weekday} had the most focus.
        </p>
      </header>

      <ToggleGroup
        aria-label="Day of the week"
        className={styles.moons}
        value={[String(chosen)]}
        onValueChange={([next]) => {
          if (next !== undefined) setChosen(Number(next))
        }}
      >
        {days.map((one, index) => (
          <Toggle key={one.date.getTime()} value={String(index)} className={styles.moon}>
            <span className={styles.moonRing}>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle className={styles.moonTrack} cx="60" cy="60" r="50" />
                {one.share > 0 && (
                  <circle
                    className={styles.moonFill}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength={1}
                    strokeDasharray={`${one.share} 2`}
                    style={{ "--order": index } as CSSProperties}
                  />
                )}
              </svg>
              <span className={styles.share}>{Math.round(one.share * 100)}%</span>
            </span>
            <span className={styles.moonName}>{one.today ? "Today" : one.name.weekdayShort}</span>
            <span className={styles.moonFacts}>
              {duration(Math.floor(one.focused))}
              <Unseen> focused of {duration(one.planned)}</Unseen>
            </span>
          </Toggle>
        ))}
      </ToggleGroup>

      <div className={styles.detail}>
        <section key={chosen} aria-labelledby="day-detail" className={styles.sheet}>
          <h3 id="day-detail">
            {day.today ? "Today" : day.name.weekday}, {day.name.day} {day.name.month}
          </h3>
          <p>
            {duration(Math.floor(day.focused))} focused of {duration(day.planned)}, {day.done} of{" "}
            {day.count} done
          </p>
          <ol>
            {day.tasks.map((task) => (
              <li key={`${task.start}-${task.title}`} data-category={task.category}>
                <span className={styles.gem}>
                  <CategoryIcon category={task.category} size={16} />
                </span>
                <span>
                  {task.title}
                  <Unseen>{task.done ? ", done" : ", not done"}</Unseen>
                </span>
                {task.done ? (
                  <IconCheck aria-hidden="true" size={18} />
                ) : (
                  <span aria-hidden="true" />
                )}
                <span className={styles.quiet}>{clock(task.start)}</span>
                <span className={styles.quiet}>{duration(Math.floor(task.focused))}</span>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="kinds" className={styles.sheet}>
          <h3 id="kinds">Focus by kind</h3>
          <p>Across the seven days</p>
          <ol>
            {kinds.map(({ category, minutes }) => (
              <li key={category} data-category={category} className={styles.kind}>
                <span className={styles.gem}>
                  <CategoryIcon category={category} size={16} />
                </span>
                <span>{CATEGORY_NAMES[category]}</span>
                <span className={styles.beam} aria-hidden="true">
                  <span style={{ width: `${(minutes / (kinds[0]?.minutes ?? 1)) * 100}%` }} />
                </span>
                <span className={styles.quiet}>{duration(Math.floor(minutes))}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
