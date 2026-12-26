"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconSwitchHorizontal,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import {
  DAY_END,
  DAY_START,
  TAG_LABEL,
  type Task,
  clamp,
  formatClock,
  formatDuration,
  formatHour,
  formatTimer,
  minuteOfDay,
  speakTimer,
  taskFocusedMs,
  taskProgress,
  taskRemainingMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import { useShore } from "./actions"
import { useFocusActions } from "./use-focus"

import s from "./shoreline.module.css"

/** The Focus tab: the water rises as the planned time is used up. */
export function FocusView() {
  const tide = useTide()
  const shore = useShore()
  const actions = useFocusActions()
  const now = useNow(1000)
  const focus = tide.focus
  const task = focus ? tide.getTask(focus.taskId) : undefined
  const candidates = tide.tasks
    .filter((t) => !t.done && t.id !== task?.id)
    .toSorted((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999))

  const progress = task ? taskProgress(task, focus, now) : 0
  const remaining = task ? taskRemainingMs(task, focus, now) : 0
  const running = focus?.status === "running"
  const level = task ? 0.1 + progress * 0.78 : 0.14

  return (
    <div className={s.scroller}>
      <section
        className={s.focusStage}
        aria-labelledby="shore-focus-title"
        data-running={running ? "" : undefined}
        style={{ "--level": level } as CSSProperties}
      >
        <div className={s.sea} aria-hidden="true">
          <svg className={s.waveBack} viewBox="0 0 1200 40" preserveAspectRatio="none">
            <path d="M0 20 Q 150 0 300 20 T 600 20 T 900 20 T 1200 20 V40 H0 Z" />
          </svg>
          <svg className={s.waveFront} viewBox="0 0 1200 40" preserveAspectRatio="none">
            <path d="M0 22 Q 150 6 300 22 T 600 22 T 900 22 T 1200 22 V40 H0 Z" />
          </svg>
          <div className={s.seaBody} />
        </div>

        <div className={s.focusContent}>
          {task && focus ? (
            <>
              <p className={s.eyebrow}>{running ? "Riding the wave" : "Paused · the tide waits"}</p>
              <h1 className={s.focusTitle} id="shore-focus-title">
                {task.title}
              </h1>
              <p className={s.focusTag}>
                <span className={s.tagChip} data-tag={task.tag}>
                  {TAG_LABEL[task.tag]}
                </span>
              </p>
              <p
                className={s.bigTimer}
                role="timer"
                aria-label={
                  now === null
                    ? "Time left"
                    : remaining >= 0
                      ? `${speakTimer(remaining)} left`
                      : `${speakTimer(-remaining)} over`
                }
              >
                {now === null ? "--:--" : formatTimer(Math.abs(remaining))}
              </p>
              <p className={s.focusSub}>
                {remaining >= 0 ? "left of " : "over the "}
                {formatDuration(task.durationMin)} planned ·{" "}
                {formatDuration(Math.round(taskFocusedMs(task, focus, now) / 60_000))} focused
              </p>
              <div className={s.focusControls}>
                <button
                  type="button"
                  className={s.roundPrimary}
                  onClick={running ? actions.pause : actions.resume}
                  aria-label={running ? "Pause focus" : "Resume focus"}
                >
                  {running ? (
                    <IconPlayerPauseFilled size={34} aria-hidden="true" />
                  ) : (
                    <IconPlayerPlayFilled size={34} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className={s.roundSecondary}
                  onClick={actions.stop}
                  aria-label="Stop focus and save the time"
                >
                  <IconPlayerStopFilled size={26} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={s.roundSecondary}
                  onClick={() => {
                    tide.toggleDone(task.id)
                    tide.announce(`${task.title} done. Focus time saved.`)
                  }}
                  aria-label={`Mark ${task.title} done`}
                >
                  <IconCheck size={28} stroke={2.6} aria-hidden="true" />
                </button>
                {candidates.length > 0 && (
                  <Menu.Root>
                    <Menu.Trigger className={s.roundSecondary} aria-label="Switch to another task">
                      <IconSwitchHorizontal size={26} aria-hidden="true" />
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Positioner className={s.menuPositioner} sideOffset={8}>
                        <Menu.Popup className={s.menuPopup}>
                          {candidates.slice(0, 8).map((t) => (
                            <Menu.Item
                              key={t.id}
                              className={s.menuItem}
                              onClick={() => actions.start(t)}
                            >
                              <span
                                className={s.chipDotInline}
                                data-tag={t.tag}
                                aria-hidden="true"
                              />
                              {t.title}
                            </Menu.Item>
                          ))}
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.Root>
                )}
              </div>
            </>
          ) : (
            <>
              <p className={s.eyebrow}>Focus</p>
              <h1 className={s.focusTitle} id="shore-focus-title">
                The water is calm
              </h1>
              <p className={s.focusSub}>Choose a task and the tide will rise with your time.</p>
              <ul className={s.chooser}>
                {candidates.slice(0, 6).map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className={s.chooserItem}
                      onClick={() => actions.start(t)}
                    >
                      <span className={s.chipDotInline} data-tag={t.tag} aria-hidden="true" />
                      <span className={s.chooserTitle}>{t.title}</span>
                      <span className={s.chooserMeta}>
                        {t.startMin === null ? "Tide pool" : formatClock(t.startMin)} ·{" "}
                        {formatDuration(t.durationMin)}
                      </span>
                      <IconChevronRight size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              {candidates.length === 0 && (
                <button
                  type="button"
                  className={s.secondaryButton}
                  onClick={() => shore.goTo("today")}
                >
                  <IconArrowLeft size={18} aria-hidden="true" /> Back to today
                </button>
              )}
            </>
          )}
        </div>

        <ShoreStrip now={now} task={task} />
      </section>
    </div>
  )
}

/** A few hours of today around now, with the waterline, so focus runs against the timeline. */
function ShoreStrip({
  now,
  task,
}: {
  readonly now: number | null
  readonly task: Task | undefined
}) {
  const tide = useTide()
  const nowMin = now === null ? null : minuteOfDay(now)
  const center = nowMin ?? task?.startMin ?? 9 * 60
  const span = 300
  const from = clamp(Math.floor((center - 90) / 60) * 60, DAY_START, DAY_END - span)
  const to = from + span
  const pos = (minute: number) => `${((clamp(minute, from, to) - from) / span) * 100}%`
  const width = (a: number, b: number) =>
    `${((clamp(b, from, to) - clamp(a, from, to)) / span) * 100}%`
  const focus = tide.focus
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => from / 60 + i)
  const visible = tide.scheduled.filter(
    (t) => (t.startMin ?? 0) < to && (t.startMin ?? 0) + t.durationMin > from,
  )

  return (
    <figure className={s.strip}>
      <figcaption className={s.stripCaption}>
        On the shore, {formatHour(from / 60)} to {formatHour(to / 60)}
      </figcaption>
      <div className={s.stripTrack}>
        {hours.map((h) => (
          <span key={h} className={s.stripHour} style={{ left: pos(h * 60) }} aria-hidden="true">
            {formatHour(h)}
          </span>
        ))}
        <ul className={s.stripBlocks} aria-label="Tasks in these hours">
          {visible.map((t) => (
            <li
              key={t.id}
              className={s.stripBlock}
              data-tag={t.tag}
              data-current={t.id === task?.id ? "" : undefined}
              data-done={t.done ? "" : undefined}
              style={{
                left: pos(t.startMin ?? 0),
                width: width(t.startMin ?? 0, (t.startMin ?? 0) + t.durationMin),
              }}
            >
              <span className={s.stripBlockLabel}>{t.title}</span>
            </li>
          ))}
        </ul>
        <div className={s.stripSegments} aria-hidden="true">
          {tide.segments
            .filter((seg) => seg.endMin > from && seg.startMin < to)
            .map((seg) => (
              <span
                key={`${seg.taskId}-${seg.startMin}`}
                className={s.stripSegment}
                style={{ left: pos(seg.startMin), width: width(seg.startMin, seg.endMin) }}
              />
            ))}
          {focus?.status === "running" && focus.segmentStartMin !== null && nowMin !== null && (
            <span
              className={s.stripSegment}
              data-live=""
              style={{
                left: pos(focus.segmentStartMin),
                width: width(focus.segmentStartMin, nowMin),
              }}
            />
          )}
        </div>
        {nowMin !== null && nowMin >= from && nowMin <= to && (
          <span className={s.stripNow} style={{ left: pos(nowMin) }}>
            <span className={s.stripNowLabel}>{formatClock(nowMin)}</span>
          </span>
        )}
      </div>
    </figure>
  )
}
