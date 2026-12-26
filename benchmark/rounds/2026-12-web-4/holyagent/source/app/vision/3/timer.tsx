"use client"

import { IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconX } from "@tabler/icons-react"

import type { Task } from "../../tide/data"
import { type Focus, remainingMs } from "../../tide/store"
import { formatClock, formatCountdown, formatDuration, speakDuration } from "../../tide/time"
import { formatEnd, formatRange } from "./format"
import { IconButton, TaskMenu } from "./task-menu"
import type { DialActions, Preview } from "./types"

import styles from "./dial.module.css"

export type CenterRole = "focus" | "paused" | "selected" | "next" | "empty"

const ROLE_LABEL: Record<CenterRole, string> = {
  focus: "in focus",
  paused: "paused",
  selected: "selected",
  next: "next",
  empty: "nothing next",
}

const ICON = { size: 20, stroke: 1.5 } as const

interface TimerControlsProps {
  readonly task: Task
  readonly focus: Focus | null
  readonly actions: DialActions
}

/** Start, or pause and resume, and stop: the timer's own buttons for one task. */
function TimerControls({ task, focus, actions }: TimerControlsProps) {
  const focused = focus?.taskId === task.id
  if (!focused) {
    return (
      <IconButton
        variant="primary"
        label={`start focus on ${task.title}`}
        onClick={() => actions.startFocus(task.id)}
      >
        <IconPlayerPlay aria-hidden="true" {...ICON} />
      </IconButton>
    )
  }
  return (
    <>
      {focus?.status === "running" ? (
        <IconButton variant="primary" label="pause focus" onClick={actions.pauseFocus}>
          <IconPlayerPause aria-hidden="true" {...ICON} />
        </IconButton>
      ) : (
        <IconButton variant="primary" label="resume focus" onClick={actions.resumeFocus}>
          <IconPlayerPlay aria-hidden="true" {...ICON} />
        </IconButton>
      )}
      <IconButton label="stop focus" onClick={actions.stopFocus}>
        <IconPlayerStop aria-hidden="true" {...ICON} />
      </IconButton>
    </>
  )
}

interface FaceCenterProps {
  readonly task: Task | null
  readonly role: CenterRole
  readonly focus: Focus | null
  readonly now: number | null
  readonly preview: Preview | null
  readonly previewTask: Task | null
  readonly previewClash: readonly Task[]
  readonly actions: DialActions
}

/** The open centre of the face: the task in focus and its remaining time, or where a move lands. */
export function FaceCenter({
  task,
  role,
  focus,
  now,
  preview,
  previewTask,
  previewClash,
  actions,
}: FaceCenterProps) {
  if (preview !== null && previewTask !== null) {
    const end = preview.start === null ? null : preview.start + previewTask.minutes
    return (
      <div className={styles.centerInner} data-mode="preview">
        <p className={styles.centerLabel}>
          {preview.start === null ? "bring it to the rim" : "place at"}
        </p>
        <p className={styles.centerTime} aria-hidden="true">
          {preview.start === null ? "–" : formatClock(preview.start)}
        </p>
        <p className={styles.centerSub}>
          {end === null ? previewTask.title.toLowerCase() : `until ${formatEnd(end)}`}
        </p>
        <p className={styles.centerWarn} data-empty={previewClash.length === 0 ? "" : undefined}>
          {previewClash.length === 0
            ? preview.mode === "keys"
              ? "enter to place, escape to cancel"
              : "\u00a0"
            : `overlaps ${previewClash.map((item) => item.title.toLowerCase()).join(" and ")}`}
        </p>
      </div>
    )
  }

  if (task === null) {
    return (
      <div className={styles.centerInner}>
        <p className={styles.centerLabel}>{ROLE_LABEL.empty}</p>
        <p className={styles.centerTitle}>the dial is clear</p>
        <p className={styles.centerSub}>add a task, or bring one in from waiting</p>
      </div>
    )
  }

  const focused = focus?.taskId === task.id
  const left = remainingMs(task, focus, now)
  const sub = focused
    ? `left of ${formatDuration(task.minutes)}`
    : task.done
      ? "done"
      : task.start === null
        ? `${formatDuration(task.minutes)}, waiting`
        : formatRange(task.start, task.minutes)

  return (
    <div className={styles.centerInner} data-role={role}>
      <div className={styles.centerTop}>
        <p className={styles.centerLabel}>{ROLE_LABEL[role]}</p>
        {role === "selected" ? (
          <button
            type="button"
            className={styles.centerClear}
            aria-label="clear selection"
            onClick={() => actions.select(null)}
          >
            <IconX aria-hidden="true" size={14} stroke={1.5} />
          </button>
        ) : null}
      </div>
      <p className={styles.centerTitle}>{task.title}</p>
      <p className={styles.centerTime} aria-hidden="true">
        {formatCountdown(left)}
      </p>
      <p className={styles.srOnly}>{`${speakDuration(Math.ceil(left / 60_000))} left`}</p>
      <p className={styles.centerSub}>{sub}</p>
      <div className={styles.centerControls}>
        <TimerControls task={task} focus={focus} actions={actions} />
        <TaskMenu task={task} focus={focus} actions={actions} size="round" />
      </div>
    </div>
  )
}

interface FocusBarProps {
  readonly task: Task
  readonly focus: Focus
  readonly now: number | null
  readonly actions: DialActions
}

/** The running timer, kept in view at the foot of the page while the dial is scrolled away. */
export function FocusBar({ task, focus, now, actions }: FocusBarProps) {
  const left = remainingMs(task, focus, now)
  return (
    <aside className={`${styles.bar} ${styles.tokens}`} aria-label="focus timer">
      <div className={styles.barText}>
        <p className={styles.barLabel}>{focus.status === "running" ? "in focus" : "paused"}</p>
        <p className={styles.barTitle}>{task.title}</p>
      </div>
      <p className={styles.barTime} aria-hidden="true">
        {formatCountdown(left)}
      </p>
      <TimerControls task={task} focus={focus} actions={actions} />
    </aside>
  )
}
