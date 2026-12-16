"use client"

import { IconCheck } from "@tabler/icons-react"
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from "react"

import { categoryLabel, formatClock, formatDuration, formatTimer, type Task } from "../../tide/data"
import { useFocusProgress, type TimerState } from "../../tide/use-tide"
import { CategoryIcon } from "./category-icon"
import { COMPACT_PX, NARROW_PX, PPM, formatRange, xOf } from "./geometry"
import { TideFill } from "./tide-fill"
import type { Origin } from "./use-placement"

import styles from "./block.module.css"

interface BlockProps {
  readonly task: Task
  /** Where the block starts, in minutes after midnight. */
  readonly start: number
  readonly timer: TimerState
  readonly selected: boolean
  /** The block is being carried, so its place shows as a hole. */
  readonly lifted: boolean
  /** The block was just placed and glides in. */
  readonly arrived: boolean
  readonly hintId: string
  readonly onSelect: (id: string) => void
  readonly onPointerDown: (
    event: ReactPointerEvent<HTMLElement>,
    id: string,
    origin: Origin,
  ) => void
  readonly onPickUp: (id: string, origin: Origin) => void
}

/** A task on the band: its width is its length, and the tide inside it is the focus so far. */
export function Block({
  task,
  start,
  timer,
  selected,
  lifted,
  arrived,
  hintId,
  onSelect,
  onPointerDown,
  onPickUp,
}: BlockProps) {
  const progress = useFocusProgress(task, timer)
  const width = task.minutes * PPM
  const compact = width < COMPACT_PX
  const active = timer.taskId === task.id && timer.status !== "idle"
  const running = active && timer.status === "running"
  const planned = task.minutes * 60_000
  const fraction = planned === 0 ? 0 : progress.focusedMs / planned
  const over = progress.overMs > 0
  const range = formatRange(start, start + task.minutes)
  const focusedMinutes = Math.floor(progress.focusedMs / 60_000)

  const name = [
    task.title,
    range,
    categoryLabel(task.category),
    task.done ? "done" : null,
    active ? `focus timer ${timer.status}` : null,
    focusedMinutes > 0 ? `${focusedMinutes} of ${task.minutes} minutes focused` : null,
  ]
    .filter(Boolean)
    .join(", ")

  // Enter picks the block up on press; Space on release, because a button clicks on release and
  // the focus moves to the placement controls in between.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Enter" || event.key === " ") event.preventDefault()
    if (event.key === "Enter" && !event.repeat) onPickUp(task.id, "band")
  }

  function onKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === " ") {
      event.preventDefault()
      onPickUp(task.id, "band")
    }
  }

  return (
    <div
      className={styles.slot}
      data-arrived={arrived || undefined}
      style={{ translate: `${xOf(start)}px 0`, width }}
    >
      <button
        type="button"
        className={styles.block}
        data-category={task.category}
        data-selected={selected || undefined}
        data-lifted={lifted || undefined}
        data-done={task.done || undefined}
        data-compact={compact || undefined}
        data-narrow={width < NARROW_PX || undefined}
        data-task-id={task.id}
        aria-label={name}
        aria-describedby={hintId}
        onClick={() => onSelect(task.id)}
        onFocus={() => onSelect(task.id)}
        onPointerDown={(event) => onPointerDown(event, task.id, "band")}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        <TideFill fraction={fraction} lapping={running} />
        <span className={styles.content}>
          {compact ? (
            <>
              {task.done ? (
                <span className={styles.check}>
                  <IconCheck size={14} stroke={3} aria-hidden="true" />
                </span>
              ) : null}
              <span className={styles.title}>{task.title}</span>
            </>
          ) : (
            <>
              <span className={styles.top}>
                <span className={styles.time}>{formatClock(start)}</span>
                {task.done ? (
                  <span className={styles.check}>
                    <IconCheck size={14} stroke={3} aria-hidden="true" />
                  </span>
                ) : null}
              </span>
              <span className={styles.title}>{task.title}</span>
              <span className={styles.bottom}>
                <CategoryIcon category={task.category} size={16} />
                {over ? (
                  <span className={styles.over}>+{formatTimer(progress.overMs)}</span>
                ) : width >= 110 ? (
                  <span>{formatDuration(task.minutes)}</span>
                ) : null}
              </span>
            </>
          )}
        </span>
      </button>
    </div>
  )
}
