"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconCircleDashed } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { BEST_DAY, WEEK, WEEK_CATEGORIES, WEEK_RANGE, WEEK_TOTALS } from "../../../tide/data"
import { clock, duration, percent, share } from "../../../tide/time"

import styles from "./nocturne.module.css"

/** The weekly review: seven small rings, each filled to the share of its plan that was focused. */
export function WeekRings() {
  return (
    <div className={styles.week}>
      <div className={styles.weekHead}>
        <h2>Last week, {WEEK_RANGE}</h2>
        <p>
          {duration(WEEK_TOTALS.focused)} focused of {duration(WEEK_TOTALS.planned)} planned,{" "}
          {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} tasks done
        </p>
      </div>
      <Tabs.Root defaultValue={BEST_DAY.id} className={styles.weekTabs}>
        <Tabs.List className={styles.rings} aria-label="Days of last week">
          {WEEK.map((day, index) => (
            <Tabs.Tab key={day.id} value={day.id} className={styles.ringTab}>
              <span className={styles.smallRing}>
                <svg viewBox="-50 -50 100 100" aria-hidden="true">
                  <circle className={styles.smallBase} r="42" />
                  <circle
                    className={styles.smallFill}
                    r="42"
                    pathLength={1}
                    transform="rotate(-90)"
                    style={
                      {
                        "--index": index,
                        strokeDasharray: `${share(day.focused, day.planned)} 2`,
                      } as CSSProperties
                    }
                  />
                </svg>
                <span>{percent(day.focused, day.planned)}</span>
              </span>
              <span className={styles.ringDay}>
                {day.short} {day.day}
              </span>
              <span className={styles.ringHours}>{duration(day.focused)}</span>
            </Tabs.Tab>
          ))}
          <Tabs.Indicator className={styles.ringMark} />
        </Tabs.List>
        <div className={styles.weekBody}>
          {WEEK.map((day) => (
            <Tabs.Panel key={day.id} value={day.id} className={styles.dayPanel}>
              <h3>
                {day.name} {day.day} May
              </h3>
              <p>
                {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
                {day.tasks.length} tasks done
              </p>
              <ol className={styles.dayTasks}>
                {day.tasks.map((task) => (
                  <li key={task.title} data-category={task.category}>
                    <span className={styles.time}>{clock(task.start)}</span>
                    <span className={styles.badge} data-category={task.category}>
                      <CategoryIcon category={task.category} size={16} />
                    </span>
                    <span>{task.title}</span>
                    <span className={styles.length}>
                      {task.focused === task.minutes
                        ? duration(task.minutes)
                        : `${duration(task.focused)} of ${duration(task.minutes)}`}
                    </span>
                    {task.done ? (
                      <IconCheck size={18} aria-hidden="true" />
                    ) : (
                      <IconCircleDashed size={18} aria-hidden="true" />
                    )}
                    <span className="unseen">{task.done ? "Done" : "Not done"}</span>
                  </li>
                ))}
              </ol>
            </Tabs.Panel>
          ))}
          <section className={styles.tones} aria-labelledby="tones-title">
            <h3 id="tones-title">Where the focus went</h3>
            <ul>
              {WEEK_CATEGORIES.map((category) => (
                <li key={category.id} data-category={category.id}>
                  <span className={styles.badge} data-category={category.id}>
                    <CategoryIcon category={category.id} size={16} />
                  </span>
                  <span>{category.name}</span>
                  <span className={styles.length}>{duration(category.focused)}</span>
                  <i
                    style={
                      {
                        "--part": category.focused / (WEEK_CATEGORIES[0]?.focused ?? 1),
                      } as CSSProperties
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </Tabs.Root>
    </div>
  )
}
