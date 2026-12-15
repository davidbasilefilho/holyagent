"use client"

import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconTrash,
  IconX,
} from "@tabler/icons-react"

import { TAG_LABELS, type Task } from "../../_tide/data"
import { formatClock, formatDuration } from "../../_tide/time"
import type { FocusAction } from "./chrome"
import { TagSwatch } from "./ui"

import styles from "./ticker.module.css"
import ui from "./ui.module.css"

interface ActionsProps {
  readonly task: Task | null
  /** What focusing the selected task does: start it, or pause or resume its run. */
  readonly focusAction: FocusAction
  /** The start the task would get if placed now while it is being moved, otherwise null. */
  readonly movingTo: number | null
  /** Sends a key to the move in progress: the buttons stand in for the keyboard. */
  readonly onMoveKey: (key: string) => void
  /** The latest message, also spoken by the live region. */
  readonly message: string
  /** The title of the task the last removal can bring back, or null. */
  readonly undoTitle: string | null
  readonly onFocusTask: () => void
  readonly onToggleDone: () => void
  readonly onEdit: () => void
  readonly onMove: () => void
  readonly onUnschedule: () => void
  readonly onRemove: () => void
  readonly onUndo: () => void
}

const READY = "Ready. Press ? for the shortcuts."

/**
 * The log line is short on purpose, so the page below does not move. A move starts with a long
 * instruction that screen readers should hear in full: the visible line keeps its first sentence.
 */
function visibleMessage(message: string): string {
  if (message === "") return READY
  if (message.startsWith("Moving ")) {
    const end = message.indexOf(". ")
    if (end > 0) return `${message.slice(0, end + 1)} Arrows move it, Enter places it, Esc cancels.`
  }
  return message
}

function KeyHint({ children }: { readonly children: string }) {
  return (
    <span className={ui.key} aria-hidden="true">
      [{children}]
    </span>
  )
}

/** The strip under the timeline: what is selected, what the keys do to it, and the log line. */
export function Actions({
  task,
  focusAction,
  movingTo,
  onMoveKey,
  message,
  undoTitle,
  onFocusTask,
  onToggleDone,
  onEdit,
  onMove,
  onUnschedule,
  onRemove,
  onUndo,
}: ActionsProps) {
  const scheduled = task !== null && task.start !== null
  const focusLabel =
    focusAction === "start" ? "Focus" : focusAction === "pause" ? "Pause" : "Resume"
  return (
    <section className={styles.actions} aria-label="Selected task">
      <div className={styles.selected}>
        <div className={styles.selectedHead}>
          <span className={styles.selectedLabel} aria-hidden="true">
            SELECTED
          </span>
          <p className={styles.selectedTitle}>{task === null ? "Nothing selected" : task.title}</p>
        </div>
        {task === null ? (
          <p className={styles.selectedMeta}>
            <span>Click a block or a queue row, or Tab to one, then use the keys.</span>
          </p>
        ) : (
          <>
            <p className={styles.selectedMeta}>
              <span>
                {movingTo !== null
                  ? `Moving to ${formatClock(movingTo)}-${formatClock(movingTo + task.durationMin)}`
                  : task.start === null
                    ? "No time yet"
                    : `${formatClock(task.start)}-${formatClock(task.start + task.durationMin)}`}
              </span>
              <span>{formatDuration(task.durationMin)}</span>
              <span>
                <TagSwatch tag={task.tag} />
                {TAG_LABELS[task.tag]}
              </span>
              {task.done ? <span>Done</span> : null}
            </p>
            {task.notes === "" ? null : <p className={styles.selectedNotes}>{task.notes}</p>}
          </>
        )}
      </div>

      {movingTo !== null ? (
        <Toolbar.Root className={styles.toolbar} aria-label="Move the selected task">
          <Toolbar.Button
            className={ui.btn}
            aria-label="One hour earlier"
            onClick={() => onMoveKey("PageUp")}
          >
            <IconChevronsLeft size={16} aria-hidden="true" />
            1h
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            aria-label="15 minutes earlier"
            onClick={() => onMoveKey("ArrowLeft")}
          >
            <IconChevronLeft size={16} aria-hidden="true" />
            15m
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            aria-label="15 minutes later"
            onClick={() => onMoveKey("ArrowRight")}
          >
            15m
            <IconChevronRight size={16} aria-hidden="true" />
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            aria-label="One hour later"
            onClick={() => onMoveKey("PageDown")}
          >
            1h
            <IconChevronsRight size={16} aria-hidden="true" />
          </Toolbar.Button>
          <Toolbar.Button className={ui.btn} data-primary="" onClick={() => onMoveKey("Enter")}>
            <IconCheck size={16} aria-hidden="true" />
            Place
            <KeyHint>Enter</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button className={ui.btn} onClick={() => onMoveKey("Escape")}>
            <IconX size={16} aria-hidden="true" />
            Cancel
            <KeyHint>Esc</KeyHint>
          </Toolbar.Button>
        </Toolbar.Root>
      ) : (
        <Toolbar.Root className={styles.toolbar} aria-label="Actions for the selected task">
          <Toolbar.Button
            className={ui.btn}
            data-primary=""
            disabled={task === null}
            aria-keyshortcuts="F"
            onClick={onFocusTask}
          >
            {focusAction === "pause" ? (
              <IconPlayerPauseFilled size={16} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={16} aria-hidden="true" />
            )}
            {focusLabel}
            <KeyHint>F</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            disabled={task === null}
            aria-keyshortcuts="D"
            onClick={onToggleDone}
          >
            <IconCheck size={16} aria-hidden="true" />
            {task?.done ? "Reopen" : "Done"}
            <KeyHint>D</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            disabled={task === null}
            aria-keyshortcuts="E"
            onClick={onEdit}
          >
            <IconPencil size={16} aria-hidden="true" />
            Edit
            <KeyHint>E</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            disabled={task === null}
            aria-keyshortcuts="M"
            onClick={onMove}
          >
            <IconArrowsHorizontal size={16} aria-hidden="true" />
            {scheduled ? "Move" : "Place"}
            <KeyHint>M</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            disabled={!scheduled}
            aria-keyshortcuts="U"
            onClick={onUnschedule}
          >
            <IconX size={16} aria-hidden="true" />
            Unschedule
            <KeyHint>U</KeyHint>
          </Toolbar.Button>
          <Toolbar.Button
            className={ui.btn}
            disabled={task === null}
            aria-keyshortcuts="Delete"
            onClick={onRemove}
          >
            <IconTrash size={16} aria-hidden="true" />
            Remove
            <KeyHint>Del</KeyHint>
          </Toolbar.Button>
        </Toolbar.Root>
      )}

      <div className={styles.log}>
        <span className={styles.prompt} aria-hidden="true">
          &gt;
        </span>
        <span className={styles.logText}>
          <output className={ui.srOnly}>{message === "" ? READY : message}</output>
          <span aria-hidden="true">{visibleMessage(message)}</span>
        </span>
        {undoTitle === null ? null : (
          <button
            type="button"
            className={`${ui.btn} ${styles.undo}`}
            aria-keyshortcuts="Z"
            aria-label={`Undo remove of ${undoTitle}`}
            onClick={onUndo}
          >
            <IconArrowBackUp size={14} aria-hidden="true" />
            Undo remove
            <KeyHint>Z</KeyHint>
          </button>
        )}
      </div>
    </section>
  )
}
