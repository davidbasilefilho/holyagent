import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import { weekTotals } from "../../tide/data"
import { progress, type Tide } from "../../tide/store"
import { duration, hoursAndMinutes, shortDate, shortWeekday, weekday } from "../../tide/time"
import { Glow } from "./vision"

import styles from "./vision.module.css"

/** The weekly review: seven small rings, each filled to the focused share of its plan. */
export const Week = ({ tide }: { readonly tide: Tide }) => {
  const { week } = tide
  const [chosenKey, setChosenKey] = useState("today")
  const chosen = week.find((day) => day.key === chosenKey) ?? tide.today
  const totals = weekTotals(week)
  return (
    <main className={styles.week}>
      <div className={styles.weekHead}>
        <h2>Past seven days</h2>
        <dl>
          <div>
            <dt>Focused</dt>
            <dd>{duration(totals.focused)}</dd>
          </div>
          <div>
            <dt>Planned</dt>
            <dd>{duration(totals.planned)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done} of {totals.total}
            </dd>
          </div>
        </dl>
      </div>
      <fieldset className={styles.rings}>
        <legend className="sr-only">Choose a day</legend>
        {week.map((day, index) => {
          const share = day.planned === 0 ? 0 : Math.min(1, day.focused / day.planned)
          return (
            <button
              key={day.key}
              type="button"
              className={styles.dayRing}
              aria-pressed={day === chosen}
              style={{ "--delay": `${index * 50}ms` } as CSSProperties}
              onClick={() => setChosenKey(day.key)}
            >
              <span className={styles.dayName}>
                {day.isToday ? "Today" : shortWeekday(day.date)}
              </span>
              <span className={styles.dayDial}>
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle className={styles.dayTrack} cx={60} cy={60} r={50} />
                  <circle
                    className={styles.dayFill}
                    cx={60}
                    cy={60}
                    r={50}
                    pathLength={1}
                    style={{ strokeDashoffset: 1 - share }}
                  />
                </svg>
                <span className={styles.dayShare}>{Math.round(share * 100)}%</span>
              </span>
              <span className={styles.dayHours}>
                {hoursAndMinutes(day.focused)}
                <span> of {hoursAndMinutes(day.planned)}</span>
              </span>
            </button>
          )
        })}
      </fieldset>
      <section className={styles.dayDetail} key={chosen.key} aria-labelledby="chosen-day">
        <div className={styles.dayDetailHead}>
          <h3 id="chosen-day">
            {chosen.isToday ? "Today, so far" : `${weekday(chosen.date)} ${shortDate(chosen.date)}`}
          </h3>
          <p>
            {chosen.done} of {chosen.total} tasks done
          </p>
        </div>
        <ul>
          {chosen.tasks.map((task) => (
            <li key={task.id}>
              <Glow category={task.category} />
              <span className={styles.rowTitle}>{task.title}</span>
              {task.done ? <IconCheck aria-label="Done" size={18} stroke={1.75} /> : null}
              <span className={styles.rowTime}>
                {Math.round(task.focused / 60)} of {task.minutes} min
              </span>
              <span className={styles.line} data-category={task.category} aria-hidden="true">
                <span style={{ transform: `scaleX(${progress(task)})` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
