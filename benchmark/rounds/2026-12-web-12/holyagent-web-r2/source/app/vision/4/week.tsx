"use client"

import { DAY_START, STEP } from "../../tide/data"
import { dayMonthShort, isScheduled, length, weekday, weekdayShort } from "../../tide/plan"
import { type totalsOf, type WeekDay } from "../../tide/use-tide"
import { punched, vars } from "./card"
import { Shape } from "./shape"

import s from "./vision.module.css"

const SLOTS = Array.from({ length: 72 }, (_, index) => DAY_START + index * STEP)

/** Whether a quarter of an hour of a day was free, planned, or planned and punched out. */
const slotState = (day: WeekDay, time: number) => {
  const task = day.tasks
    .filter(isScheduled)
    .find(({ start, minutes }) => time >= start && time < start + minutes)
  if (task === undefined) return undefined
  return (time - task.start) / STEP < punched(task.focused) ? "out" : "in"
}

/** The weekly review: a pile of small cards, one for each day, beside the figures in a table. */
export const Week = ({
  week,
  totals,
}: {
  readonly week: ReadonlyArray<WeekDay>
  readonly totals: ReturnType<typeof totalsOf>
}) => {
  const holes = (day: WeekDay) =>
    day.tasks.filter(isScheduled).reduce((sum, task) => sum + punched(task.focused), 0)
  const planned = (day: WeekDay) => day.summary.planned / STEP
  return (
    <div className={s.week}>
      <section className={s.pile} aria-labelledby="pile-title">
        <h2 id="pile-title">Seven cards</h2>
        <ul>
          {week.map((day, index) => (
            <li key={day.date.getTime()} style={vars({ "--order": index })}>
              <h3>
                {day.today ? "Today" : weekdayShort(day.date)} <span>{day.date.getDate()}</span>
              </h3>
              <div className={s.mini} aria-hidden="true">
                {SLOTS.map((time) => (
                  <i key={time} data-state={slotState(day, time)} />
                ))}
              </div>
              <p>
                <b>{holes(day)}</b> of {planned(day)} slots
              </p>
            </li>
          ))}
          <li className={s.sum}>
            <h3>Week</h3>
            <p>
              <b>{week.reduce((sum, day) => sum + holes(day), 0)}</b> of{" "}
              {week.reduce((sum, day) => sum + planned(day), 0)} slots punched out
            </p>
          </li>
        </ul>
      </section>
      <section className={s.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map(({ date, today, summary }) => (
              <tr key={date.getTime()} data-best={totals.best?.date === date || undefined}>
                <th scope="row">
                  {today ? "Today" : weekday(date)} <span>{dayMonthShort(date)}</span>
                </th>
                <td>{length(summary.planned)}</td>
                <td>{length(summary.focused)}</td>
                <td>
                  {summary.done}/{summary.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{length(totals.planned)}</td>
              <td>{length(totals.focused)}</td>
              <td>
                {totals.done}/{totals.total}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2>By kind</h2>
        <ul className={s.kinds}>
          {totals.categories.map(({ id, name, focused }) => (
            <li key={id}>
              <Shape category={id} />
              <span>{name}</span>
              <span>{length(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
