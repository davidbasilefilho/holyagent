"use client"

import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconMinus,
  IconStarFilled,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import {
  PREVIOUS_WEEK_TOTALS,
  REVIEW_WEEK,
  TAGS,
  TAG_LABELS,
  weekTotals,
  type ReviewDay,
  type TaskTag,
} from "../../_tide/data"
import { formatDuration, speakDuration } from "../../_tide/time"
import { TagIcon } from "./parts"

import ui from "./ui.module.css"
import w from "./week.module.css"

const ENERGY_LABELS: Readonly<Record<ReviewDay["energy"], string>> = {
  1: "Drained",
  2: "Low",
  3: "Okay",
  4: "Good",
  5: "Great",
}

/** The chart's scale: the longest planned or focused day, rounded up to a whole hour. */
const SCALE_MIN =
  Math.ceil(Math.max(...REVIEW_WEEK.flatMap((day) => [day.plannedMin, day.focusedMin])) / 60) * 60

/** A simple face for an energy level, drawn so each level differs in shape and not only in color. */
function Face({
  level,
  size = 40,
}: {
  readonly level: ReviewDay["energy"]
  readonly size?: number
}) {
  return (
    <svg
      className={w.face}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="24" r="20.5" className={w.faceDisc} />
      {level === 1 ? (
        <>
          <path d="M14 21h7M27 21h7" />
          <path d="M17 35q7-6 14 0" />
        </>
      ) : null}
      {level === 2 ? (
        <>
          <circle cx="17.5" cy="21" r="1.6" fill="currentColor" />
          <circle cx="30.5" cy="21" r="1.6" fill="currentColor" />
          <path d="M18 34q6-4 12 0" />
        </>
      ) : null}
      {level === 3 ? (
        <>
          <circle cx="17.5" cy="21" r="1.6" fill="currentColor" />
          <circle cx="30.5" cy="21" r="1.6" fill="currentColor" />
          <path d="M18 32h12" />
        </>
      ) : null}
      {level === 4 ? (
        <>
          <circle cx="17.5" cy="20" r="1.6" fill="currentColor" />
          <circle cx="30.5" cy="20" r="1.6" fill="currentColor" />
          <path d="M16.5 28q7.5 8 15 0" />
        </>
      ) : null}
      {level === 5 ? (
        <>
          <path d="M13.5 22q4-6 8 0M26.5 22q4-6 8 0" />
          <path d="M16 28q8 12 16 0z" fill="currentColor" />
        </>
      ) : null}
    </svg>
  )
}

function daySummary(day: ReviewDay): string {
  return `${day.dayLong}: focused ${speakDuration(day.focusedMin)} of ${speakDuration(day.plannedMin)} planned. Energy ${ENERGY_LABELS[day.energy].toLowerCase()}. ${day.tasksDone} of ${day.tasksPlanned} tasks done.`
}

function DayColumn({
  day,
  index,
  best,
}: {
  readonly day: ReviewDay
  readonly index: number
  readonly best: boolean
}) {
  const style = {
    "--planned": day.plannedMin / SCALE_MIN,
    "--focused": day.focusedMin / SCALE_MIN,
    "--i": index,
  } as CSSProperties
  return (
    <li className={w.day} data-best={best ? "" : undefined} style={style}>
      <span className={ui.srOnly}>{daySummary(day)}</span>
      <div className={w.dayBody} aria-hidden="true">
        <span className={w.dayName}>{day.day}</span>
        <div className={w.bars}>
          <span className={w.planned} />
          <span className={w.focused} />
        </div>
        {best ? (
          <span className={w.star}>
            <IconStarFilled size={18} />
          </span>
        ) : null}
        <div className={w.dayFigures}>
          <span className={`${ui.pixel} ${w.dayFocus}`}>{formatDuration(day.focusedMin)}</span>
          <span className={w.dayPlanned}>of {formatDuration(day.plannedMin)}</span>
        </div>
        <div className={w.energy}>
          <Face level={day.energy} />
          <span className={w.energyLabel}>{ENERGY_LABELS[day.energy]}</span>
        </div>
        <div className={w.done}>
          <span className={w.dots}>
            {Array.from({ length: day.tasksPlanned }, (_, dot) => (
              <span key={dot} className={w.dot} data-done={dot < day.tasksDone ? "" : undefined} />
            ))}
          </span>
          <span className={w.doneText}>
            {day.tasksDone}/{day.tasksPlanned} done
          </span>
        </div>
      </div>
    </li>
  )
}

type Direction = "up" | "down" | "same"

function Change({ direction, text }: { readonly direction: Direction; readonly text: string }) {
  const Glyph =
    direction === "up" ? IconArrowUpRight : direction === "down" ? IconArrowDownRight : IconMinus
  return (
    <span className={w.change}>
      <Glyph size={18} stroke={3} aria-hidden="true" />
      {text}
    </span>
  )
}

function directionOf(diff: number): Direction {
  return diff > 0 ? "up" : diff < 0 ? "down" : "same"
}

function percentChange(current: number, previous: number): { direction: Direction; text: string } {
  const pct = Math.round(((current - previous) / previous) * 100)
  return {
    direction: directionOf(pct),
    text: pct === 0 ? "Same as before" : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"}`,
  }
}

interface Figure {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly before: string
  readonly direction: Direction
  readonly change: string
  readonly spoken: string
}

function buildFigures(totals: ReturnType<typeof weekTotals>): readonly Figure[] {
  const prev = PREVIOUS_WEEK_TOTALS
  const focus = percentChange(totals.focusedMin, prev.focusedMin)
  const planned = percentChange(totals.plannedMin, prev.plannedMin)
  const doneDiff = totals.tasksDone - prev.tasksDone
  const keptNow = Math.round((totals.focusedMin / totals.plannedMin) * 100)
  const keptBefore = Math.round((prev.focusedMin / prev.plannedMin) * 100)
  const keptDiff = keptNow - keptBefore
  return [
    {
      id: "focus",
      label: "Focus time",
      value: formatDuration(totals.focusedMin),
      before: formatDuration(prev.focusedMin),
      direction: focus.direction,
      change: focus.text,
      spoken: `Focus time ${speakDuration(totals.focusedMin)}, ${focus.text} than the week before, which was ${speakDuration(prev.focusedMin)}.`,
    },
    {
      id: "done",
      label: "Tasks done",
      value: String(totals.tasksDone),
      before: String(prev.tasksDone),
      direction: directionOf(doneDiff),
      change:
        doneDiff === 0
          ? "Same as before"
          : `${Math.abs(doneDiff)} ${doneDiff > 0 ? "more" : "fewer"}`,
      spoken: `Tasks done ${totals.tasksDone} of ${totals.tasksPlanned}, ${doneDiff >= 0 ? doneDiff + " more" : -doneDiff + " fewer"} than the week before, which was ${prev.tasksDone}.`,
    },
    {
      id: "planned",
      label: "Planned time",
      value: formatDuration(totals.plannedMin),
      before: formatDuration(prev.plannedMin),
      direction: planned.direction,
      change: planned.text,
      spoken: `Planned time ${speakDuration(totals.plannedMin)}, ${planned.text} than the week before, which was ${speakDuration(prev.plannedMin)}.`,
    },
    {
      id: "kept",
      label: "Plan kept",
      value: `${keptNow}%`,
      before: `${keptBefore}%`,
      direction: directionOf(keptDiff),
      change:
        keptDiff === 0
          ? "Same as before"
          : `${Math.abs(keptDiff)} points ${keptDiff > 0 ? "higher" : "lower"}`,
      spoken: `Plan kept ${keptNow} percent of planned time focused, ${Math.abs(keptDiff)} points ${keptDiff >= 0 ? "higher" : "lower"} than the week before, which was ${keptBefore} percent.`,
    },
  ]
}

/** Focus by tag as a stack of pebbles: the biggest at the bottom, each as tall as its time. */
function PebbleStack({ focusByTag }: { readonly focusByTag: Readonly<Record<TaskTag, number>> }) {
  const total = TAGS.reduce((sum, tag) => sum + focusByTag[tag], 0)
  const biggest = Math.max(...TAGS.map((tag) => focusByTag[tag]))
  const rows = [...TAGS].sort((a, b) => focusByTag[a] - focusByTag[b])
  return (
    <ul className={w.stack}>
      {rows.map((tag, index) => {
        const minutes = focusByTag[tag]
        return (
          <li
            key={tag}
            className={w.stackRow}
            style={
              {
                "--h": `${Math.max(28, (minutes / total) * 330)}px`,
                "--wide": minutes / biggest,
                "--lean": index % 2 === 0 ? 1 : -1,
              } as CSSProperties
            }
          >
            <span className={w.stone} data-tag={tag} aria-hidden="true">
              <TagIcon tag={tag} size={18} />
            </span>
            <span className={w.stackLabel}>
              <span className={w.stackName}>{TAG_LABELS[tag]}</span>
              <span className={`${ui.pixel} ${w.stackTime}`}>
                {formatDuration(minutes)}
                <span className={w.stackShare}> {Math.round((minutes / total) * 100)}%</span>
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** The weekly review: a sticker chart of last week, with the best day and a look back at the week before. */
export function WeekScreen() {
  const totals = weekTotals()
  const best = totals.bestDay
  const figures = buildFigures(totals)
  const overPlan = best.focusedMin - best.plannedMin
  return (
    <div className={w.week}>
      <header className={w.head}>
        <h1 className={w.heading}>Last week</h1>
        <p className={w.sub}>Monday to Sunday, the seven days before today</p>
      </header>

      <section className={w.best} aria-labelledby="best-title">
        <span className={w.bestStar} aria-hidden="true">
          <IconStarFilled size={30} />
        </span>
        <p className={w.bestLabel} id="best-title">
          Best day
        </p>
        <p className={w.bestDay}>{best.dayLong}</p>
        <p className={`${ui.pixel} ${w.bestFocus}`}>{formatDuration(best.focusedMin)}</p>
        <p className={w.bestLine}>
          of focus
          {overPlan > 0 ? `, ${formatDuration(overPlan)} more than planned` : ""}
        </p>
        <div className={w.bestExtras}>
          <span className={w.bestEnergy}>
            <Face level={best.energy} size={36} />
            Energy {ENERGY_LABELS[best.energy].toLowerCase()}
          </span>
          <span className={w.bestTasks}>
            {best.tasksDone} of {best.tasksPlanned} tasks done
          </span>
        </div>
        <p className={w.bestNote}>“{best.note}”</p>
      </section>

      <section className={w.figures} aria-labelledby="figures-title">
        <h2 className={w.cardTitle} id="figures-title">
          Compared with the week before
        </h2>
        <ul className={w.figureList}>
          {figures.map((figure) => (
            <li key={figure.id} className={w.figure}>
              <span className={ui.srOnly}>{figure.spoken}</span>
              <div aria-hidden="true" className={w.figureBody}>
                <span className={w.figureLabel}>{figure.label}</span>
                <span className={`${ui.pixel} ${w.figureValue}`}>{figure.value}</span>
                <Change direction={figure.direction} text={figure.change} />
                <span className={w.figureBefore}>
                  Before: <span className={ui.pixel}>{figure.before}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={w.chart} aria-labelledby="chart-title">
        <div className={w.chartHead}>
          <h2 className={w.cardTitle} id="chart-title">
            Planned and focused, day by day
          </h2>
          <p className={w.key} aria-hidden="true">
            <span className={w.keyItem}>
              <span className={w.keyPlanned} />
              Planned
            </span>
            <span className={w.keyItem}>
              <span className={w.keyFocused} />
              Focused
            </span>
          </p>
        </div>
        <ol className={w.days}>
          {REVIEW_WEEK.map((day, index) => (
            <DayColumn key={day.day} day={day} index={index} best={day.day === best.day} />
          ))}
        </ol>
      </section>

      <section className={w.tags} aria-labelledby="tags-title">
        <h2 className={w.cardTitle} id="tags-title">
          Focus by kind
        </h2>
        <p className={w.tagsSub}>
          <span className={ui.pixel}>{formatDuration(totals.focusedMin)}</span> in total
        </p>
        <PebbleStack focusByTag={totals.focusByTag} />
      </section>
    </div>
  )
}
