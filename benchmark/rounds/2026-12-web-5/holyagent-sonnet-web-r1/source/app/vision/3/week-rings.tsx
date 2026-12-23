"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { EXAMPLE_REVIEW } from "../../tide/example"
import {
  CATEGORIES,
  categoryName,
  clockText,
  lengthText,
  percent,
  type ReviewDay,
} from "../../tide/model"
import type { DateParts } from "../../tide/use-today"
import { CategoryIcon } from "./category-icon"

import styles from "./nocturne.module.css"

const RADIUS = 42

/** The share of the plan each category was focused for, and where its piece of the ring starts. */
const segmentsOf = (day: ReviewDay) => {
  const shares = CATEGORIES.map(({ id }) => ({
    id,
    share:
      day.entries
        .filter((entry) => entry.category === id)
        .reduce((sum, entry) => sum + entry.focused, 0) / day.planned,
  }))
  return shares
    .map((segment, index) => ({
      ...segment,
      from: shares.slice(0, index).reduce((sum, before) => sum + before.share, 0),
    }))
    .filter((segment) => segment.share > 0)
}

/** A day as a ring: each category takes its share of the plan, and the open rest stays dark. */
const DayRing = ({ day }: { readonly day: ReviewDay }) => (
  <svg viewBox="0 0 100 100" className={styles.dayRing} aria-hidden="true">
    <circle cx="50" cy="50" r={RADIUS} className={styles.dayTrack} />
    <g className={styles.daySegments}>
      {segmentsOf(day).map(({ id, share, from }) => (
        <circle
          key={id}
          cx="50"
          cy="50"
          r={RADIUS}
          pathLength={1}
          data-category={id}
          className={styles.daySegment}
          style={
            {
              "--share": Math.max(0, share - 0.008),
              strokeDashoffset: -from,
            } as CSSProperties
          }
        />
      ))}
    </g>
  </svg>
)

/** Last week as seven rings; the chosen one opens its day beneath them. */
export const WeekRings = ({
  dates,
  span,
}: {
  readonly dates: ReadonlyArray<DateParts>
  readonly span: string
}) => {
  const review = EXAMPLE_REVIEW
  return (
    <Tabs.Root className={styles.week} defaultValue={review.best.name}>
      <div className={styles.weekHead}>
        <h2 className={styles.weekTitle}>Last week</h2>
        <p>
          {span}. {lengthText(review.focused)} focused of {lengthText(review.planned)} planned,{" "}
          {review.done} of {review.count} tasks done.
        </p>
      </div>
      <Tabs.List className={styles.rings} aria-label="Days of last week">
        {review.days.map((day, index) => (
          <Tabs.Tab key={day.name} value={day.name} className={styles.ringTab}>
            <span className={styles.ringFace}>
              <DayRing day={day} />
              <span className={styles.ringShare}>{percent(day.share)}</span>
            </span>
            <span className={styles.ringDay}>
              {day.name.slice(0, 3)}
              <span> {dates[index]?.day}</span>
            </span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {review.days.map((day) => (
        <Tabs.Panel key={day.name} value={day.name} className={styles.dayPanel}>
          <div className={styles.daySummary}>
            <h3>{day.name}</h3>
            <p className={styles.dayFigure}>{lengthText(day.focused)}</p>
            <p>
              focused of {lengthText(day.planned)} planned. {day.done} of {day.count} tasks done.
            </p>
          </div>
          <ul className={styles.dayEntries}>
            {day.entries.map((entry) => (
              <li key={entry.title} data-category={entry.category}>
                <span className={styles.badge}>
                  <CategoryIcon category={entry.category} />
                </span>
                <span className={styles.entryTitle}>
                  {entry.title}
                  <small>
                    {clockText(entry.start)}, {categoryName(entry.category)}
                  </small>
                </span>
                <span className={styles.entryBar} aria-hidden="true">
                  <span style={{ width: percent(entry.focused / entry.planned) }} />
                </span>
                <span className={styles.entryTime}>
                  {entry.focused} of {entry.planned} min
                </span>
                <span className={styles.entryDone}>
                  {entry.done ? <IconCheck size={18} aria-label="Done" /> : "Open"}
                </span>
              </li>
            ))}
          </ul>
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  )
}
