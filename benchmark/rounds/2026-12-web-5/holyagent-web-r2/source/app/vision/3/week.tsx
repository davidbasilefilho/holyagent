"use client"

import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useState } from "react"

import type { Review } from "../../lib/calendar"
import { CATEGORY_NAMES } from "../../lib/data"
import { clock, length, percent } from "../../lib/format"
import { CATEGORY_ICONS } from "../../ui/categories"

import styles from "./nocturne.module.css"

/** The week as seven rings, each filled to the share of its plan that was focused. */
export function Week({ review }: { readonly review: Review }) {
  const [key, setKey] = useState(review.best?.key)
  const open = review.days.find((day) => day.key === key) ?? review.days.at(-1)
  return (
    <div className={styles["week"]}>
      <section aria-labelledby="week-title">
        <div className={styles["weekHead"]}>
          <h2 id="week-title">The past seven days</h2>
          <p>
            {length(review.focused)} focused of {length(review.planned)} planned, {review.done} of{" "}
            {review.total} tasks done
          </p>
        </div>
        <div className={styles["rings"]}>
          {review.days.map((day, index) => {
            const share = percent(day.focused, day.planned)
            return (
              <button
                key={day.key}
                type="button"
                className={styles["ring"]}
                aria-pressed={day === open}
                onClick={() => setKey(day.key)}
              >
                <span className={styles["ringFace"]}>
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="51" />
                    <circle
                      className={styles["filled"]}
                      cx="60"
                      cy="60"
                      r="51"
                      pathLength={100}
                      strokeDasharray={`${share} 200`}
                      style={{ "--i": index } as CSSProperties}
                    />
                  </svg>
                  <span className={styles["share"]}>
                    {share}
                    <small>%</small>
                  </span>
                </span>
                <span className={styles["ringDay"]}>{day.isToday ? "Today" : day.short}</span>
                <span className={styles["ringTime"]}>{length(day.focused)}</span>
              </button>
            )
          })}
        </div>
      </section>
      {open !== undefined && (
        <div className={styles["opened"]} key={open.key}>
          <section className={styles["openedDay"]} aria-labelledby="opened-title">
            <h2 id="opened-title">
              {open.weekday} {open.day} {open.month}
            </h2>
            <dl>
              <div>
                <dt>Focused</dt>
                <dd>{length(open.focused)}</dd>
              </div>
              <div>
                <dt>Planned</dt>
                <dd>{length(open.planned)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {open.done} of {open.tasks.length}
                </dd>
              </div>
            </dl>
          </section>
          <ol className={styles["openedTasks"]}>
            {open.tasks.map((task) => {
              const Icon = CATEGORY_ICONS[task.category]
              return (
                <li key={task.title} data-category={task.category}>
                  <time>{clock(task.start)}</time>
                  <i aria-hidden="true">
                    {task.done ? <IconCheck size={18} /> : <Icon size={18} />}
                  </i>
                  <span>
                    {task.title}
                    <span className={styles["hidden"]}>
                      , {CATEGORY_NAMES[task.category]}, {task.done ? "done" : "not finished"}
                    </span>
                  </span>
                  <small>
                    {length(task.focused)} of {length(task.duration)}
                  </small>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </div>
  )
}
