"use client"

import type { Task } from "../../tide/data"
import { isScheduled, weekday, weekdayShort } from "../../tide/plan"
import { type Tide, totalsOf, useWeek } from "../../tide/use-tide"
import { shapeOf, vars } from "./pebble"

import s from "./vision.module.css"

/** Hours and minutes in as little room as they can take: `3 h 16`. */
const brief = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`
}

/** Finished pebbles lie at the bottom of a stack, the ones only planned on top. */
const stacked = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((task) => isScheduled(task) || task.done)
    .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)

/** The past week: a stack of pebbles for each day, and the same days in figures. */
export const Week = ({ tide, today }: { readonly tide: Tide; readonly today: Date }) => {
  const week = useWeek(tide, today)
  const totals = totalsOf(week)
  return (
    <>
      <p className={s.count}>
        <b>{totals.done}</b> of {totals.total} pebbles finished
      </p>
      <div className={s.stacks} aria-hidden="true">
        {week.map(({ date, today: live, tasks }, column) => (
          <div key={date.getTime()}>
            <div className={s.stack}>
              {stacked(tasks).map((task, index) => (
                <i
                  key={task.id}
                  data-kind={task.category}
                  data-planned={!task.done || undefined}
                  style={vars({
                    "--tall": `${Math.round(11 + task.minutes * 0.14)}px`,
                    "--shape": shapeOf(task.id + String(index)),
                    "--lean": `${((index * 5 + column * 3) % 5) - 2}px`,
                    "--order": column * 3 + index,
                  })}
                />
              ))}
            </div>
            <span data-live={live || undefined}>{weekdayShort(date).slice(0, 2)}</span>
          </div>
        ))}
      </div>
      <p className={s.legend}>
        <span>
          <i aria-hidden="true" /> Finished
        </span>
        <span>
          <i aria-hidden="true" data-planned /> Only planned
        </span>
      </p>
      <table className={s.figures}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {week.map(({ date, today: live, summary }) => (
            <tr key={date.getTime()} data-best={totals.best?.date === date || undefined}>
              <th scope="row">{live ? "Today" : weekdayShort(date)}</th>
              <td>{brief(summary.focused)}</td>
              <td>{brief(summary.planned)}</td>
              <td>
                {summary.done}/{summary.total}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Week</th>
            <td>{brief(totals.focused)}</td>
            <td>{brief(totals.planned)}</td>
            <td>
              {totals.done}/{totals.total}
            </td>
          </tr>
        </tfoot>
      </table>
      {totals.best && (
        <p className={s.best}>{weekday(totals.best.date)} was your fullest day of focus.</p>
      )}
    </>
  )
}
