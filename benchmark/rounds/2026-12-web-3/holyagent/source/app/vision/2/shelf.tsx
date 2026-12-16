"use client"

import { IconCheck, IconPlus } from "@tabler/icons-react"
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from "react"

import { categoryLabel, formatDuration, type Task } from "../../tide/data"
import { CategoryIcon } from "./category-icon"
import type { Origin, Session } from "./use-placement"

import controls from "./controls.module.css"
import styles from "./shelf.module.css"

interface ShelfProps {
  /** The tasks that wait for a place on the timeline. */
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly session: Session | null
  readonly shelfRef: RefObject<HTMLElement | null>
  readonly hintId: string
  readonly onSelect: (id: string) => void
  readonly onNew: () => void
  readonly onPointerDown: (
    event: ReactPointerEvent<HTMLElement>,
    id: string,
    origin: Origin,
  ) => void
  readonly onPickUp: (id: string, origin: Origin) => void
}

/** The unscheduled tasks as chips on a shelf under the band; also the place to drop a block to unschedule it. */
export function Shelf({
  tasks,
  selectedId,
  session,
  shelfRef,
  hintId,
  onSelect,
  onNew,
  onPointerDown,
  onPickUp,
}: ShelfProps) {
  const receiving = session?.target.kind === "shelf"

  // Enter picks a chip up on press; Space on release, because a button clicks on release and the
  // focus moves to the placement controls in between.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key === "Enter" || event.key === " ") event.preventDefault()
    if (event.key === "Enter" && !event.repeat) onPickUp(id, "shelf")
  }

  function onKeyUp(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.key === " ") {
      event.preventDefault()
      onPickUp(id, "shelf")
    }
  }

  return (
    <section
      className={styles.shelf}
      ref={shelfRef}
      data-receiving={receiving || undefined}
      aria-labelledby="shelf-heading"
    >
      <div className={styles.head}>
        <h2 id="shelf-heading" className={styles.heading}>
          Shelf
        </h2>
        <p className={styles.count}>{tasks.length === 0 ? "Empty" : `${tasks.length} waiting`}</p>
        <button type="button" className={controls.button} onClick={onNew}>
          <IconPlus size={18} stroke={2.25} aria-hidden="true" />
          New task
        </button>
      </div>

      {tasks.length > 0 ? (
        <ul className={styles.chips}>
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className={styles.chip}
                data-selected={selectedId === task.id || undefined}
                data-lifted={session?.id === task.id || undefined}
                data-task-id={task.id}
                aria-label={`${task.title}, ${formatDuration(task.minutes)}, ${categoryLabel(task.category)}${task.done ? ", done" : ""}, not on the timeline`}
                aria-describedby={hintId}
                onClick={() => onSelect(task.id)}
                onFocus={() => onSelect(task.id)}
                onPointerDown={(event) => onPointerDown(event, task.id, "shelf")}
                onKeyDown={(event) => onKeyDown(event, task.id)}
                onKeyUp={(event) => onKeyUp(event, task.id)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <CategoryIcon category={task.category} />
                <span className={styles.title}>{task.title}</span>
                <span className={styles.length}>{formatDuration(task.minutes)}</span>
                {task.done ? (
                  <span className={styles.check}>
                    <IconCheck size={14} stroke={3} aria-hidden="true" />
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>Nothing is waiting. Add a task, or drag a block down here.</p>
      )}

      <p className={styles.hint}>
        {receiving
          ? "Release to take it off the timeline."
          : "Drag a chip up onto the timeline, or press Enter on it to place it with the arrow keys."}
      </p>
    </section>
  )
}
