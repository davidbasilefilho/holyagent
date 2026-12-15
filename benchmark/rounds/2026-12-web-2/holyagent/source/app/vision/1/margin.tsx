"use client"

/** "In the margin": the unscheduled tasks, set like classified notices. */

import { IconPlus } from "@tabler/icons-react"
import type { RefObject } from "react"

import type { Task } from "../../_tide/data"
import { formatDuration } from "../../_tide/time"
import styles from "./margin.module.css"
import { useDesk } from "./desk"
import { FocusButton, GripButton, TaskMenu, TaskTick, startDragFromBody } from "./task-controls"
import { TagLabel } from "./ui"
import type { CssVars } from "./lib"

interface MarginProps {
  readonly marginRef: RefObject<HTMLElement | null>
  /** True while a ledger entry is dragged over the margin, where releasing returns it. */
  readonly receiving: boolean
  readonly onAdd: () => void
  readonly addRef: RefObject<HTMLButtonElement | null>
}

export function Margin({ marginRef, receiving, onAdd, addRef }: MarginProps) {
  const desk = useDesk()
  const { unscheduled } = desk.tide
  return (
    <section
      ref={marginRef}
      className={styles.margin}
      aria-labelledby="margin-heading"
      data-receiving={receiving ? "" : undefined}
    >
      <header className={styles.heading}>
        <h2 id="margin-heading" className={styles.headline}>
          In the margin
        </h2>
        <button type="button" ref={addRef} className={styles.add} onClick={onAdd}>
          <IconPlus aria-hidden="true" size={16} stroke={2} />
          Add task
        </button>
      </header>
      <p className={styles.deck}>
        Not yet scheduled. Drag a notice onto the ledger, or press its grip and use the arrow keys.
      </p>
      {unscheduled.length === 0 ? (
        <p className={styles.empty}>
          The margin is empty. Add a task, or return one from the ledger.
        </p>
      ) : (
        <ul className={styles.notices} aria-label="Unscheduled tasks">
          {unscheduled.map((task, index) => (
            <Notice key={task.id} task={task} index={index} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Notice({ task, index }: { readonly task: Task; readonly index: number }) {
  const desk = useDesk()
  const dragging = desk.draggingId === task.id
  const placing = desk.placement?.taskId === task.id
  const pointer = desk.dragProps(task.id)
  return (
    <li
      className={styles.notice}
      data-done={task.done ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      data-placing={placing ? "" : undefined}
      style={{ "--i": Math.min(index, 8) } as CssVars}
      onPointerDown={(event) => startDragFromBody(event, pointer.onPointerDown)}
    >
      <div className={styles.head}>
        <GripButton task={task} />
        <TaskTick task={task} />
        <h3 className={styles.title} data-done={task.done ? "" : undefined}>
          {task.title}
        </h3>
        <div className={styles.tools}>
          <FocusButton task={task} />
          <TaskMenu task={task} />
        </div>
      </div>
      <p className={styles.lead}>
        <TagLabel tag={task.tag} />
        <span className={styles.length}>{formatDuration(task.durationMin)}</span>
      </p>
      {task.notes === "" ? null : <p className={styles.notes}>{task.notes}</p>}
    </li>
  )
}
