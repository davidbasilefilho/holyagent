import { type CSSProperties, useState } from "react"

import { weekTotals } from "../../tide/data"
import type { Tide } from "../../tide/store"
import { duration, hoursAndMinutes, shortDate, shortWeekday, weekday } from "../../tide/time"
import { Pebble } from "./pebble"

import styles from "./vision.module.css"

/** The past week: a stack of pebbles for each day, one for each task done, dashed where one was not. */
export const WeekPanel = ({ tide }: { readonly tide: Tide }) => {
  const { week } = tide
  const [chosenKey, setChosenKey] = useState("today")
  const chosen = week.find((day) => day.key === chosenKey) ?? tide.today
  const totals = weekTotals(week)
  return (
    <>
      <h2 id="week-title">The past week</h2>
      <fieldset className={styles.stacks}>
        <legend className="sr-only">Choose a day</legend>
        {week.map((day, index) => (
          <button
            key={day.key}
            type="button"
            className={styles.stack}
            aria-pressed={day === chosen}
            onClick={() => setChosenKey(day.key)}
          >
            <span className={styles.stones}>
              {day.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                .map((task, place) => (
                  <span
                    key={`${task.id}-${task.done}`}
                    className={styles.stacked}
                    style={{ "--delay": `${index * 40 + place * 50}ms` } as CSSProperties}
                  >
                    <Pebble
                      name={task.id}
                      category={task.category}
                      width={Math.min(37, 22 + task.minutes * 0.15)}
                      height={11 + task.minutes * 0.27}
                      isPlace={!task.done}
                      hasIcon={false}
                    />
                  </span>
                ))}
            </span>
            <span className={styles.stackDay}>
              {day.isToday ? "Today" : shortWeekday(day.date)}
            </span>
            <span className={styles.stackTime}>
              {hoursAndMinutes(day.focused)}
              <span className="sr-only">
                {" "}
                focused, {day.done} of {day.total} tasks done
              </span>
            </span>
          </button>
        ))}
      </fieldset>
      <p className={styles.legend} aria-hidden="true">
        <span>
          <Pebble name="legend" category="people" width={18} height={14} hasIcon={false} />
          Done
        </span>
        <span>
          <Pebble name="legend" category="people" width={18} height={14} isPlace />
          Planned only
        </span>
      </p>
      <section className={styles.chosen} aria-live="polite" aria-label="The chosen day">
        <h3>
          {chosen.isToday ? "Today, so far" : `${weekday(chosen.date)} ${shortDate(chosen.date)}`}
        </h3>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{duration(chosen.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(chosen.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {chosen.done} of {chosen.total}
            </dd>
          </div>
        </dl>
      </section>
      <p className={styles.weekTotal}>
        All week: <strong>{duration(totals.focused)}</strong> focused of {duration(totals.planned)}{" "}
        planned, <strong>{totals.done}</strong> of {totals.total} pebbles done.
      </p>
    </>
  )
}
