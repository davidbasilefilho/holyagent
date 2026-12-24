import { Tabs } from "@base-ui/react/tabs"
import type { CSSProperties } from "react"

import type { Tide } from "../../tide/store"
import { compact, length } from "../../tide/time"
import { c, Pebble, symbol } from "./look"

/** The past week as a stack for each day: a pebble for each task done, an outline for the rest. */
export function Week({ tide }: { readonly tide: Tide }) {
  const { week } = tide
  const past = week.days.filter((day) => !day.today)
  const average = past.reduce((sum, day) => sum + day.focused, 0) / past.length
  return (
    <div className={c["week"]}>
      <p>
        {length(week.focused)} focused of {length(week.planned)} planned. {week.done} of{" "}
        {week.tasks} tasks done.
      </p>
      <Tabs.Root defaultValue={week.best.day} className={c["weekBody"]}>
        <Tabs.List className={c["stacks"]} aria-label="Days" activateOnFocus>
          {week.days.map((day) => {
            const ordered = [
              ...day.tasks.filter((task) => task.done),
              ...day.tasks.filter((task) => !task.done),
            ]
            return (
              <Tabs.Tab key={day.day} value={day.day} className={c["stackTab"]}>
                <span className={c["stack"]} aria-hidden="true">
                  {ordered.map((task, order) => (
                    <span
                      key={`${task.title}-${task.start}`}
                      className={c["chip"]}
                      data-category={task.done ? task.category : undefined}
                      data-open={task.done ? undefined : ""}
                      style={
                        {
                          "--order": order,
                          width: `${Math.round(52 + Math.sqrt(task.minutes) * 4.3)}%`,
                          height: Math.round(9 + Math.sqrt(task.minutes) * 1.05),
                        } as CSSProperties
                      }
                    />
                  ))}
                </span>
                <span className={c["stackName"]}>{day.today ? "Today" : day.short}</span>
                <span className={c["stackTime"]}>{compact(day.focused)}</span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {week.days.map((day) => {
          const apart = Math.round(day.focused - average)
          return (
            <Tabs.Panel key={day.day} value={day.day} className={c["dayCard"]}>
              <h3>{day.today ? "Today so far" : `${day.weekday} ${day.day}`}</h3>
              <p>
                {length(day.focused)} focused of {length(day.planned)} planned, {day.done} of{" "}
                {day.tasks.length} done.{" "}
                {apart === 0
                  ? "Right on the daily average."
                  : `${length(Math.abs(apart))} ${apart > 0 ? "above" : "below"} the daily average.`}
              </p>
              <ul>
                {day.tasks.map((task) => (
                  <li key={`${task.title}-${task.start}`}>
                    {task.done ? (
                      <Pebble category={task.category} minutes={30} scale={0.5} seed={task.title} />
                    ) : (
                      <span className={c["openPebble"]}>{symbol(task.category, 13)}</span>
                    )}
                    <span>
                      {task.title}
                      <span className={c["hidden"]}>{task.done ? ", done" : ", not done"}</span>
                    </span>
                    <span className={c["dayFigure"]}>
                      {task.focused}/{task.minutes}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={c["dayNote"]}>Minutes focused of minutes planned</p>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
    </div>
  )
}
