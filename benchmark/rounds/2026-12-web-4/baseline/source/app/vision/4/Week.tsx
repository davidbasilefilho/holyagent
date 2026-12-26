"use client"

import { Tabs } from "@base-ui/react/tabs"
import { useState, type CSSProperties } from "react"

import { QUARTER, type ReviewDay, type ReviewTask } from "../../../lib/tide/data"
import { clock24, durationShort, monthDay, numberWord } from "../../../lib/tide/format"
import type { TideState } from "../../../lib/tide/store"
import { capital, hueStyle, ofWords, tileRun } from "./model"
import s from "./mosaic.module.css"
import { Tiles } from "./Tiles"

const pad = (hour: number) => String(hour).padStart(2, "0")

function weekRange(week: readonly ReviewDay[] | null): { from: number; to: number } {
  if (!week) return { from: 7, to: 22 }
  let from = 24
  let to = 0
  for (const task of week.flatMap((day) => day.tasks)) {
    from = Math.min(from, Math.floor(task.start / 60))
    to = Math.max(to, Math.ceil((task.start + task.duration) / 60))
  }
  return from < to ? { from, to } : { from: 7, to: 22 }
}

/** Hues for the review: each title gets the next hue on first sight, so repeats keep their colour. */
function weekHues(week: readonly ReviewDay[] | null): Map<string, number> {
  const hues = new Map<string, number>()
  for (const task of week?.flatMap((day) => day.tasks) ?? []) {
    if (!hues.has(task.title)) hues.set(task.title, hues.size % 6)
  }
  return hues
}

function statusText(task: ReviewTask): string {
  if (task.status === "cancelled") return "Never started"
  if (task.status === "delayed" && task.actualStart !== null) {
    return `Started ${durationShort(task.actualStart - task.start)} late`
  }
  return "On time"
}

/** One day as a small grid: focused tiles solid, planned tiles hatched, the rest hollow. */
function DayMosaic({
  day,
  index,
  range,
  hues,
}: {
  readonly day: ReviewDay
  readonly index: number
  readonly range: { from: number; to: number }
  readonly hues: ReadonlyMap<string, number>
}) {
  const origin = range.from * 60
  const rows = range.to - range.from
  return (
    <span className={s.miniGrid} aria-hidden="true">
      {Array.from({ length: rows * 4 }, (_, cell) => (
        <span
          key={cell}
          className={s.miniCell}
          style={{ gridRow: Math.floor(cell / 4) + 1, gridColumn: (cell % 4) + 1 }}
        />
      ))}
      {day.tasks.map((task) => {
        const run = tileRun(task.duration / QUARTER, task.focused)
        const first = Math.floor((task.start - origin) / QUARTER)
        return run.kinds.map((kind, tile) => {
          const at = first + tile
          return (
            <span
              key={`${task.id}-${tile}`}
              className={s.miniTile}
              data-kind={kind}
              style={
                {
                  ...hueStyle(hues.get(task.title) ?? 0),
                  gridRow: Math.floor(at / 4) + 1,
                  gridColumn: (at % 4) + 1,
                  "--level": kind === "progress" ? run.level : 0,
                  "--delay": `${index * 110 + Math.floor(at / 4) * 16}ms`,
                } as CSSProperties
              }
            >
              <span className={s.fill} />
            </span>
          )
        })
      })}
    </span>
  )
}

/** Last week as one mosaic: seven day grids side by side, a good day visibly fuller. */
export function Week({ state }: { readonly state: TideState | null }) {
  const week = state?.week ?? null
  const totals = state?.totals ?? null
  const range = weekRange(week)
  const hues = weekHues(week)
  const rows = range.to - range.from
  const [chosen, setChosen] = useState<string | null>(null)
  const dayKey = chosen ?? totals?.bestDay.key ?? null

  const tiles = (minutes: number) => Math.round(minutes / QUARTER)
  const first = week?.[0]
  const last = week?.[week.length - 1]

  return (
    <div className={s.week} style={{ "--wrows": rows } as CSSProperties}>
      <div className={s.weekHead}>
        <div>
          <h2 className={s.weekTitle}>Last week</h2>
          <p className={s.weekDates}>
            {first && last ? `${monthDay(first.date)} to ${monthDay(last.date)}` : "\u00a0"}
          </p>
        </div>
        {totals ? (
          <dl className={s.weekStats}>
            <div className={s.weekStat} data-lead="">
              <dt>Tiles focused</dt>
              <dd>
                {tiles(totals.focused)} <span>of</span> {tiles(totals.planned)}
              </dd>
            </div>
            <div className={s.weekStat}>
              <dt>Tasks done</dt>
              <dd>
                {totals.done} <span>of</span> {totals.total}
              </dd>
            </div>
            <div className={s.weekStat}>
              <dt>Starts</dt>
              <dd className={s.weekStatText}>
                {totals.onTime} on time, {numberWord(totals.delayed)} late,{" "}
                {numberWord(totals.cancelled)} never begun
              </dd>
            </div>
            <div className={s.weekStat}>
              <dt>Fullest day</dt>
              <dd className={s.weekStatText}>{totals.bestDay.weekday}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      {week && dayKey ? (
        <Tabs.Root
          className={s.weekBody}
          value={dayKey}
          onValueChange={(value) => setChosen(String(value))}
        >
          <div className={s.mosaicWrap}>
            <ol className={s.weekHours} aria-hidden="true">
              {Array.from({ length: rows }, (_, index) => (
                <li key={index}>{pad(range.from + index)}</li>
              ))}
            </ol>
            <Tabs.List className={s.mosaic} aria-label="Days of last week" activateOnFocus>
              {week.map((day, index) => (
                <Tabs.Tab
                  key={day.key}
                  value={day.key}
                  className={s.dayTab}
                  aria-label={`${day.weekday}, ${monthDay(day.date)}: ${tiles(day.focused)} of ${tiles(day.planned)} tiles focused, ${ofWords(day.done, day.total)} tasks done`}
                >
                  <span className={s.dayName} aria-hidden="true">
                    {day.short} <b>{day.date.getDate()}</b>
                  </span>
                  <DayMosaic day={day} index={index} range={range} hues={hues} />
                  <span className={s.dayTally} aria-hidden="true">
                    <b>
                      {tiles(day.focused)}
                      <small> of {tiles(day.planned)}</small>
                    </b>
                    <span>{capital(ofWords(day.done, day.total))} done</span>
                  </span>
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </div>

          {week.map((day) => (
            <Tabs.Panel key={day.key} value={day.key} className={s.dayPanel}>
              <h3 className={s.dayPanelTitle}>
                {day.weekday}, {monthDay(day.date)}
              </h3>
              <p className={s.dayNote}>{day.note}</p>
              <p className={s.dayFigures}>
                {durationShort(day.focused)} focused of {durationShort(day.planned)} planned
              </p>
              <ul className={s.dayTasks}>
                {day.tasks.map((task) => (
                  <li key={task.id} className={s.dayTask}>
                    <Tiles
                      run={tileRun(task.duration / QUARTER, task.focused)}
                      hue={hues.get(task.title) ?? 0}
                      size="s"
                      columns={8}
                      done={task.done}
                    />
                    <span className={s.dayTaskText}>
                      <span className={s.dayTaskTitle}>
                        {task.title}
                        {task.done ? <span className="sr-only">, done</span> : null}
                      </span>
                      <span className={s.dayTaskMeta}>
                        {clock24(task.start)}, {durationShort(task.focused)} of{" "}
                        {durationShort(task.duration)} focused
                      </span>
                    </span>
                    <span className={s.status} data-status={task.status}>
                      {statusText(task)}
                    </span>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          ))}
        </Tabs.Root>
      ) : (
        <div className={s.weekBody} />
      )}
    </div>
  )
}
