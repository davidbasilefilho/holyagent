"use client"

import { Collapsible } from "@base-ui/react/collapsible"
import {
  IconChevronDown,
  IconGripVertical,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
} from "@tabler/icons-react"
import { useId, type RefObject } from "react"

import { formatDuration, type Task } from "../../tide/data"
import type { TimerState } from "../../tide/use-tide"
import { CategoryTag, DoneCheck, IconButton, TaskMenu } from "./controls"
import type { Origin, TaskActions } from "./model"

import styles from "./inbox.module.css"
import shared from "./shared.module.css"

interface InboxProps {
  /** The tasks that have no place on the timeline yet. */
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  /** Whether the layout is wide enough to keep the inbox open and drop the toggle. */
  readonly wide: boolean
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onAdd: (origin: Origin) => void
  /** A task dragged from the timeline is over the inbox. */
  readonly dropping: boolean
  readonly dragId: string | null
  readonly recentId: string | null
  readonly actions: TaskActions
  readonly hintId: string
  readonly inboxRef: RefObject<HTMLElement | null>
  readonly addRef: RefObject<HTMLButtonElement | null>
}

/** The inbox: tasks waiting for a slot. A collapsible section above the timeline on a phone. */
export function Inbox({
  tasks,
  timer,
  wide,
  open,
  onOpenChange,
  onAdd,
  dropping,
  dragId,
  recentId,
  actions,
  hintId,
  inboxRef,
  addRef,
}: InboxProps) {
  const headingId = useId()
  const count = `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`
  return (
    <section
      ref={inboxRef}
      className={styles.inbox}
      aria-labelledby={headingId}
      data-dropping={dropping ? "" : undefined}
    >
      <Collapsible.Root
        open={wide || open}
        onOpenChange={onOpenChange}
        className={styles.collapsible}
      >
        <div className={styles.head}>
          <h2 id={headingId} className={styles.heading}>
            {wide ? (
              <span className={styles.label}>
                Inbox
                <span className={styles.count}>{count}</span>
              </span>
            ) : (
              <Collapsible.Trigger className={styles.toggle}>
                <IconChevronDown
                  className={styles.chevron}
                  size={18}
                  stroke={2}
                  aria-hidden="true"
                />
                <span className={styles.label}>
                  Inbox
                  <span className={styles.count}>{count}</span>
                </span>
              </Collapsible.Trigger>
            )}
          </h2>
          <button
            ref={addRef}
            type="button"
            className={`${shared.btn} ${shared.btnSmall}`}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              onAdd({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
            }}
          >
            <IconPlus size={16} stroke={2} aria-hidden="true" />
            Add task
          </button>
        </div>
        <Collapsible.Panel className={styles.panel}>
          {dropping ? (
            <p className={styles.drop}>Release to return the task to the inbox.</p>
          ) : null}
          {tasks.length === 0 ? (
            <p className={styles.empty}>
              Nothing is waiting. Add a task, or drag one off the timeline to return it here.
            </p>
          ) : (
            <ul className={styles.list} aria-label="Unscheduled tasks">
              {tasks.map((task) => {
                const active = timer.taskId === task.id && timer.status !== "idle"
                const running = active && timer.status === "running"
                const focusLabel = running
                  ? `Pause focus on ${task.title}`
                  : active
                    ? `Resume focus on ${task.title}`
                    : `Start focus on ${task.title}`
                return (
                  <li
                    key={task.id}
                    className={styles.row}
                    data-done={task.done ? "" : undefined}
                    data-active={active ? "" : undefined}
                    data-dragging={dragId === task.id ? "" : undefined}
                    data-enter={recentId === task.id ? "" : undefined}
                    onPointerDown={(event) => actions.pointerDown(event, task, "inbox")}
                  >
                    <span className={styles.check}>
                      <DoneCheck task={task} actions={actions} />
                    </span>
                    <span className={styles.title}>{task.title}</span>
                    <span className={styles.duration}>{formatDuration(task.minutes)}</span>
                    <CategoryTag category={task.category} className={styles.category} />
                    <span className={styles.actions}>
                      <IconButton
                        label={`Move ${task.title}`}
                        className={shared.grip}
                        data-grip=""
                        aria-describedby={hintId}
                        onKeyDown={(event) => actions.gripKeyDown(event, task, "inbox")}
                        onBlur={() => actions.gripBlur(task)}
                      >
                        <IconGripVertical size={18} stroke={1.75} aria-hidden="true" />
                      </IconButton>
                      {task.done ? null : (
                        <IconButton label={focusLabel} onClick={() => actions.toggleFocus(task)}>
                          {running ? (
                            <IconPlayerPause size={18} stroke={1.75} aria-hidden="true" />
                          ) : (
                            <IconPlayerPlay size={18} stroke={1.75} aria-hidden="true" />
                          )}
                        </IconButton>
                      )}
                      <TaskMenu task={task} actions={actions} />
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Collapsible.Panel>
      </Collapsible.Root>
    </section>
  )
}
