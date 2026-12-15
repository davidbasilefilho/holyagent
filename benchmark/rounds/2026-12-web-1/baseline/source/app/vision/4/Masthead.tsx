"use client"

import { Tabs } from "@base-ui/react/tabs"
import { IconArrowLeft, IconPlus } from "@tabler/icons-react"
import Link from "next/link"

import { formatDuration, formatLongDate, minuteOfDay, todayTotals, useNow, useTide } from "../../../lib/tide"
import { pad2 } from "./format"
import { usePosterUI } from "./ui-context"
import p from "./poster.module.css"

/** The poster's head: the current hour as a giant numeral, the wordmark, today's figures and the views. */
export function Masthead() {
  const { state } = useTide()
  const ui = usePosterUI()
  const now = useNow()
  const minute = now === null ? null : minuteOfDay(now)
  const totals = todayTotals(state, now)
  const hour = minute === null ? null : Math.floor(minute / 60)
  const minutes = minute === null ? null : Math.floor(minute % 60)

  return (
    <header className={p.masthead}>
      <div className={p.clockCell}>
        <p className={p.clockLabel}>Now</p>
        <p className={p.clock}>
          {hour === null || minutes === null ? (
            <span className={p.clockPending} aria-hidden="true">
              00<span className={p.clockMinutes}>:00</span>
            </span>
          ) : (
            <time dateTime={`${pad2(hour)}:${pad2(minutes)}`}>
              {pad2(hour)}
              <span className={p.clockMinutes}>:{pad2(minutes)}</span>
            </time>
          )}
        </p>
      </div>

      <div className={p.titleCell}>
        <div className={p.titleTop}>
          <h1 className={p.wordmark}>Tide</h1>
          <Link href="/" className={p.backLink}>
            <IconArrowLeft size={18} stroke={3} aria-hidden />
            All visions
          </Link>
        </div>
        <p className={p.dateLine}>{now === null ? "Today" : formatLongDate(new Date(now))}</p>
      </div>

      <dl className={p.stats}>
        <div className={p.stat}>
          <dt>Planned</dt>
          <dd>{formatDuration(totals.plannedMinutes)}</dd>
        </div>
        <div className={p.stat}>
          <dt>Focused</dt>
          <dd>{formatDuration(Math.floor(totals.focusedMinutes))}</dd>
        </div>
        <div className={p.stat}>
          <dt>Done</dt>
          <dd>
            {pad2(totals.tasksDone)}
            <span className={p.statOf}>/{pad2(totals.tasksTotal)}</span>
          </dd>
        </div>
      </dl>

      <div className={p.navRow}>
        <Tabs.List className={p.tabs} aria-label="Views">
          <Tabs.Tab value="today" className={p.tab}>
            Today
          </Tabs.Tab>
          <Tabs.Tab value="week" className={p.tab}>
            Last week
          </Tabs.Tab>
        </Tabs.List>
        <button type="button" className={p.press} data-poster-new="" onClick={ui.openNew}>
          <IconPlus size={20} stroke={3.5} aria-hidden />
          New task
        </button>
      </div>
    </header>
  )
}
