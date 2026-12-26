"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import { useState } from "react"

import {
  type PastDay,
  WEEK_CATEGORIES,
  WEEK_RANGE,
  WEEK_SUM,
  WEEK_TOTALS,
} from "@/lib/tide/example"
import { Hidden } from "@/lib/tide/parts"
import { clock, DAY_END, DAY_START, length, percent, share } from "@/lib/tide/plan"

import { Tone } from "./nocturne"
import { angleOf, arcPath, BAND, RADIUS } from "./ring"

import styles from "./week-rings.module.css"

const QUARTERS = [DAY_START, 10.5 * 60, 15 * 60, 19.5 * 60]

/** The week as seven small rings, each filled to the share of its plan that was focused. */
export function WeekRings() {
  const [day, setDay] = useState(3)
  return (
    <Tabs.Root value={day} onValueChange={(value: number) => setDay(value)} className={styles.root}>
      <div className={styles.summary}>
        <h2>
          {WEEK_RANGE.first} to {WEEK_RANGE.last} {WEEK_RANGE.month}
        </h2>
        <dl>
          <div>
            <dt>Focused</dt>
            <dd>{length(WEEK_SUM.focused)}</dd>
          </div>
          <div>
            <dt>Planned</dt>
            <dd>{length(WEEK_SUM.planned)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {WEEK_SUM.done} of {WEEK_SUM.count}
            </dd>
          </div>
        </dl>
      </div>

      <Tabs.List className={styles.rings} aria-label="Days of the week">
        {WEEK_TOTALS.map((entry, index) => (
          <Tabs.Tab key={entry.day} value={index} className={styles.tab}>
            <span className={styles.small}>
              <svg viewBox="-60 -60 120 120" aria-hidden="true">
                <circle r={50} className={styles.track} />
                <circle
                  r={50}
                  pathLength={1}
                  className={styles.filled}
                  style={{
                    strokeDasharray: `${share(entry)} 2`,
                    animationDelay: `${index * 80}ms`,
                  }}
                />
              </svg>
              <span className={styles.share}>{percent(share(entry))}</span>
            </span>
            <span className={styles.name}>
              {entry.short} <span>{entry.day}</span>
            </span>
          </Tabs.Tab>
        ))}
      </Tabs.List>

      {WEEK_TOTALS.map((entry, index) => (
        <Tabs.Panel key={entry.day} value={index} className={styles.panel}>
          <div className={styles.face}>
            <DayRing day={entry} />
            <p>
              <strong>{length(entry.focused)}</strong>
              of {length(entry.planned)}
            </p>
          </div>
          <div className={styles.tasks}>
            <h3>
              {entry.weekday} {entry.day}{" "}
              <span>
                {entry.done} of {entry.count} tasks done
              </span>
            </h3>
            <ul>
              {entry.tasks.map((task) => (
                <li key={task.start}>
                  <span className={styles.figure}>{clock(task.start)}</span>
                  <Tone category={task.category} />
                  <span className={styles.title}>{task.title}</span>
                  <span className={styles.figure}>
                    {task.focused} of {task.planned} min
                  </span>
                  {task.done ? (
                    <span className={styles.done}>
                      <IconCheck aria-hidden="true" size={20} />
                      <Hidden>Done</Hidden>
                    </span>
                  ) : (
                    <span className={styles.left}>Left open</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Tabs.Panel>
      ))}

      <section className={styles.where} aria-labelledby="where-title">
        <h3 id="where-title">Focus by category</h3>
        <ul>
          {WEEK_CATEGORIES.map((entry) => (
            <li key={entry.id}>
              <Tone category={entry.id} />
              <span>{entry.name}</span>
              <span className={styles.figure}>{length(entry.focused)}</span>
              <span className={styles.share}>{percent(entry.focused / WEEK_SUM.focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </Tabs.Root>
  )
}

/** The clock face of a past day: what was planned, faint, and what was focused, bright. */
function DayRing({ day }: { readonly day: PastDay }) {
  return (
    <svg viewBox="-320 -320 640 640" aria-hidden="true">
      <circle r={RADIUS} strokeWidth={BAND} className={styles.track} />
      {QUARTERS.map((minutes) => (
        <line
          key={minutes}
          y1={-(RADIUS + BAND / 2 + 4)}
          y2={-(RADIUS + BAND / 2 + 20)}
          className={styles.tick}
          transform={`rotate(${angleOf(minutes)})`}
        />
      ))}
      {day.tasks.map((task, index) => (
        <g key={task.start} className={styles.arc} data-category={task.category}>
          {[
            { part: styles.planned, dash: "1 2" },
            { part: styles.focused, dash: `${task.focused / task.planned} 2` },
          ].map(({ part, dash }) =>
            dash === "0 2" ? undefined : (
              <path
                key={part}
                d={arcPath(Math.min(task.start, DAY_END - task.planned), task.planned)}
                strokeWidth={BAND}
                pathLength={1}
                className={part}
                style={{ strokeDasharray: dash, animationDelay: `${index * 70}ms` }}
              />
            ),
          )}
        </g>
      ))}
    </svg>
  )
}
