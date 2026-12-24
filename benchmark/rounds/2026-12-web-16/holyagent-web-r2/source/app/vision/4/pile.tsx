"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { Unseen } from "../../../components/parts"
import { CATEGORY_NAMES, type PastTask } from "../../../lib/example-data"
import {
  byCategory,
  type Planner,
  type PlannerState,
  totalsOf,
  useWeek,
} from "../../../lib/planner"
import { clock, dateParts, DAY_LENGTH, DAY_START, hoursMinutes, QUARTER } from "../../../lib/time"
import { Shape } from "./shape"

import styles from "./punch.module.css"

const SLOTS = Array.from(
  { length: DAY_LENGTH / QUARTER },
  (_, index) => DAY_START + index * QUARTER,
)

/** Whether a slot of a past day was planned, and whether it was punched. */
const slotState = (tasks: ReadonlyArray<PastTask>, minute: number) => {
  const task = tasks.find(({ start, minutes }) => minute >= start && minute < start + minutes)
  if (task === undefined) return undefined
  // A slot counts as punched from half of its quarter hour up.
  return minute - task.start + QUARTER / 2 <= task.focused ? "punched" : "planned"
}

/** The week as a pile of cards, with the figures in a table beside it. */
export function Pile({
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
  if (day === undefined) return null
  return (
    <div className={styles.pile}>
      <section className={styles.cards} aria-labelledby="pile-title">
        <h2 id="pile-title" className={styles.strip}>
          Past seven days
        </h2>
        <ToggleGroup
          aria-label="Day of the week"
          className={styles.deck}
          value={[String(chosen)]}
          onValueChange={([next]) => {
            if (next !== undefined) setChosen(Number(next))
          }}
        >
          {days.map((one, index) => (
            <Toggle key={one.date.getTime()} value={String(index)} className={styles.mini}>
              <span className={styles.miniHead}>
                <span>{one.today ? "Today" : one.name.weekdayShort}</span>{" "}
                <span>{one.name.day}</span>
              </span>
              <span className={styles.miniSlots} aria-hidden="true">
                {SLOTS.map((minute) => (
                  <span key={minute} data-slot={slotState(one.tasks, minute)} />
                ))}
              </span>
              <span className={styles.miniFoot}>
                {hoursMinutes(Math.floor(one.focused))}
                <Unseen> hours punched</Unseen>
              </span>
            </Toggle>
          ))}
        </ToggleGroup>
        <p className={styles.legend}>
          <span data-slot="punched" aria-hidden="true" /> Punched
          <span data-slot="planned" aria-hidden="true" /> Planned, not punched
        </p>
      </section>

      <div className={styles.ledger}>
        <section aria-labelledby="figures-title">
          <h2 id="figures-title" className={styles.strip}>
            Figures
          </h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Plan</th>
                <th scope="col">Punched</th>
                <th scope="col">Share</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((one, index) => (
                <tr key={one.date.getTime()} data-chosen={index === chosen || undefined}>
                  <th scope="row">
                    {one.today ? "Today" : one.name.weekdayShort} {one.name.day}
                  </th>
                  <td>{hoursMinutes(one.planned)}</td>
                  <td>{hoursMinutes(Math.floor(one.focused))}</td>
                  <td>{Math.round((one.focused / Math.max(1, one.planned)) * 100)}%</td>
                  <td>
                    {one.done}/{one.count}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{hoursMinutes(sum.planned)}</td>
                <td>{hoursMinutes(Math.floor(sum.focused))}</td>
                <td>{Math.round((sum.focused / Math.max(1, sum.planned)) * 100)}%</td>
                <td>
                  {sum.done}/{sum.count}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
        <section aria-labelledby="day-title">
          <h2 id="day-title" className={styles.strip}>
            {day.today ? "Today" : day.name.weekday} {day.name.day}
          </h2>
          <ul className={styles.log}>
            {day.tasks.map((task) => (
              <li key={`${task.start}-${task.title}`}>
                <span className={styles.mono}>{clock(task.start)}</span>
                <Shape category={task.category} />
                <span className={styles.name}>
                  {task.title}
                  <Unseen>
                    , {CATEGORY_NAMES[task.category]}
                    {task.done ? ", done" : ", not done"}
                  </Unseen>
                </span>
                {task.done ? <IconCheck aria-hidden="true" size={18} stroke={3} /> : <span />}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="kinds-title">
          <h2 id="kinds-title" className={styles.strip}>
            By kind
          </h2>
          <ul className={styles.log}>
            {byCategory(week).map(({ category, minutes }) => (
              <li key={category}>
                <span className={styles.mono}>{hoursMinutes(Math.floor(minutes))}</span>
                <Shape category={category} />
                <span className={styles.name}>{CATEGORY_NAMES[category]}</span>
                <span />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
