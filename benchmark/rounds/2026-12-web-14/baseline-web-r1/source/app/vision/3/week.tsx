import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { categoryName } from "../../tide/data"
import type { ReviewDay, Tide } from "../../tide/store"
import { clock, length, percent } from "../../tide/time"
import { c, mark } from "./look"

function SmallRing({ day, order }: { readonly day: ReviewDay; readonly order: number }) {
  const full = percent(day.focused, day.planned)
  return (
    <span className={c["small"]}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className={c["smallTrack"]} cx={60} cy={60} r={48} />
        <circle
          className={c["smallFill"]}
          cx={60}
          cy={60}
          r={48}
          pathLength={100}
          transform="rotate(-90 60 60)"
          style={{ strokeDasharray: `${full} 100`, "--order": order } as CSSProperties}
        />
      </svg>
      <span className={c["smallShare"]}>{full}%</span>
    </span>
  )
}

/** Seven small rings, one for each day, and the detail of the chosen one. */
export function Week({ tide }: { readonly tide: Tide }) {
  const { week } = tide
  const past = week.days.filter((day) => !day.today)
  const average = past.reduce((sum, day) => sum + day.focused, 0) / past.length
  return (
    <div className={c["week"]}>
      <header className={c["weekHead"]}>
        <h2>The past seven days</h2>
        <p>
          {length(week.focused)} focused of {length(week.planned)} planned, {week.done} of{" "}
          {week.tasks} tasks done. {week.best.weekday} held the most focus.
        </p>
      </header>
      <Tabs.Root defaultValue={week.best.day}>
        <Tabs.List className={c["rings"]} aria-label="Days" activateOnFocus>
          {week.days.map((day, order) => (
            <Tabs.Tab key={day.day} value={day.day} className={c["ringTab"]}>
              <SmallRing day={day} order={order} />
              <span className={c["ringName"]}>
                {day.today ? "Today" : `${day.short} ${day.day}`}
              </span>
              <span className={c["ringTime"]}>{length(day.focused)}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {week.days.map((day) => {
          const apart = Math.round(day.focused - average)
          return (
            <Tabs.Panel key={day.day} value={day.day} className={c["dayPanel"]}>
              <div className={c["dayFacts"]}>
                <h3>{day.today ? "Today so far" : `${day.weekday} ${day.day}`}</h3>
                <dl>
                  <div>
                    <dt>Planned</dt>
                    <dd>{length(day.planned)}</dd>
                  </div>
                  <div>
                    <dt>Focused</dt>
                    <dd>{length(day.focused)}</dd>
                  </div>
                  <div>
                    <dt>Tasks done</dt>
                    <dd>
                      {day.done} of {day.tasks.length}
                    </dd>
                  </div>
                </dl>
                <p>
                  {apart === 0
                    ? "Exactly the average of the past six days."
                    : `${length(Math.abs(apart))} ${apart > 0 ? "above" : "below"} the average of the past six days.`}
                </p>
              </div>
              <ul className={c["dayTasks"]}>
                {day.tasks.map((task) => (
                  <li key={`${task.title}-${task.start}`}>
                    {mark(task.category)}
                    <span className={c["dayTaskName"]}>
                      {task.title}
                      <span className={c["hidden"]}>, {categoryName(task.category)}</span>
                    </span>
                    <span className={c["dayTaskTime"]}>{clock(task.start)}</span>
                    <span className={c["dayTaskFocus"]}>
                      {task.focused} of {task.minutes} min
                    </span>
                    <span className={c["dayTaskDone"]}>
                      {task.done ? (
                        <>
                          <IconCheck aria-hidden="true" size={16} />
                          Done
                        </>
                      ) : (
                        "Open"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
      <section className={c["kinds"]} aria-labelledby="kinds-title">
        <h3 id="kinds-title">Focus by category</h3>
        <ul>
          {week.byCategory.map((category) => (
            <li key={category.id}>
              {mark(category.id)}
              {category.name}
              <strong>{length(category.focused)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
