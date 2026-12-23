"use client"

import { IconCheck, IconCircleDashed } from "@tabler/icons-react"
import { useState } from "react"

import type { DaySummary, Week } from "../../tide/plan"
import { duration, figure } from "../../tide/time"
import { shapeOf } from "./stream"

import css from "./pebbles.module.css"

/** The week as stacks of pebbles: one for each task finished, an outline for each one left. */
export function WeekStacks({ week }: { readonly week: Week }) {
  const { days, totals, best } = week
  const [picked, pick] = useState(best.id)
  const day = days.find((candidate) => candidate.id === picked) ?? best
  return (
    <section aria-labelledby="week" className={css.week} data-panel="week">
      <h2 id="week">Past seven days</h2>
      <p className={css.weekTotal}>
        <strong>{duration(totals.focused)}</strong> focused of {duration(totals.planned)} planned,{" "}
        {totals.done} of {totals.count} tasks done
      </p>
      <ul className={css.stacks}>
        {days.map((candidate) => (
          <li key={candidate.id}>
            <Stack
              day={candidate}
              picked={candidate.id === day.id}
              onPick={() => pick(candidate.id)}
            />
          </li>
        ))}
      </ul>
      <div className={css.dayCard} key={day.id}>
        <h3>{day.today ? "Today so far" : `${day.weekday} ${day.date}`}</h3>
        <p>
          {duration(day.focused)} of {duration(day.planned)} focused, {day.done} of {day.count} done
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.title}>
              <span className={css.dot} data-category={task.category}>
                {task.done ? (
                  <IconCheck aria-hidden="true" size={14} stroke={2.5} />
                ) : (
                  <IconCircleDashed aria-hidden="true" size={14} />
                )}
              </span>
              <span className="sr-only">{task.done ? "Done:" : "Not done:"}</span>
              <span>{task.title}</span>
              <span>{figure(task.focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Stack({
  day,
  picked,
  onPick,
}: {
  readonly day: DaySummary
  readonly picked: boolean
  readonly onPick: () => void
}) {
  // Finished pebbles lie at the bottom; what had been planned rests on them as outlines.
  const pile = day.tasks.toSorted((a, b) => Number(a.done) - Number(b.done))
  return (
    <button type="button" className={css.stack} aria-pressed={picked} onClick={onPick}>
      <span className={css.stackPile} aria-hidden="true">
        {pile.map((task, index) => (
          <span
            key={task.title}
            data-category={task.category}
            data-left={!task.done || undefined}
            style={{
              height: `${9 + task.minutes * 0.19}px`,
              borderRadius: shapeOf(task.title),
              "--order": pile.length - index,
            }}
          />
        ))}
      </span>
      <span>{day.weekday.slice(0, 3)}</span>
      <span className={css.stackTime}>{figure(day.focused)}</span>
    </button>
  )
}
