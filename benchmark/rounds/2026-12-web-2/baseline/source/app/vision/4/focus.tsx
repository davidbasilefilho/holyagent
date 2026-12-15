"use client"

import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { useState } from "react"

import {
  DAY_END,
  DAY_START,
  formatClock,
  formatDuration,
  formatDurationShort,
  formatTimer,
  minuteOfDay,
  sessionElapsedMs,
  speakTimer,
  taskFocusedMs,
  taskProgress,
  taskRemainingMs,
  useTide,
} from "../../../lib/tide"
import s from "./poster.module.css"
import { TAG_CLASS, TAG_CODE, cx } from "./shared"
import { HourRows } from "./timeline"

/** FOCUS: the running task as a poster, with the hours around now beneath it. */
export function Focus({ now }: { readonly now: number | null }) {
  const tide = useTide()
  const [pick, setPick] = useState<string | null>(null)
  const focus = tide.focus
  const nowMin = now === null ? null : minuteOfDay(now)

  const candidates = [...tide.scheduled, ...tide.unscheduled].filter((t) => !t.done || t.id === focus?.taskId)
  const upcoming =
    nowMin === null
      ? candidates[0]
      : (candidates.find((t) => t.startMin !== null && t.startMin + t.durationMin > nowMin) ?? candidates[0])
  const selectedId =
    (pick && candidates.some((t) => t.id === pick) ? pick : null) ?? focus?.taskId ?? upcoming?.id ?? null
  const task = selectedId ? tide.getTask(selectedId) : undefined
  const isCurrent = task !== undefined && focus?.taskId === task.id
  const running = isCurrent && focus?.status === "running"
  const paused = isCurrent && focus?.status === "paused"

  const remaining = task ? taskRemainingMs(task, focus, now) : 0
  const progress = task ? taskProgress(task, focus, now) : 0
  const over = remaining < 0
  const numeral = now === null || !task ? "--:--" : formatTimer(remaining)

  const nowHour = nowMin === null ? 9 : Math.floor(nowMin / 60)
  const first = Math.min(Math.max(DAY_START / 60, nowHour - 1), DAY_END / 60 - 4)
  const stripHours = [first, first + 1, first + 2, first + 3]

  const primary = () => {
    if (!task) return
    if (running) {
      tide.pauseFocus()
      tide.announce(`Paused. ${speakTimer(remaining)} left on ${task.title}.`)
    } else if (paused) {
      tide.resumeFocus()
      tide.announce(`Resumed ${task.title}.`)
    } else {
      tide.startFocus(task.id)
      setPick(null)
      tide.announce(`Focus started on ${task.title}. ${speakTimer(remaining)} planned.`)
    }
  }

  return (
    <div className={s.focusPoster}>
      <div className={s.focusTop}>
        <p className={s.kicker}>
          {running ? "Now focusing" : paused ? "Paused" : focus ? "Up next · another task is running" : "Ready"}
        </p>
        {task ? (
          <p className={s.kickerRight}>
            <span className={cx(s.tagChip, TAG_CLASS[task.tag])}>{TAG_CODE[task.tag]}</span>
            {task.startMin !== null ? formatClock(task.startMin) : "Unscheduled"} ·{" "}
            {formatDuration(task.durationMin)}
          </p>
        ) : null}
      </div>

      <h2 className={s.focusTitle} key={task?.id ?? "none"}>
        {task ? task.title : "Nothing to focus on"}
      </h2>

      <div className={s.bigTime} aria-hidden="true">
        <span className={cx(s.bigDigits, numeral.length > 6 && s.bigDigitsLong, over && s.bigOver)}>{numeral}</span>
      </div>
      <p className={s.srOnly}>
        {task && now !== null ? `${speakTimer(remaining)} ${over ? "over plan" : "left"} on ${task.title}.` : ""}
      </p>

      <div className={s.focusBar}>
        <Progress.Root value={Math.round(progress * 100)} aria-label="Focused share of the planned time">
          <Progress.Track className={s.focusBarTrack}>
            <Progress.Indicator className={s.focusBarFill} />
          </Progress.Track>
        </Progress.Root>
        <p className={s.focusStats}>
          <span>
            <b>{task ? formatDurationShort(taskFocusedMs(task, focus, now) / 60000) : "0m"}</b> of{" "}
            {task ? formatDurationShort(task.durationMin) : "0m"} focused
          </span>
          <span>
            Session <b className={s.tabular}>{isCurrent ? formatTimer(sessionElapsedMs(focus, now)) : "00:00"}</b>
          </span>
          <span className={over ? s.overChip : undefined}>{over ? "Over plan" : `${Math.round(progress * 100)}%`}</span>
        </p>
      </div>

      <div className={s.controls}>
        <button type="button" className={cx(s.control, s.controlMain)} onClick={primary} disabled={!task || task.done}>
          {running ? (
            <IconPlayerPauseFilled size={36} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={36} aria-hidden="true" />
          )}
          <span>{running ? "Pause" : paused ? "Resume" : focus ? "Switch" : "Start"}</span>
        </button>
        <button
          type="button"
          className={s.control}
          disabled={!focus}
          onClick={() => {
            const t = focus ? tide.getTask(focus.taskId) : undefined
            tide.stopFocus()
            tide.announce(t ? `Stopped. Time banked on ${t.title}.` : "Stopped.")
          }}
        >
          <IconPlayerStopFilled size={36} aria-hidden="true" />
          <span>Stop</span>
        </button>
        <button
          type="button"
          className={s.control}
          disabled={!task || task.done}
          onClick={() => {
            if (!task) return
            tide.toggleDone(task.id)
            setPick(null)
            tide.announce(`${task.title} done.`)
          }}
        >
          <IconCheck size={36} stroke={3} aria-hidden="true" />
          <span>Done</span>
        </button>
      </div>

      <div className={s.focusSplit}>
        <section className={s.pickWrap} aria-labelledby="poster-pick">
          <h3 id="poster-pick" className={s.miniTitle}>
            Pick a task
          </h3>
          <ToggleGroup
            className={s.pickList}
            value={selectedId ? [selectedId] : []}
            onValueChange={(value) => {
              if (value[0]) setPick(value[0])
            }}
            aria-labelledby="poster-pick"
            orientation="vertical"
          >
            {candidates.map((t) => (
              <Toggle key={t.id} value={t.id} className={s.pickItem}>
                <span className={cx(s.pickSwatch, TAG_CLASS[t.tag])} aria-hidden="true" />
                <span className={s.pickName}>{t.title}</span>
                <span className={s.pickTime}>
                  {focus?.taskId === t.id ? "● Live" : t.startMin !== null ? formatClock(t.startMin) : "Stack"}
                </span>
              </Toggle>
            ))}
          </ToggleGroup>
        </section>
        <section className={s.stripWrap} aria-labelledby="poster-strip">
          <h3 id="poster-strip" className={s.miniTitle}>
            Against the clock
          </h3>
          <HourRows hours={stripHours} now={now} compact label="The hours around now" />
        </section>
      </div>
    </div>
  )
}
