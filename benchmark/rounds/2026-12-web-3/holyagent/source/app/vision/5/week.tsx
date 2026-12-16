"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { useState } from "react"

import {
  CATEGORIES,
  PAST_WEEK,
  formatDuration,
  todaySummary,
  weekTotals,
  type Category,
  type Task,
} from "../../tide/data"
import { useTicker } from "../../tide/use-tide"
import { usePebble } from "./context"
import { CATEGORY_ICON, CATEGORY_TONE, fullWeekday } from "./meta"

import tones from "./tones.module.css"
import styles from "./week.module.css"

const PLOT_HEIGHT = 232

/** One column of the chart: a past day, or today so far. */
interface Day {
  readonly key: string
  readonly label: string
  readonly date: string
  readonly title: string
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly byCategory: Readonly<Record<Category, number>>
  readonly note: string
  readonly today: boolean
}

function emptyCategories(): Record<Category, number> {
  return { deep: 0, admin: 0, meeting: 0, personal: 0, health: 0 }
}

function percent(focused: number, planned: number): number {
  return planned === 0 ? 0 : Math.round((focused / planned) * 100)
}

/** Today's numbers from the live tasks, with the stretch that is running counted in. */
function todayDay(tasks: readonly Task[], liveMs: number, liveCategory: Category | null): Day {
  const byCategory = emptyCategories()
  const totals = new Map<Category, number>()
  for (const task of tasks) {
    totals.set(task.category, (totals.get(task.category) ?? 0) + task.focusedMs)
  }
  if (liveCategory !== null) totals.set(liveCategory, (totals.get(liveCategory) ?? 0) + liveMs)
  let focusedMinutes = 0
  for (const category of CATEGORIES) {
    const minutes = Math.round((totals.get(category.id) ?? 0) / 60_000)
    byCategory[category.id] = minutes
    focusedMinutes += minutes
  }
  const summary = todaySummary(tasks)
  return {
    key: "today",
    label: "Today",
    date: "",
    title: "Today so far",
    plannedMinutes: summary.plannedMinutes,
    focusedMinutes,
    tasksPlanned: tasks.length,
    tasksDone: summary.tasksDone,
    byCategory,
    note: "Live: this updates as you focus and tick pebbles off.",
    today: true,
  }
}

function describe(day: Day): string {
  return `${day.label} ${day.date}`.trim()
}

export function Week() {
  const api = usePebble()
  const { tasks, timer, activeTask } = api.tide
  const running = timer.status === "running" && activeTask !== null
  const now = useTicker(running ? 1000 : null)
  const liveMs =
    running && now !== null && timer.runningSince !== null
      ? Math.max(0, now - timer.runningSince)
      : 0

  const today = todayDay(tasks, liveMs, running ? (activeTask?.category ?? null) : null)
  const past: Day[] = PAST_WEEK.map((day) => ({
    key: `d${day.date}`,
    label: day.weekday,
    date: String(day.date),
    title: `${fullWeekday(day.weekday)} ${day.date}`,
    plannedMinutes: day.plannedMinutes,
    focusedMinutes: day.focusedMinutes,
    tasksPlanned: day.tasksPlanned,
    tasksDone: day.tasksDone,
    byCategory: day.byCategory,
    note: day.note,
    today: false,
  }))
  const days = [...past, today]
  const totals = weekTotals()
  const best = totals.bestDay
  const toughest = PAST_WEEK.reduce((low, day) =>
    percent(day.focusedMinutes, day.plannedMinutes) <
    percent(low.focusedMinutes, low.plannedMinutes)
      ? day
      : low,
  )
  const topCategory = CATEGORIES.reduce((top, category) =>
    totals.byCategory[category.id] > totals.byCategory[top.id] ? category : top,
  )

  const [selected, setSelected] = useState(`d${best.date}`)
  const day = days.find((item) => item.key === selected) ?? past[0]!

  const peak = Math.max(60, ...days.flatMap((item) => [item.plannedMinutes, item.focusedMinutes]))
  const ceiling = Math.ceil(peak / 120) * 120
  const scale = PLOT_HEIGHT / ceiling
  const gridMarks = Array.from({ length: ceiling / 120 }, (_, index) => (index + 1) * 120)

  const dayCategories = CATEGORIES.filter((category) => day.byCategory[category.id] > 0).toSorted(
    (a, b) => day.byCategory[b.id] - day.byCategory[a.id],
  )
  const gap = day.focusedMinutes - day.plannedMinutes
  const comparison =
    day.plannedMinutes === 0
      ? "Nothing planned"
      : gap === 0
        ? "Right on plan"
        : `${formatDuration(Math.abs(gap))} ${gap < 0 ? "under" : "over"} plan`

  return (
    <section className={styles.week} aria-labelledby="week-title">
      <header className={styles.header}>
        <h2 id="week-title" className={styles.title}>
          Last week
        </h2>
        <p className={styles.lead}>
          You focused for <strong>{formatDuration(totals.focusedMinutes)}</strong> of{" "}
          {formatDuration(totals.plannedMinutes)} planned, {Math.round(totals.focusRatio * 100)}%,
          and finished <strong>{totals.tasksDone}</strong> of {totals.tasksPlanned} tasks.
        </p>
      </header>

      <div className={styles.chart}>
        <div className={styles.grid} style={{ height: PLOT_HEIGHT }} aria-hidden="true">
          {gridMarks.map((minutes) => (
            <span key={minutes} className={styles.mark} style={{ bottom: minutes * scale }}>
              <span className={styles.markLabel}>{minutes / 60} h</span>
            </span>
          ))}
        </div>
        <ToggleGroup
          className={styles.columns}
          aria-label="Pick a day to see where its time went"
          value={[selected]}
          onValueChange={(value) => {
            const next = value[0]
            if (next !== undefined) setSelected(next)
          }}
        >
          {days.map((item) => (
            <Toggle
              key={item.key}
              value={item.key}
              className={styles.column}
              data-today={item.today || undefined}
              aria-label={`${describe(item)}: ${formatDuration(item.focusedMinutes)} focused of ${formatDuration(
                item.plannedMinutes,
              )} planned, ${item.tasksDone} of ${item.tasksPlanned} tasks done`}
            >
              <span className={styles.plot} style={{ height: PLOT_HEIGHT }} aria-hidden="true">
                <span
                  className={styles.planned}
                  style={{ height: Math.max(2, item.plannedMinutes * scale) }}
                />
                <span className={styles.stack}>
                  {CATEGORIES.map((category) =>
                    item.byCategory[category.id] > 0 ? (
                      <span
                        key={category.id}
                        className={`${styles.segment} ${tones[CATEGORY_TONE[category.id]]}`}
                        style={{ height: Math.max(8, item.byCategory[category.id] * scale) }}
                      />
                    ) : null,
                  )}
                </span>
              </span>
              <span className={styles.dayLabel} aria-hidden="true">
                <span className={styles.dayName}>{item.label}</span>
                <span className={styles.dayDate}>{item.date}</span>
              </span>
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <ul className={styles.legend} aria-label="Colors">
        {CATEGORIES.map((category) => {
          const Icon = CATEGORY_ICON[category.id]
          return (
            <li
              key={category.id}
              className={`${styles.legendItem} ${tones[CATEGORY_TONE[category.id]]}`}
            >
              <span className={styles.swatch} aria-hidden="true" />
              <Icon size={16} stroke={2.2} aria-hidden="true" />
              {category.label}
            </li>
          )
        })}
        <li className={styles.legendItem}>
          <span className={styles.swatchPlanned} aria-hidden="true" />
          Planned
        </li>
      </ul>

      <article className={styles.detail} aria-labelledby="week-detail-title">
        <h3 id="week-detail-title" className={styles.subtitle}>
          {day.title}
        </h3>
        <p className={styles.detailLine}>
          {formatDuration(day.focusedMinutes)} focused of {formatDuration(day.plannedMinutes)}{" "}
          planned, {comparison.toLowerCase()}. {day.tasksDone} of {day.tasksPlanned} tasks done.
        </p>
        {dayCategories.length === 0 ? (
          <p className={styles.detailLine}>No focus time yet.</p>
        ) : (
          <ul className={styles.breakdown}>
            {dayCategories.map((category) => {
              const Icon = CATEGORY_ICON[category.id]
              return (
                <li
                  key={category.id}
                  className={`${styles.breakItem} ${tones[CATEGORY_TONE[category.id]]}`}
                >
                  <span className={styles.swatch} aria-hidden="true" />
                  <Icon size={16} stroke={2.2} aria-hidden="true" />
                  <span className={styles.breakName}>{category.label}</span>
                  <span>{formatDuration(day.byCategory[category.id])}</span>
                </li>
              )
            })}
          </ul>
        )}
        <p className={styles.note}>{day.note}</p>
      </article>

      <section className={styles.highlights} aria-labelledby="highlights-title">
        <h3 id="highlights-title" className={styles.subtitle}>
          Highlights
        </h3>
        <ul className={styles.highlightList}>
          <li>
            <strong>{fullWeekday(best.weekday)} was the high point.</strong>{" "}
            {formatDuration(best.focusedMinutes)} focused and {best.tasksDone} of{" "}
            {best.tasksPlanned} tasks done. {best.note}
          </li>
          <li>
            <strong>{topCategory.label} took the biggest share.</strong>{" "}
            {formatDuration(totals.byCategory[topCategory.id])}, or{" "}
            {percent(totals.byCategory[topCategory.id], totals.focusedMinutes)}% of everything you
            focused on.
          </li>
          <li>
            <strong>{fullWeekday(toughest.weekday)} was the toughest.</strong> It ended{" "}
            {formatDuration(toughest.plannedMinutes - toughest.focusedMinutes)} short of plan.{" "}
            {toughest.note}
          </li>
          <li>
            <strong>The weekend stayed light.</strong> Saturday and Sunday together added{" "}
            {formatDuration(
              (PAST_WEEK[5]?.focusedMinutes ?? 0) + (PAST_WEEK[6]?.focusedMinutes ?? 0),
            )}{" "}
            of focus, mostly errands, walking and planning ahead.
          </li>
        </ul>
      </section>

      <table className={styles.table}>
        <caption className={styles.subtitle}>Day by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Done</th>
            <th scope="col">Of plan</th>
          </tr>
        </thead>
        <tbody>
          {days.map((item) => (
            <tr key={item.key} data-selected={item.key === selected || undefined}>
              <th scope="row">
                {describe(item)}
                {item.date === String(best.date) ? <span className={styles.tag}>Best</span> : null}
                {item.date === String(toughest.date) ? (
                  <span className={styles.tag}>Toughest</span>
                ) : null}
              </th>
              <td>
                {formatDuration(item.focusedMinutes)}{" "}
                <span className={styles.of}>of {formatDuration(item.plannedMinutes)}</span>
              </td>
              <td>
                {item.tasksDone} of {item.tasksPlanned}
              </td>
              <td>{percent(item.focusedMinutes, item.plannedMinutes)}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Last week</th>
            <td>
              {formatDuration(totals.focusedMinutes)}{" "}
              <span className={styles.of}>of {formatDuration(totals.plannedMinutes)}</span>
            </td>
            <td>
              {totals.tasksDone} of {totals.tasksPlanned}
            </td>
            <td>{Math.round(totals.focusRatio * 100)}%</td>
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
