"use client"

import { IconGripVertical, IconPlus } from "@tabler/icons-react"
import type { CSSProperties, MouseEvent } from "react"

import {
  categoryLabel,
  formatClock,
  formatDuration,
  formatDurationLong,
  unscheduledTasks,
  useTide,
  type ScheduleDrag,
  type Task,
} from "../../../lib/tide"
import { useEbb } from "./context"
import styles from "./ebb.module.css"
import { toneStyle } from "./geometry"
import { TaskMenu } from "./task-menu"

const HEADING_ID = "ebb-shore-heading"

/** The shore: tasks waiting to be scheduled, as pebbles you pick up and drop onto the dial. */
export function Shore({ drag }: { readonly drag: ScheduleDrag }) {
  const { state } = useTide()
  const ui = useEbb()
  const tasks = unscheduledTasks(state.tasks)
  const preview = drag.preview
  const fromDial = preview?.mode === "pointer" && preview.task.start !== null
  const over = fromDial && preview.overUnscheduled

  return (
    <section
      className={styles.shore}
      aria-labelledby={HEADING_ID}
      data-tide-dropzone="unscheduled"
      data-receiving={fromDial || undefined}
      data-over={over || undefined}
    >
      <div className={styles.sectionHead}>
        <h2 id={HEADING_ID} className={styles.sectionTitle} tabIndex={-1}>
          Unscheduled <span className={styles.count}>{tasks.length}</span>
        </h2>
        <button type="button" className={styles.addButton} onClick={() => ui.openEditor(null)}>
          <IconPlus aria-hidden="true" size={16} stroke={1.75} />
          Add task
        </button>
      </div>
      <p className={styles.hint}>
        {fromDial
          ? over
            ? "Release to take it off the dial."
            : "Drop here to unschedule."
          : "Drag a task onto the ring. Tap one to edit it."}
      </p>
      {tasks.length === 0 ? (
        <p className={styles.empty}>
          Every task is on the dial. Add one, or drag an arc back here to unschedule it.
        </p>
      ) : (
        <ul className={styles.pebbles}>
          {tasks.map((task, index) => (
            <Pebble key={task.id} task={task} index={index} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Pebble({ task, index, drag }: { readonly task: Task; readonly index: number; readonly drag: ScheduleDrag }) {
  const ui = useEbb()
  const handle = drag.handleProps(task)
  const lifted = drag.preview?.taskId === task.id
  const placing = lifted && drag.preview?.mode === "keyboard"
  const style = {
    ...toneStyle(task.category),
    "--d": task.duration,
    "--shape": index % 3,
  } as CSSProperties
  return (
    <li className={styles.pebbleItem} style={style} data-lifted={lifted || undefined} data-shape={index % 3}>
      <button
        type="button"
        {...handle}
        className={styles.pebble}
        aria-label={`${task.title}, ${formatDurationLong(task.duration)}, ${categoryLabel(task.category)}, unscheduled`}
        onClick={(event: MouseEvent<HTMLElement>) => {
          handle.onClick(event)
          if (!event.defaultPrevented) ui.openEditor(task.id)
        }}
      >
        <span className={styles.grip} aria-hidden="true">
          <IconGripVertical size={16} stroke={1.5} />
        </span>
        <span className={styles.pebbleTitle}>{task.title}</span>
        <span className={styles.pebbleMeta}>
          <span className={styles.swatch} aria-hidden="true" />
          {formatDuration(task.duration)}
          <span className={styles.metaSoft}>{categoryLabel(task.category)}</span>
        </span>
      </button>
      {placing && drag.preview?.start != null && (
        <span className={styles.placing} aria-hidden="true">
          To {formatClock(drag.preview.start)} – {formatClock(drag.preview.start + task.duration)}
        </span>
      )}
      <div className={styles.pebbleMenu}>
        <TaskMenu task={task} fallbackFocusId={HEADING_ID} />
      </div>
    </li>
  )
}
