"use client"

import { Progress } from "@base-ui/react/progress"
import { Select } from "@base-ui/react/select"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconSelector,
} from "@tabler/icons-react"
import { useEffect, useId, useRef, useState, type CSSProperties } from "react"

import { DAY_END_MIN, DAY_START_MIN, type Task } from "../../_tide/data"
import { useNow } from "../../_tide/hooks"
import { liveStretch, taskFocusedSec, taskRemainingSec, type Tide } from "../../_tide/store"
import {
  formatClock,
  formatDuration,
  formatTimer,
  minuteOfDay,
  speakDuration,
} from "../../_tide/time"
import { TagChip, formatRange, usePortalContainer } from "./parts"

import s from "./focus.module.css"
import ui from "./ui.module.css"

const DAY_MIN = DAY_END_MIN - DAY_START_MIN
/** The hours labeled under the day strip. */
const STRIP_HOURS = [7, 10, 13, 16, 19, 22] as const

const percent = (minute: number) =>
  Math.min(100, Math.max(0, ((minute - DAY_START_MIN) / DAY_MIN) * 100))

/** An organic blob, drawn once; the liquid inside it is clipped to this outline. */
const BLOB_PATH =
  "M206 22 C318 22 388 110 378 206 C368 310 290 380 186 376 C80 372 14 300 22 192 C30 86 104 22 206 22 Z"
/** Two periods of a wave, so sliding it by one period loops without a seam. */
const WAVE_PATH = "M0 0 Q100 -20 200 0 T400 0 T600 0 T800 0 V440 H0 Z"

interface FocusBlobProps {
  readonly task: Task
  /** Share of the planned time still left, from 0 to 1. */
  readonly level: number
  readonly running: boolean
  readonly over: boolean
  readonly readout: string
  readonly caption: string
  readonly valueText: string
}

/** The big blob: it drains as the remaining time runs out. */
function FocusBlob({ task, level, running, over, readout, caption, valueText }: FocusBlobProps) {
  const clipId = useId()
  // The liquid's surface travels from the top of the blob (full) to below its bottom (empty).
  const surface = 18 + (1 - level) * 366
  return (
    <Progress.Root
      className={s.blob}
      data-tag={task.tag}
      data-running={running ? "" : undefined}
      data-over={over ? "" : undefined}
      value={Math.round(level * 100)}
      min={0}
      max={100}
      aria-label="Time left on the task"
      aria-valuetext={valueText}
    >
      <svg className={s.blobSvg} viewBox="0 0 400 400" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clipId}>
            <path d={BLOB_PATH} />
          </clipPath>
        </defs>
        <path d={BLOB_PATH} className={s.blobBase} />
        <g clipPath={`url(#${clipId})`}>
          <g className={s.level} style={{ transform: `translateY(${surface}px)` }}>
            <g className={s.waveBack}>
              <path d={WAVE_PATH} />
            </g>
            <g className={s.waveFront}>
              <path d={WAVE_PATH} />
            </g>
          </g>
        </g>
        <path d={BLOB_PATH} className={s.blobEdge} />
      </svg>
      <div className={s.readout} aria-hidden="true">
        <span className={`${ui.pixel} ${s.time}`} data-long={readout.length > 5 ? "" : undefined}>
          {readout}
        </span>
        <span className={s.caption}>{caption}</span>
      </div>
    </Progress.Root>
  )
}

interface DayStripProps {
  readonly tide: Tide
  readonly task: Task | null
}

/** The mini timeline: where now is, the task's span and the focus sessions logged today. */
function DayStrip({ tide, task }: DayStripProps) {
  const now = useNow()
  const nowMin = now === null ? null : minuteOfDay(now)
  const live = liveStretch(tide.timer, now)
  const sessions = tide.sessions.map((session) => ({
    id: session.id,
    start: session.startMin,
    length: session.durationSec / 60,
  }))
  const liveLength = live === null ? 0 : Math.max(0, live.endMin - live.startMin)
  const sessionCount = sessions.length + (live === null ? 0 : 1)
  const loggedMin = sessions.reduce((sum, session) => sum + session.length, 0) + liveLength
  const span =
    task !== null && task.start !== null ? { start: task.start, length: task.durationMin } : null
  const inDay = nowMin !== null && nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN

  return (
    <section className={s.strip} aria-labelledby="strip-title">
      <h2 className={s.stripTitle} id="strip-title">
        Your day
      </h2>
      <div className={s.stripFrame} aria-hidden="true">
        <div className={s.stripTrack}>
          {span !== null && task !== null ? (
            <span
              className={s.band}
              data-tag={task.tag}
              style={
                {
                  left: `${percent(span.start)}%`,
                  width: `${percent(span.start + span.length) - percent(span.start)}%`,
                } as CSSProperties
              }
            />
          ) : null}
          {sessions.map((session) => (
            <span
              key={session.id}
              className={s.session}
              style={{
                left: `${percent(session.start)}%`,
                width: `${percent(session.start + session.length) - percent(session.start)}%`,
              }}
            />
          ))}
          {live !== null ? (
            <span
              className={s.session}
              data-live=""
              style={{
                left: `${percent(live.startMin)}%`,
                width: `${percent(live.endMin) - percent(live.startMin)}%`,
              }}
            />
          ) : null}
          {inDay ? (
            <span className={s.nowMark} style={{ left: `${percent(nowMin)}%` }}>
              <span className={`${ui.pixel} ${s.nowPill}`}>{formatClock(nowMin)}</span>
            </span>
          ) : null}
        </div>
        <div className={s.hourRow}>
          {STRIP_HOURS.map((hour) => (
            <span
              key={hour}
              className={`${ui.pixel} ${s.hourTick}`}
              style={{ left: `${percent(hour * 60)}%` }}
            >
              {String(hour).padStart(2, "0")}
            </span>
          ))}
        </div>
      </div>
      <ul className={s.legend}>
        <li className={s.legendItem}>
          <span className={s.legendNow} aria-hidden="true" />
          Now <span className={ui.pixel}>{nowMin === null ? "--:--" : formatClock(nowMin)}</span>
        </li>
        <li className={s.legendItem}>
          <span className={s.legendBand} data-tag={task?.tag} aria-hidden="true" />
          {span === null || task === null ? (
            "Task not on the rail yet"
          ) : (
            <>
              Task <span className={ui.pixel}>{formatRange(span.start, span.length)}</span>
            </>
          )}
        </li>
        <li className={s.legendItem}>
          <span className={s.legendSession} aria-hidden="true" />
          {sessionCount === 0 ? (
            "No focus logged yet"
          ) : (
            <>
              Focus logged{" "}
              <span className={ui.pixel}>
                {sessionCount} {sessionCount === 1 ? "session" : "sessions"},{" "}
                {formatDuration(loggedMin)}
              </span>
            </>
          )}
        </li>
      </ul>
    </section>
  )
}

interface FocusScreenProps {
  readonly tide: Tide
  readonly announce: (message: string) => void
  /** Counts up when a focus run starts from another screen, to move focus to the controls. */
  readonly ping: number
  readonly onAdd: () => void
}

export function FocusScreen({ tide, announce, ping, onAdd }: FocusScreenProps) {
  const now = useNow()
  const container = usePortalContainer()
  const { timer, activeTask } = tide
  const mainRef = useRef<HTMLButtonElement>(null)
  const [pickedId, setPickedId] = useState<string | null>(null)

  const nowMin = now === null ? DAY_START_MIN : minuteOfDay(now)
  const open = tide.tasks.filter((task) => !task.done)
  const upNext =
    tide.scheduled.find((task) => !task.done && (task.start ?? 0) + task.durationMin > nowMin) ??
    open[0] ??
    null
  const picked = open.find((task) => task.id === pickedId)
  const target = activeTask ?? picked ?? upNext
  const isActive = target !== null && activeTask?.id === target.id

  const planned = target === null ? 0 : target.durationMin * 60
  const remaining = target === null ? 0 : taskRemainingSec(target, timer, now)
  const focused = target === null ? 0 : taskFocusedSec(target, timer, now)
  const level = planned === 0 ? 0 : Math.min(1, Math.max(0, remaining / planned))
  const over = target !== null && remaining < 0
  const running = isActive && timer.status === "running"
  const paused = isActive && timer.status === "paused"

  const readout = over ? `+${formatTimer(-remaining)}` : formatTimer(remaining)
  const caption =
    target === null ? "" : over ? "over the plan" : `left of ${formatDuration(target.durationMin)}`
  const valueText =
    target === null
      ? ""
      : over
        ? `${speakDuration(Math.ceil(-remaining / 60))} over the planned ${speakDuration(target.durationMin)}`
        : `${speakDuration(Math.ceil(remaining / 60))} left of ${speakDuration(target.durationMin)}`

  // Moving focus to the controls when a run starts from Today.
  useEffect(() => {
    if (ping > 0) mainRef.current?.focus()
  }, [ping])

  // Say once when the planned time runs out.
  const announceRef = useRef(announce)
  useEffect(() => {
    announceRef.current = announce
  })
  const overtime = running && over
  const targetTitle = target?.title ?? ""
  useEffect(() => {
    if (overtime)
      announceRef.current(`The planned time for ${targetTitle} is up. Keep going or stop.`)
  }, [overtime, targetTitle])

  const switchId = useId()

  if (target === null) {
    return (
      <div className={s.focus}>
        <header className={s.head}>
          <h1 className={s.heading}>Focus</h1>
        </header>
        <div className={s.empty}>
          <p className={s.emptyTitle}>Nothing to focus on yet</p>
          <p className={s.emptyText}>
            Every task is done. Add one, then come back to start the timer.
          </p>
          <button type="button" className={`${ui.pill} ${ui.pillPrimary}`} onClick={onAdd}>
            <IconPlus size={20} stroke={3} aria-hidden="true" />
            Add a task
          </button>
        </div>
        <DayStrip tide={tide} task={null} />
      </div>
    )
  }

  const start = () => {
    tide.startFocus(target.id)
    announce(`Focus started on ${target.title}. ${target.durationMin} minutes planned.`)
  }
  const pause = () => {
    tide.pauseFocus()
    announce(`Paused. ${speakDuration(Math.max(0, Math.ceil(remaining / 60)))} left.`)
  }
  const resume = () => {
    tide.resumeFocus()
    announce("Focus resumed.")
  }
  const stop = () => {
    setPickedId(target.id)
    tide.stopFocus()
    announce(`Focus stopped. ${formatDuration(focused / 60)} logged on ${target.title}.`)
  }
  const finish = () => {
    const next = open.find((task) => task.id !== target.id)
    setPickedId(null)
    tide.toggleDone(target.id)
    announce(
      next === undefined
        ? `Marked ${target.title} done. Nothing else is left today.`
        : `Marked ${target.title} done. Up next: ${next.title}.`,
    )
  }

  const status = running ? "Running" : paused ? "Paused" : "Ready"

  return (
    <div className={s.focus}>
      <header className={s.head}>
        <h1 className={s.heading}>Focus</h1>
        <span className={s.status} data-state={running ? "running" : paused ? "paused" : "ready"}>
          {paused ? (
            <IconPlayerPauseFilled size={14} aria-hidden="true" />
          ) : (
            <span className={s.statusDot} aria-hidden="true" />
          )}
          {status}
        </span>
      </header>

      <section className={s.stage} aria-label="Focus timer">
        <div className={s.task}>
          <TagChip tag={target.tag} />
          <h2 className={s.taskName}>{target.title}</h2>
          <p className={s.taskMeta}>
            Planned <span className={ui.pixel}>{formatDuration(target.durationMin)}</span>
            {focused >= 30 ? (
              <>
                , focused <span className={ui.pixel}>{formatDuration(focused / 60)}</span> so far
              </>
            ) : null}
          </p>
        </div>

        <FocusBlob
          task={target}
          level={level}
          running={running}
          over={over}
          readout={readout}
          caption={caption}
          valueText={valueText}
        />

        <div className={s.controls}>
          <button
            type="button"
            className={s.control}
            onClick={stop}
            disabled={timer.status === "idle"}
          >
            <span className={s.disc} data-kind="stop">
              <IconPlayerStopFilled size={26} aria-hidden="true" />
            </span>
            Stop
          </button>
          <button
            type="button"
            ref={mainRef}
            className={`${s.control} ${s.controlMain}`}
            onClick={running ? pause : paused ? resume : start}
          >
            <span className={s.disc} data-kind="main">
              {running ? (
                <IconPlayerPauseFilled size={40} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={40} aria-hidden="true" />
              )}
            </span>
            {running ? "Pause" : paused ? "Resume" : "Start"}
          </button>
          <button type="button" className={s.control} onClick={finish}>
            <span className={s.disc} data-kind="done">
              <IconCheck size={28} stroke={3} aria-hidden="true" />
            </span>
            Done
          </button>
        </div>

        {open.length > 1 ? (
          <div className={s.switch}>
            <span className={s.switchLabel} id={switchId}>
              Focus on
            </span>
            <Select.Root
              items={open.map((task) => ({ label: task.title, value: task.id }))}
              value={target.id}
              disabled={timer.status !== "idle"}
              onValueChange={(value) => {
                if (typeof value === "string") {
                  setPickedId(value)
                  announce(`Selected ${open.find((task) => task.id === value)?.title ?? "task"}.`)
                }
              }}
            >
              <Select.Trigger className={ui.selectTrigger} aria-labelledby={switchId}>
                <Select.Value />
                <Select.Icon>
                  <IconSelector size={20} stroke={2.5} aria-hidden="true" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal container={container}>
                <Select.Positioner
                  sideOffset={8}
                  alignItemWithTrigger={false}
                  className={ui.selectPositioner}
                >
                  <Select.Popup className={ui.selectPopup}>
                    <Select.List>
                      {open.map((task) => (
                        <Select.Item key={task.id} value={task.id} className={ui.selectItem}>
                          <Select.ItemIndicator>
                            <IconCheck size={18} stroke={3} aria-hidden="true" />
                          </Select.ItemIndicator>
                          <Select.ItemText>{task.title}</Select.ItemText>
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
            <span className={s.switchNote} data-on={timer.status !== "idle" ? "" : undefined}>
              Stop the timer to switch tasks.
            </span>
          </div>
        ) : null}
      </section>

      <DayStrip tide={tide} task={target} />
    </div>
  )
}
