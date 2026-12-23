"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import { WEEK, WEEK_BY_CATEGORY, WEEK_TOTALS, totalsOf } from "../../tide/data"
import { CategoryIcon } from "../../tide/parts"
import { type DateParts, length, rangeName, span } from "../../tide/time"

import css from "./nocturne.module.css"

/** Last week as seven rings, each filled to the share of its plan that was focused. */
export function Week({ days }: { readonly days: ReadonlyArray<DateParts> }) {
  const [chosen, setChosen] = useState(2)
  return (
    <div className={css["week"]}>
      <div className={css["weekHead"]}>
        <h2>Last week, {rangeName(days)}</h2>
        <p>
          {length(WEEK_TOTALS.focused)} focused of {length(WEEK_TOTALS.planned)} planned,{" "}
          {WEEK_TOTALS.done} of {WEEK_TOTALS.count} tasks done
        </p>
      </div>
      <Tabs.Root value={chosen} onValueChange={(value: number) => setChosen(value)}>
        <Tabs.List className={css["rings"]} aria-label="Days of last week">
          {WEEK.map((day, index) => {
            const totals = totalsOf(day.tasks)
            const share = totals.focused / totals.planned
            return (
              <Tabs.Tab key={day.name} value={index}>
                <span className={css["smallRing"]}>
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx={50} cy={50} r={42} />
                    <circle
                      cx={50}
                      cy={50}
                      r={42}
                      pathLength={1}
                      strokeDasharray={`${Math.min(1, share)} 1`}
                      transform="rotate(-90 50 50)"
                      style={{ animationDelay: `${index * 70}ms` }}
                    />
                  </svg>
                  <span>
                    {Math.round(share * 100)}
                    <small>%</small>
                  </span>
                </span>
                <span className={css["ringName"]}>
                  {day.name.slice(0, 3)}
                  <span className={css["ringRest"]}>{day.name.slice(3)}</span>
                </span>
                <span className={css["ringHours"]}>{length(totals.focused)}</span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {WEEK.map((day, index) => {
          const totals = totalsOf(day.tasks)
          return (
            <Tabs.Panel key={day.name} value={index} className={css["dayDetail"]}>
              <div className={css["dayFigures"]}>
                <h3>
                  {day.name} {days[index]?.day} {days[index]?.month}
                </h3>
                <dl>
                  <div>
                    <dt>Focused</dt>
                    <dd>{length(totals.focused)}</dd>
                  </div>
                  <div>
                    <dt>Planned</dt>
                    <dd>{length(totals.planned)}</dd>
                  </div>
                  <div>
                    <dt>Done</dt>
                    <dd>
                      {totals.done} of {totals.count}
                    </dd>
                  </div>
                </dl>
              </div>
              <ul className={css["dayTasks"]}>
                {day.tasks.map((task) => (
                  <li key={task.title} data-category={task.category}>
                    <span className={css["dot"]}>
                      <CategoryIcon category={task.category} />
                    </span>
                    <span>
                      {task.title}
                      <small>{span(task.start, task.planned)}</small>
                    </span>
                    <span className={css["taskShare"]} aria-hidden="true">
                      <span style={{ scale: `${Math.min(1, task.focused / task.planned)} 1` }} />
                    </span>
                    <span>{length(task.focused)}</span>
                    {task.done ? (
                      <IconCheck size={18} aria-label="Done" />
                    ) : (
                      <small className={css["left"]}>Not done</small>
                    )}
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
      <ul className={css["where"]} aria-label="Focus by category">
        {WEEK_BY_CATEGORY.map((category) => (
          <li key={category.id} data-category={category.id}>
            <span className={css["dot"]}>
              <CategoryIcon category={category.id} />
            </span>
            {category.name}
            <strong>{length(category.focused)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}
