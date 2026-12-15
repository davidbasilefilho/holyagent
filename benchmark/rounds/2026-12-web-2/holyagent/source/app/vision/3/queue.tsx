"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCheck, IconGripVertical, IconPlayerPlayFilled, IconPlus } from "@tabler/icons-react"
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from "react"

import type { Task } from "../../_tide/data"
import { formatDuration } from "../../_tide/time"
import { TAG_CODES } from "./lib"
import { TagLabel, TagSwatch, usePortalRoot } from "./ui"

import dialogStyles from "./dialog.module.css"
import styles from "./queue.module.css"
import ui from "./ui.module.css"

interface QueueProps {
  /** Unscheduled tasks, in the order they were added. */
  readonly tasks: readonly Task[]
  readonly selectedId: string | null
  readonly draggingId: string | null
  readonly panelRef: RefObject<HTMLElement | null>
  readonly dragHandleProps: (taskId: string) => {
    readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  }
  readonly onSelect: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onToggleDone: (id: string) => void
  readonly onStartFocus: (id: string) => void
  readonly onAdd: () => void
  readonly onItemKeyDown: (event: KeyboardEvent<HTMLElement>, task: Task, list: "queue") => void
}

/** Unscheduled tasks as a dense table. Drag a row onto the track, or select it and press M. */
export function Queue({
  tasks,
  selectedId,
  draggingId,
  panelRef,
  dragHandleProps,
  onSelect,
  onEdit,
  onToggleDone,
  onStartFocus,
  onAdd,
  onItemKeyDown,
}: QueueProps) {
  const portalRoot = usePortalRoot()
  return (
    <section ref={panelRef} className={styles.panel} id="queue" aria-labelledby="queue-heading">
      <header className={styles.head}>
        <span className={ui.num} aria-hidden="true">
          02
        </span>
        <h2 className={ui.panelTitle} id="queue-heading">
          Queue
        </h2>
        <span className={ui.panelMeta}>{tasks.length} waiting</span>
        <button type="button" className={styles.add} aria-keyshortcuts="N" onClick={onAdd}>
          <IconPlus size={16} aria-hidden="true" />
          Add task
          <span className={ui.key} aria-hidden="true">
            [N]
          </span>
        </button>
      </header>

      <table className={styles.table}>
        <caption className={ui.srOnly}>
          Tasks without a time. Drag a row onto the timeline, or select it and press M to place it.
        </caption>
        <colgroup>
          <col className={styles.colGrip} />
          <col className={styles.colDone} />
          <col />
          <col className={`${styles.colTag} ${styles.wide}`} />
          <col className={`${styles.colLen} ${styles.wide}`} />
          <col className={styles.colAct} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className={ui.srOnly}>Drag</span>
            </th>
            <th scope="col">
              <span className={ui.srOnly}>Done</span>
            </th>
            <th scope="col">Task</th>
            <th scope="col" className={styles.wide}>
              Tag
            </th>
            <th scope="col" className={styles.wide}>
              Length
            </th>
            <th scope="col">
              <span className={ui.srOnly}>Focus</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tasks.length === 0 ? (
            <tr>
              <td colSpan={6} className={styles.empty}>
                The queue is empty. Press N to add a task, or select a scheduled one and press U to
                move it back here.
              </td>
            </tr>
          ) : null}
          {tasks.map((task) => (
            <tr
              key={task.id}
              className={styles.row}
              data-selected={selectedId === task.id ? "" : undefined}
              data-dragging={draggingId === task.id ? "" : undefined}
              {...dragHandleProps(task.id)}
            >
              <td className={styles.grip}>
                <IconGripVertical size={18} aria-hidden="true" />
              </td>
              <td>
                <Checkbox.Root
                  className={styles.check}
                  checked={task.done}
                  onCheckedChange={() => onToggleDone(task.id)}
                  aria-label={`Mark ${task.title} as done`}
                >
                  <Checkbox.Indicator className={styles.checkMark}>
                    <IconCheck size={16} stroke={3} aria-hidden="true" />
                  </Checkbox.Indicator>
                </Checkbox.Root>
              </td>
              <td className={styles.titleCell}>
                <button
                  type="button"
                  className={styles.titleButton}
                  aria-current={selectedId === task.id ? "true" : undefined}
                  aria-keyshortcuts="E D M F Delete"
                  data-task-item=""
                  data-task-id={task.id}
                  data-list="queue"
                  data-done={task.done ? "" : undefined}
                  onClick={() => onSelect(task.id)}
                  onFocus={() => onSelect(task.id)}
                  onDoubleClick={() => onEdit(task.id)}
                  onKeyDown={(event) => onItemKeyDown(event, task, "queue")}
                >
                  {task.title}
                </button>
                <span className={styles.sub} aria-hidden="true">
                  <TagSwatch tag={task.tag} /> {TAG_CODES[task.tag]}{" "}
                  {formatDuration(task.durationMin)}
                </span>
              </td>
              <td className={`${styles.tagCell} ${styles.wide}`}>
                <TagLabel tag={task.tag} />
              </td>
              <td className={`${styles.len} ${styles.wide}`}>{formatDuration(task.durationMin)}</td>
              <td>
                <Tooltip.Root>
                  <Tooltip.Trigger
                    className={styles.play}
                    aria-label={`Start focus on ${task.title}`}
                    onClick={() => onStartFocus(task.id)}
                  >
                    <IconPlayerPlayFilled size={14} aria-hidden="true" />
                  </Tooltip.Trigger>
                  <Tooltip.Portal container={portalRoot}>
                    <Tooltip.Positioner className={dialogStyles.tipPositioner} sideOffset={8}>
                      <Tooltip.Popup className={dialogStyles.tooltip}>Start focus</Tooltip.Popup>
                    </Tooltip.Positioner>
                  </Tooltip.Portal>
                </Tooltip.Root>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
