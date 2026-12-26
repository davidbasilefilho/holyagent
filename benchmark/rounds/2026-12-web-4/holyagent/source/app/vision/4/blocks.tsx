"use client"

import type { KeyboardEvent, PointerEvent } from "react"

import type { Task } from "../../tide/data"
import type { Focus } from "../../tide/store"
import { formatDuration } from "../../tide/time"
import { TaskTiles, vars } from "./Block"
import { KIND_LABEL, rangeText, segments, tileAt, tileCount, tilesText } from "./tiles"
import type { Move } from "./useMover"

import styles from "./mosaic.module.css"

/** What every block needs from the root: selection, the move in progress and its handlers. */
export interface BlockControls {
  readonly selectedId: string | null
  readonly move: Move | null
  readonly focus: Focus | null
  readonly hintId: string
  readonly onPointerDown: (event: PointerEvent<HTMLElement>, task: Task) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>, task: Task) => void
  readonly onClick: (task: Task) => void
  readonly onFocus: (task: Task) => void
  readonly onBlur: (task: Task) => void
}

/** The spoken name of a block: what it is, when, and how far its focus has come. */
export function blockName(task: Task, focus: Focus | null): string {
  const when = task.start === null ? "in the tray" : rangeText(task.start, task.minutes)
  const parts = [
    task.title,
    KIND_LABEL[task.kind],
    when,
    `${formatDuration(task.minutes)}, ${tilesText(tileCount(task.minutes))}`,
  ]
  if (focus?.taskId === task.id)
    parts.push(focus.status === "running" ? "focus running" : "focus paused")
  if (task.done) parts.push("done")
  return parts.join(", ")
}

interface BlockProps {
  readonly task: Task
  readonly controls: BlockControls
  readonly placement: "grid" | "tray"
}

/** One task as a block of tiles: a drag handle, a pick-up key target and a selectable button. */
export function TaskBlock({ task, controls, placement }: BlockProps) {
  const count = tileCount(task.minutes)
  const first = placement === "grid" && task.start !== null ? tileAt(task.start) : 0
  const runs = segments(first, count, placement === "grid" ? undefined : Number.POSITIVE_INFINITY)
  const topRow = runs[0]?.row ?? 0
  const rows = (runs.at(-1)?.row ?? topRow) - topRow + 1
  const segs = runs.map((seg) => ({ ...seg, row: seg.row - topRow }))
  const moving = controls.move?.id === task.id ? controls.move.mode : null
  return (
    <button
      type="button"
      className={`${styles.block} ${styles[task.kind]}`}
      data-placement={placement}
      data-block-id={task.id}
      data-selected={controls.selectedId === task.id ? "" : undefined}
      data-lifted={moving === "pointer" ? "" : undefined}
      data-picked={moving === "keyboard" ? "" : undefined}
      data-done={task.done ? "" : undefined}
      aria-label={blockName(task, controls.focus)}
      aria-describedby={controls.hintId}
      style={vars({
        "--top": topRow,
        "--rows": rows,
        "--wide": Math.min(count, 4),
      })}
      onPointerDown={(event) => controls.onPointerDown(event, task)}
      onKeyDown={(event) => controls.onKeyDown(event, task)}
      onClick={() => controls.onClick(task)}
      onFocus={() => controls.onFocus(task)}
      onBlur={() => controls.onBlur(task)}
    >
      <TaskTiles task={task} segs={segs} focus={controls.focus} />
    </button>
  )
}
