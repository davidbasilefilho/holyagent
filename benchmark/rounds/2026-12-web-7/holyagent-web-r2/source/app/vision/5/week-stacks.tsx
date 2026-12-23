"use client"

import { useState } from "react"

import { summarize, WEEK_RANGE, weekOf } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { length } from "../../tide/time"
import { Pebble, sizeIn } from "./pebble"

import s from "./pebbles.module.css"

/** The room a stack has above its day's name, in pixels. */
const STACK_ROOM = 180

/** How much a day's pebbles shrink, if at all, for the whole stack to fit. */
const fitOf = (tasks: readonly { readonly minutes: number }[]) =>
  Math.min(1, STACK_ROOM / tasks.reduce((sum, task) => sum + sizeIn.week(task.minutes) - 2, 1))

/** The past week: a stack of pebbles for each day, dashed where a task was planned and not done. */
export const WeekStacks = ({ tide }: { readonly tide: Tide }) => {
  const [openId, setOpenId] = useState("today")
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const total = summarize(days.flatMap((day) => day.tasks))
  const open = days.find((day) => day.id === openId)
  return (
    <>
      <p className={s.weekSum}>
        {WEEK_RANGE}: {length(total.focused)} focused of {length(total.planned)} planned,{" "}
        {total.done} of {total.count} tasks done.
      </p>
      <ul className={s.stacks}>
        {days.map((day, column) => (
          <li key={day.id}>
            <button
              type="button"
              className={s.stack}
              aria-expanded={openId === day.id}
              aria-controls="stack-detail"
              onClick={() => setOpenId(day.id)}
            >
              <span className={s.pile}>
                {day.tasks
                  .toSorted((a, b) => Number(b.done) - Number(a.done))
                  .map((task, index) => (
                    <Pebble
                      key={task.id}
                      id={task.id}
                      category={task.category}
                      size={sizeIn.week(task.minutes) * fitOf(day.tasks)}
                      ghost={!task.done}
                      style={{
                        marginLeft: index % 2 === 0 ? -3 : 3,
                        animationDelay: `${column * 25 + index * 30}ms`,
                      }}
                    />
                  ))}
              </span>
              <span className={s.stackDay}>{day.short}</span>
              <span className="sr-only">
                , {day.done} of {day.count} tasks done, {length(day.focused)} focused
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open !== undefined && (
        <section id="stack-detail" className={s.stackDetail} aria-labelledby="stack-name">
          <h3 id="stack-name">
            {open.name} {open.date}
          </h3>
          <dl>
            <div>
              <dt>Planned</dt>
              <dd>{length(open.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{length(open.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {open.done} of {open.count}
              </dd>
            </div>
          </dl>
          <ul>
            {open.tasks.map((task) => (
              <li key={task.id}>
                <Pebble id={task.id} category={task.category} size={24} ghost={!task.done} />
                <span>
                  {task.title}
                  <span className="sr-only">{task.done ? ", done" : ", not done"}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
