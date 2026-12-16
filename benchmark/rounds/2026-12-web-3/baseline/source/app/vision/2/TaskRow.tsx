"use client"

import type { CSSProperties } from "react"

import { Menu } from "@base-ui/react/menu"
import {
  IconCheck,
  IconDots,
  IconGripVertical,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconCircleMinus,
  IconTrash,
} from "@tabler/icons-react"

import {
  type PlacementApi,
  TAG_LABEL,
  type Task,
  type TimerState,
  focusedMs,
  formatClock,
  formatDuration,
  formatTimer,
  remainingMs,
} from "../../../lib/tide"
import { TAG_COLOR, TAG_WORD } from "./kinds"
import styles from "./vision.module.css"

export const rowId = (taskId: string) => `v2-row-${taskId}`

export interface RowActions {
  readonly toggleDone: (task: Task) => void
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly edit: (task: Task) => void
  readonly unschedule: (task: Task) => void
  readonly remove: (task: Task) => void
  readonly select: (taskId: string) => void
}

interface TaskRowProps {
  readonly task: Task
  readonly timer: TimerState
  readonly now: number | null
  readonly selected: boolean
  readonly placing: boolean
  readonly handleProps: ReturnType<PlacementApi["handleProps"]>
  readonly instructionsId: string
  readonly actions: RowActions
}

/** The accessible name of a task on the dial, as a sentence. */
export function blockLabel(task: Task, timer: TimerState, now: number | null): string {
  const focused = Math.floor(focusedMs(task, timer, now) / 60_000)
  const kind = TAG_WORD[task.tag]
  const done = task.done ? ", done" : ""
  if (task.start === null) {
    return `${task.title}, ${kind}, ${formatDuration(task.duration)}${done}`
  }
  return `${formatClock(task.start)} to ${formatClock(task.start + task.duration)}, ${task.title}, ${kind}, ${focused} of ${task.duration} minutes focused${done}`
}

export function TaskRow({ task, timer, now, selected, placing, handleProps, instructionsId, actions }: TaskRowProps) {
  const timed = timer.taskId === task.id
  const focusedMin = Math.floor(focusedMs(task, timer, now) / 60_000)
  const remaining = remainingMs(task, timer, now)
  const scheduled = task.start !== null
  const focusClass = `${styles.iconButton} ${styles.rowFocus}`

  const status = timed
    ? `${formatTimer(remaining)} ${remaining < 0 ? "over" : "left"}${timer.status === "paused" ? ", paused" : ""}`
    : scheduled && focusedMin > 0
      ? `${focusedMin} of ${task.duration} min focused`
      : formatDuration(task.duration)

  return (
    <li
      id={rowId(task.id)}
      className={styles.row}
      data-selected={selected ? "" : undefined}
      data-timed={timed ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-placing={placing ? "" : undefined}
      style={{ "--kind": TAG_COLOR[task.tag] } as CSSProperties}
    >
      <button
        type="button"
        className={styles.check}
        aria-pressed={task.done}
        aria-label={`Done: ${task.title}`}
        onClick={() => actions.toggleDone(task)}
      >
        <IconCheck size={16} stroke={2.4} aria-hidden />
      </button>

      {scheduled && task.start !== null ? (
        <span className={styles.rowTime}>
          <time dateTime={formatClock(task.start)}>{formatClock(task.start)}</time>
          <time dateTime={formatClock(task.start + task.duration)} className={styles.rowTimeEnd}>
            {formatClock(task.start + task.duration)}
          </time>
        </span>
      ) : null}

      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>{task.title}</span>
        <span className={styles.rowMeta}>
          <span className={styles.kindTag}>
            <span className={styles.kindDot} style={{ background: TAG_COLOR[task.tag] }} aria-hidden />
            {TAG_LABEL[task.tag]}
          </span>
          <span className={timed ? styles.rowStatusLive : styles.rowStatus}>
            <span className={styles.srOnly}>, </span>
            {status}
          </span>
        </span>
      </span>

      <span className={styles.rowActions}>
        {timed ? (
          <>
            {timer.status === "running" ? (
              <button type="button" className={focusClass} aria-label={`Pause focus on ${task.title}`} onClick={actions.pause}>
                <IconPlayerPause size={18} aria-hidden />
              </button>
            ) : (
              <button type="button" className={focusClass} aria-label={`Resume focus on ${task.title}`} onClick={actions.resume}>
                <IconPlayerPlay size={18} aria-hidden />
              </button>
            )}
            <button type="button" className={focusClass} aria-label={`Stop focus on ${task.title}`} onClick={actions.stop}>
              <IconPlayerStop size={18} aria-hidden />
            </button>
          </>
        ) : task.done ? null : (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Start focus on ${task.title}`}
            onClick={() => actions.start(task)}
          >
            <IconPlayerPlay size={18} aria-hidden />
          </button>
        )}

        <button
          type="button"
          className={styles.handle}
          aria-label={scheduled ? `Move ${blockLabel(task, timer, now)}` : `Place on the dial: ${blockLabel(task, timer, now)}`}
          aria-describedby={instructionsId}
          onFocus={() => actions.select(task.id)}
          {...handleProps}
        >
          <IconGripVertical size={18} aria-hidden />
        </button>

        <Menu.Root>
          <Menu.Trigger className={styles.iconButton} aria-label={`More for ${task.title}`}>
            <IconDots size={18} aria-hidden />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className={styles.menuPositioner} side="bottom" align="end" sideOffset={6}>
              <Menu.Popup className={styles.menuPopup}>
                <Menu.Item className={styles.menuItem} onClick={() => actions.edit(task)}>
                  <IconPencil size={16} aria-hidden /> Edit
                </Menu.Item>
                {timed ? (
                  timer.status === "running" ? (
                    <Menu.Item className={styles.menuItem} onClick={actions.pause}>
                      <IconPlayerPause size={16} aria-hidden /> Pause focus
                    </Menu.Item>
                  ) : (
                    <Menu.Item className={styles.menuItem} onClick={actions.resume}>
                      <IconPlayerPlay size={16} aria-hidden /> Resume focus
                    </Menu.Item>
                  )
                ) : (
                  <Menu.Item className={styles.menuItem} onClick={() => actions.start(task)}>
                    <IconPlayerPlay size={16} aria-hidden /> Start focus
                  </Menu.Item>
                )}
                {scheduled ? (
                  <Menu.Item className={styles.menuItem} onClick={() => actions.unschedule(task)}>
                    <IconCircleMinus size={16} aria-hidden /> Remove from dial
                  </Menu.Item>
                ) : null}
                <Menu.Separator className={styles.menuSeparator} />
                <Menu.Item className={`${styles.menuItem} ${styles.menuDanger}`} onClick={() => actions.remove(task)}>
                  <IconTrash size={16} aria-hidden /> Remove
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </span>
    </li>
  )
}
