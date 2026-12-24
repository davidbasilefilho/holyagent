"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { useState } from "react"

import { Unseen } from "../../../components/parts"
import { CATEGORY_NAMES } from "../../../lib/example-data"
import {
  byCategory,
  type Planner,
  type PlannerState,
  totalsOf,
  useWeek,
} from "../../../lib/planner"
import { dateParts, duration } from "../../../lib/time"
import { Stone, stoneWidth } from "./pebble"

import styles from "./pebbles.module.css"

/** The height a stack has room for, in pixels. */
const STACK = 178

/** The past week as seven stacks: a pebble for each task finished, an outline for each one not. */
export function Stacks({
  planner,
  state,
}: {
  readonly planner: Planner
  readonly state: PlannerState
}) {
  const week = useWeek(planner, state)
  const days = week.map((day) => ({ ...day, ...totalsOf(day.tasks), name: dateParts(day.date) }))
  const [chosen, setChosen] = useState(3)
  const day = days[chosen] ?? days[0]
  const sum = totalsOf(week.flatMap(({ tasks }) => tasks))
  // One scale for the whole week, so the tallest stack fits and the stones stay comparable.
  const tallest = Math.max(
    ...week.map(({ tasks }) =>
      tasks.reduce((height, { minutes }) => height + stoneWidth(minutes) * 0.78 + 1, 0),
    ),
  )
  const scale = Math.min(1, STACK / tallest)
  if (day === undefined) return null
  return (
    <>
      <p className={styles.lede}>
        {duration(Math.floor(sum.focused))} focused of {duration(sum.planned)} planned, {sum.done}{" "}
        of {sum.count} pebbles set down.
      </p>
      <ToggleGroup
        aria-label="Day of the week"
        className={styles.stacks}
        value={[String(chosen)]}
        onValueChange={([next]) => {
          if (next !== undefined) setChosen(Number(next))
        }}
      >
        {days.map((one, index) => (
          <Toggle key={one.date.getTime()} value={String(index)}>
            <span className={styles.stack} aria-hidden="true">
              {one.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                .map((task) => (
                  <Stone
                    key={`${task.start}-${task.title}`}
                    name={task.title}
                    category={task.category}
                    minutes={task.minutes}
                    hollow={!task.done}
                    scale={scale}
                  />
                ))}
            </span>
            {one.today ? "Now" : one.name.weekdayShort}
            <Unseen>
              {one.today ? ", today" : ""}, {one.done} of {one.count} done
            </Unseen>
          </Toggle>
        ))}
      </ToggleGroup>
      <div key={chosen} className={styles.dayCard}>
        <h3>
          {day.today ? "Today" : day.name.weekday}, {day.name.day} {day.name.month}
        </h3>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{duration(day.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(Math.floor(day.focused))}</dd>
          </div>
          <div>
            <dt>Finished</dt>
            <dd>
              {day.done} of {day.count}
            </dd>
          </div>
        </dl>
      </div>
      <h3 className={styles.kindsTitle}>Focus by kind</h3>
      <ul className={styles.kinds}>
        {byCategory(week).map(({ category, minutes }) => (
          <li key={category}>
            <Stone name={category} category={category} minutes={45} hollow={false} />
            <span>{CATEGORY_NAMES[category]}</span>
            <span>{duration(Math.floor(minutes))}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
