"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { BEST_DAY, CATEGORY_NAMES, LAST_WEEK, WEEK_CATEGORIES, WEEK_TOTALS } from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import { duration, lastWeekDates, lastWeekLabel, percent, span } from "../../tide/time"

import styles from "./nocturne.module.css"

/** Last week as seven rings, each filled to the share of its plan that was focused. */
export function Week({ today }: { readonly today: number }) {
  const dates = lastWeekDates(today)
  return (
    <main className={styles.week}>
      <header>
        <h2>Last week, {lastWeekLabel(today)}</h2>
        <p>
          {duration(WEEK_TOTALS.focused)} focused of {duration(WEEK_TOTALS.planned)} planned,{" "}
          {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} tasks done
        </p>
      </header>
      <Tabs.Root defaultValue={BEST_DAY}>
        <Tabs.List className={styles.moons} aria-label="Days of last week">
          {LAST_WEEK.map((day, index) => (
            <Tabs.Tab key={day.name} value={index}>
              <span className={styles.moon}>
                <svg viewBox="-60 -60 120 120" aria-hidden="true">
                  <circle r="50" />
                  <circle
                    r="50"
                    pathLength={1}
                    transform="rotate(-90)"
                    className={styles.phase}
                    style={
                      {
                        "--share": day.focused / day.planned,
                        "--order": index,
                      } as CSSProperties
                    }
                  />
                </svg>
                <b>{percent(day.focused, day.planned)}%</b>
              </span>
              <span className={styles.moonName}>
                <span>{day.name}</span>
                <span aria-hidden="true">{day.short}</span>
              </span>
              <small>{duration(day.focused)}</small>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {LAST_WEEK.map((day, index) => (
          <Tabs.Panel key={day.name} value={index} className={styles.night}>
            <div className={styles.sum}>
              <h3>
                {day.name}, {dates[index]?.day} {dates[index]?.month}
              </h3>
              <dl>
                <div>
                  <dt>Focused</dt>
                  <dd>{duration(day.focused)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{duration(day.planned)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {day.done} of {day.tasks.length}
                  </dd>
                </div>
              </dl>
              {index === BEST_DAY && <p>The most focused day of the week.</p>}
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.start} data-category={task.category}>
                  <i className={styles.orb}>
                    <CategoryIcon category={task.category} />
                  </i>
                  <span>
                    {task.title}
                    <small>{span(task.start, task.minutes)}</small>
                  </span>
                  <span className={styles.gauge}>
                    <i
                      style={{ "--share": task.focused / task.minutes } as CSSProperties}
                      aria-hidden="true"
                    />
                    <small>
                      {duration(task.focused)} of {duration(task.minutes)}
                    </small>
                  </span>
                  {task.done ? (
                    <span className={styles.seal}>
                      <IconCheck size={18} aria-hidden="true" />
                      Done
                    </span>
                  ) : (
                    <span className={styles.seal} data-open="">
                      Left open
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <section className={styles.tones} aria-labelledby="night-tones">
        <h3 id="night-tones">Where the focus went</h3>
        <ul>
          {WEEK_CATEGORIES.map((category) => (
            <li key={category.id} data-category={category.id}>
              <i className={styles.orb}>
                <CategoryIcon category={category.id} />
              </i>
              {CATEGORY_NAMES[category.id]}
              <small>{duration(category.focused)}</small>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
