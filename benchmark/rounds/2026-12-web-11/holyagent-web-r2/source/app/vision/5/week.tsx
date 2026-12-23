"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useState } from "react"

import { WEEK, WEEK_TOTALS, totalsOf } from "../../tide/data"
import { CategoryIcon } from "../../tide/parts"
import { type DateParts, length, rangeName } from "../../tide/time"

import css from "./pebbles.module.css"

/** Last week as seven stacks: a pebble for each finished task, a dashed outline for the rest. */
export function Week({ days }: { readonly days: ReadonlyArray<DateParts> }) {
  const [chosen, setChosen] = useState(2)
  return (
    <>
      <p className={css["quiet"]}>
        {rangeName(days)}. {WEEK_TOTALS.done} of {WEEK_TOTALS.count} pebbles finished,{" "}
        {length(WEEK_TOTALS.focused)} focused of {length(WEEK_TOTALS.planned)} planned.
      </p>
      <Tabs.Root value={chosen} onValueChange={(value: number) => setChosen(value)}>
        <Tabs.List className={css["stacks"]} aria-label="Days of last week">
          {WEEK.map((day, index) => {
            const totals = totalsOf(day.tasks)
            return (
              <Tabs.Tab key={day.name} value={index}>
                <span className={css["stack"]} aria-hidden="true">
                  {day.tasks.map((task, place) => (
                    <span
                      key={task.title}
                      data-category={task.category}
                      data-missed={!task.done || undefined}
                      style={{
                        height: 10 + task.planned * 0.15,
                        animationDelay: `${index * 40 + place * 50}ms`,
                      }}
                    />
                  ))}
                </span>
                <span>
                  {day.name.slice(0, 3)}
                  <span className="sr-only">
                    {day.name.slice(3)}, {totals.done} of {totals.count} finished
                  </span>
                </span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {WEEK.map((day, index) => {
          const totals = totalsOf(day.tasks)
          return (
            <Tabs.Panel key={day.name} value={index} className={css["dayCard"]}>
              <h3>
                {day.name} {days[index]?.day}
              </h3>
              <p className={css["quiet"]}>
                {length(totals.focused)} of {length(totals.planned)}, {totals.done} of{" "}
                {totals.count} finished
              </p>
              <ul>
                {day.tasks.map((task) => (
                  <li key={task.title}>
                    <span
                      className={css["bead"]}
                      data-category={task.category}
                      data-missed={!task.done || undefined}
                    >
                      <CategoryIcon category={task.category} size={16} stroke={2} />
                    </span>
                    <span>
                      {task.title}
                      <small>
                        {length(task.focused)} of {length(task.planned)}
                        {task.done ? "" : ", not finished"}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
    </>
  )
}
