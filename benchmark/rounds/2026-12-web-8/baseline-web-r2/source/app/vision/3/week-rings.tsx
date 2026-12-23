import { Tabs } from "@base-ui/react/tabs"
import type { CSSProperties } from "react"

import { categoryName } from "../../tide/data"
import { clock, duration } from "../../tide/time"
import { percent, type ReviewDay, reviewOf } from "../../tide/week"
import { angleOf, arc } from "./geometry"
import { Mark } from "./nocturne"

import styles from "./nocturne.module.css"

/** The weekly review: seven rings in a row, each filled to the share of its plan that was held. */
export function WeekRings({ today }: { readonly today: string }) {
  const review = reviewOf(today)
  return (
    <section aria-labelledby="week-title">
      <div className={styles["weekHead"]}>
        <h2 id="week-title">{percent(review.focused, review.planned)}% of the plan was focused</h2>
        <p>
          {duration(review.focused)} of {duration(review.planned)}, with {review.done} of{" "}
          {review.tasks} tasks done. {review.best.date.weekday} went furthest, with{" "}
          {duration(review.best.focused)}.
        </p>
      </div>
      <Tabs.Root defaultValue={review.best.date.weekday} key={today}>
        <Tabs.List className={styles["rings"]} aria-label="Days of the past week" activateOnFocus>
          {review.days.map((day, index) => {
            const share = percent(day.focused, day.planned)
            return (
              <Tabs.Tab
                key={day.date.weekday}
                value={day.date.weekday}
                className={styles["ringTab"]}
              >
                <span className={styles["ringFace"]}>
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="49" className={styles["smallTrack"]} />
                    <path
                      className={styles["smallFill"]}
                      pathLength={100}
                      d={arc(0, 359.9, 49, 60)}
                      style={{ "--share": share, "--order": index } as CSSProperties}
                    />
                  </svg>
                  <span className={styles["ringShare"]}>{share}%</span>
                </span>
                <span className={styles["ringDay"]}>
                  {day.date.weekday.slice(0, 3)}
                  <span className="visually-hidden">{day.date.weekday.slice(3)}</span>{" "}
                  {day.date.day}
                </span>
                <span className={styles["ringHours"]}>{duration(day.focused)}</span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {review.days.map((day) => (
          <Tabs.Panel key={day.date.weekday} value={day.date.weekday} className={cxPanel}>
            <DayDetail day={day} />
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </section>
  )
}

const cxPanel = `${styles["panel"]} ${styles["dayDetail"]}`

function DayDetail({ day }: { readonly day: ReviewDay }) {
  return (
    <>
      <svg viewBox="0 0 220 220" className={styles["dayRing"]} aria-hidden="true">
        <circle cx="110" cy="110" r="92" className={styles["dayTrack"]} />
        {day.tasks.map((task, index) => {
          const from = angleOf(task.start) + 0.8
          const to = angleOf(task.start + task.planned) - 0.8
          const shape = arc(from, to, 92, 110)
          return (
            <g
              key={task.title}
              className={styles["arc"]}
              data-category={task.category}
              style={{ "--order": index } as CSSProperties}
            >
              <path className={styles["plan"]} pathLength={1} d={shape} strokeWidth={18} />
              <path
                className={styles["held"]}
                pathLength={1}
                d={shape}
                strokeWidth={18}
                strokeDasharray={`${task.focused / task.planned} 2`}
              />
            </g>
          )
        })}
      </svg>
      <div>
        <h3>
          {day.date.weekday} {day.date.day} {day.date.month}
        </h3>
        <p>
          {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
          {day.tasks.length} tasks done
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.title}>
              <span className={styles["rowClock"]}>{clock(task.start)}</span>
              <Mark category={task.category} />
              <span className={styles["rowTitle"]}>
                {task.title}
                <span className="visually-hidden">, {categoryName(task.category)}</span>
              </span>
              <span className={styles["rowTime"]}>
                {task.done ? "Done, " : "Not finished, "}
                {duration(task.focused)} of {duration(task.planned)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
