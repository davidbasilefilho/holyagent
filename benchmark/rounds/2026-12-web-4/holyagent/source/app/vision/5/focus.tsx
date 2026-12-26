"use client"

import { IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { useEffect, useRef, type CSSProperties } from "react"

import { useNow } from "../../tide/clock"
import type { Task } from "../../tide/data"
import { progress, spentMs, type Focus, type Tide } from "../../tide/store"
import { formatCountdown } from "../../tide/time"
import { TipButton } from "./tip-button"
import type { Actions } from "./today"
import { speakSpan } from "./words"

import s from "./daybook.module.css"

/** What is left of a focus session, or how far it ran over, as the margin writes it. */
function timeLeft(task: Task, focus: Focus, now: number) {
  const estimate = task.minutes * 60_000
  const spent = spentMs(task, focus, now)
  const over = spent > estimate
  const ms = over ? spent - estimate : estimate - spent
  return {
    over,
    // A no-break space keeps "left" with its figures, so a narrow head breaks after "paused,".
    written: over ? `${formatCountdown(ms)}\u00a0over` : `${formatCountdown(ms)}\u00a0left`,
    spoken: over
      ? `${speakSpan(ms)} over the estimate`
      : ms === 0
        ? "no time left"
        : `${speakSpan(Math.ceil(ms / 60_000) * 60_000)} left`,
    done: !over && ms === 0,
  }
}

/** The pause or resume button and the stop button of a running session. */
export function SessionButtons({
  focus,
  task,
  actions,
}: {
  readonly focus: Focus
  readonly task: Task
  readonly actions: Actions
}) {
  return (
    <>
      {focus.status === "running" ? (
        <TipButton label={`Pause focus on “${task.title}”`} tip="Pause" onClick={actions.pause}>
          <IconPlayerPause aria-hidden="true" stroke={1.5} />
        </TipButton>
      ) : (
        <TipButton label={`Resume focus on “${task.title}”`} tip="Resume" onClick={actions.resume}>
          <IconPlayerPlay aria-hidden="true" stroke={1.5} />
        </TipButton>
      )}
      <TipButton label={`Stop focus on “${task.title}”`} tip="Stop" onClick={actions.stop}>
        <IconPlayerStop aria-hidden="true" stroke={1.5} />
      </TipButton>
    </>
  )
}

/**
 * The running head's account of the focus session: the task, the time left in italics and the
 * controls, so the timer stays in view wherever the page is scrolled.
 */
export function FocusStatus({ tide, actions }: { readonly tide: Tide; readonly actions: Actions }) {
  const { focus, focusTask } = tide
  return (
    <div className={s.status}>
      {focus !== null && focusTask !== null ? (
        <RunningStatus focus={focus} task={focusTask} actions={actions} />
      ) : null}
    </div>
  )
}

function RunningStatus({
  focus,
  task,
  actions,
}: {
  readonly focus: Focus
  readonly task: Task
  readonly actions: Actions
}) {
  const now = useNow(1000)
  const left = now === null ? null : timeLeft(task, focus, now)
  const timeUp = left !== null && focus.status === "running" && (left.done || left.over)
  // Once per session: pausing and resuming an over-time task must not say it again. A session
  // ends by unmounting this component, or by another task taking over (a new id).
  const toldFor = useRef<string | null>(null)
  const { announce } = actions
  useEffect(() => {
    if (!timeUp || toldFor.current === task.id) return
    toldFor.current = task.id
    // A session that began with the estimate already used was told so when it started.
    if (task.focusedMs >= task.minutes * 60_000) return
    announce(`Time is up for “${task.title}”.`)
  }, [timeUp, task.id, task.title, task.focusedMs, task.minutes, announce])

  return (
    <>
      <p className={s.statusText}>
        <span className={s.statusTask}>{task.title}</span>
        <span className={s.statusTime} aria-hidden="true">
          {left === null
            ? ""
            : focus.status === "paused"
              ? `paused, ${left.written}`
              : left.written}
        </span>
        <span className={s.visuallyHidden}>
          {left === null ? "" : focus.status === "paused" ? `Paused, ${left.spoken}` : left.spoken}
        </span>
      </p>
      <SessionButtons focus={focus} task={task} actions={actions} />
    </>
  )
}

/** The margin note of the task in focus: the time left, ticking in italics. */
export function MarginTime({ task, focus }: { readonly task: Task; readonly focus: Focus }) {
  const now = useNow(1000)
  if (now === null) return null
  const left = timeLeft(task, focus, now)
  return (
    <span className={s.marginTime}>
      <span aria-hidden="true">
        {focus.status === "paused" ? `paused, ${left.written}` : left.written}
      </span>
      <span className={s.visuallyHidden}>
        {focus.status === "paused" ? `Focus paused, ${left.spoken}` : `In focus, ${left.spoken}`}
      </span>
    </span>
  )
}

/**
 * The task's words with their two pen marks: the underline that grows with the running or paused
 * session, from the first word to the last, and the single stroke that strikes a finished task
 * through.
 */
export function Ink({ task, focus }: { readonly task: Task; readonly focus: Focus | null }) {
  if (focus !== null && focus.taskId === task.id) return <LiveInk task={task} focus={focus} />
  // The pen draws only under the line being timed; earlier focus shows as a margin note instead.
  return <InkMarks task={task} share={0} active={false} />
}

function LiveInk({ task, focus }: { readonly task: Task; readonly focus: Focus }) {
  const now = useNow(1000)
  const share = now === null ? progress(task, null, null) : progress(task, focus, now)
  return <InkMarks task={task} share={share} active />
}

function InkMarks({
  task,
  share,
  active,
}: {
  readonly task: Task
  readonly share: number
  readonly active: boolean
}) {
  return (
    <span
      className={s.ink}
      data-active={active ? "" : undefined}
      style={{ "--share": share } as CSSProperties}
    >
      <span className={s.strike} data-done={task.done ? "" : undefined}>
        {task.title}
      </span>
    </span>
  )
}
