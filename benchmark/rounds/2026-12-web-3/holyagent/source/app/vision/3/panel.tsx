"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Field } from "@base-ui/react/field"
import {
  IconCalendarOff,
  IconCalendarPlus,
  IconCheck,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconTrash,
} from "@tabler/icons-react"
import type { MouseEvent } from "react"

import { categoryLabel, formatDuration, formatTimer, type Task } from "../../tide/data"
import { useFocusProgress, type TimerState } from "../../tide/use-tide"
import { CategoryIcon } from "./category-icon"
import { describeSlot } from "./geometry"

import lists from "./lists.module.css"
import styles from "./panel.module.css"
import theme from "./theme.module.css"

interface PanelProps {
  readonly task: Task | null
  readonly activeTask: Task | null
  readonly timer: TimerState
  /** False when no gap on the dial is long enough for the selected task. */
  readonly canPlace: boolean
  readonly onToggle: (id: string) => void
  readonly onEdit: (event: MouseEvent<HTMLElement>) => void
  readonly onRemove: (event: MouseEvent<HTMLElement>) => void
  readonly onPlace: (id: string) => void
  readonly onUnschedule: (id: string) => void
  readonly onStart: (id: string) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
}

/** The selected task's details, with the focus timer controls and the actions on the task. */
export function Panel({
  task,
  activeTask,
  timer,
  canPlace,
  onToggle,
  onEdit,
  onRemove,
  onPlace,
  onUnschedule,
  onStart,
  onPause,
  onResume,
  onStop,
}: PanelProps) {
  const progress = useFocusProgress(activeTask, timer)

  if (!task) {
    return (
      <section className={styles.panel} aria-labelledby="nocturne-panel-title">
        <h2 id="nocturne-panel-title" className={styles.title} tabIndex={-1}>
          Nothing selected
        </h2>
        <p className={styles.note}>
          Choose an arc on the dial or a task in the lists to see its details and start a focus
          session.
        </p>
      </section>
    )
  }

  const running = timer.status === "running"
  const paused = timer.status === "paused"
  const onSelected = activeTask?.id === task.id
  const focusedMs = onSelected ? progress.focusedMs : task.focusedMs

  let readout: string
  if (activeTask && progress.overMs > 0) {
    readout = `Planned time is up for ${activeTask.title}, ${formatTimer(progress.overMs)} over.`
  } else if (activeTask) {
    readout = `${paused ? "Paused" : "Running"} on ${activeTask.title}, ${formatTimer(progress.remainingMs)} left.`
  } else {
    readout = `Ready, ${formatTimer(Math.max(0, task.minutes * 60_000 - task.focusedMs))} of focus left.`
  }

  return (
    <section className={styles.panel} aria-labelledby="nocturne-panel-title">
      <div className={styles.top}>
        <p className={`${styles.kind} ${theme.cat}`} data-category={task.category}>
          <span className={styles.kindIcon}>
            <CategoryIcon category={task.category} size={16} />
          </span>
          {categoryLabel(task.category)}
        </p>
        <Field.Root>
          <Field.Label className={styles.doneLabel}>
            <Checkbox.Root
              className={lists.check}
              checked={task.done}
              onCheckedChange={() => onToggle(task.id)}
              aria-label={`Done: ${task.title}`}
            >
              <Checkbox.Indicator className={lists.checkMark}>
                <IconCheck size={16} stroke={3} aria-hidden="true" />
              </Checkbox.Indicator>
            </Checkbox.Root>
            Done
          </Field.Label>
        </Field.Root>
      </div>

      <h2 id="nocturne-panel-title" className={styles.title} tabIndex={-1}>
        {task.title}
      </h2>

      <dl className={styles.facts}>
        <div>
          <dt>Time</dt>
          <dd>
            {task.start === null ? "Not on the dial yet" : describeSlot(task.start, task.minutes)}
          </dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{formatDuration(task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{formatDuration(focusedMs / 60_000)}</dd>
        </div>
      </dl>
      {task.notes !== "" && <p className={styles.note}>{task.notes}</p>}

      <section className={styles.focus} aria-labelledby="nocturne-focus-title">
        <h3 id="nocturne-focus-title" className={styles.subhead}>
          Focus timer
        </h3>
        <p className={styles.readout} role="timer">
          {readout}
        </p>
        <output className={styles.over}>
          {activeTask && progress.overMs > 0
            ? "Keep going, or stop the timer to bank the time."
            : ""}
        </output>
        <div className={styles.buttons}>
          {!activeTask && (
            <button
              type="button"
              className={`${theme.button} ${theme.primary}`}
              onClick={() => onStart(task.id)}
            >
              <IconPlayerPlay size={18} aria-hidden="true" />
              Start focus
            </button>
          )}
          {running && (
            <button type="button" className={`${theme.button} ${theme.focus}`} onClick={onPause}>
              <IconPlayerPause size={18} aria-hidden="true" />
              Pause
            </button>
          )}
          {paused && (
            <button type="button" className={`${theme.button} ${theme.primary}`} onClick={onResume}>
              <IconPlayerPlay size={18} aria-hidden="true" />
              Resume
            </button>
          )}
          {activeTask && (
            <button type="button" className={theme.button} onClick={onStop}>
              <IconPlayerStop size={18} aria-hidden="true" />
              Stop
            </button>
          )}
        </div>
        {activeTask && !onSelected && (
          <button
            type="button"
            className={`${theme.button} ${theme.quiet} ${styles.switch}`}
            onClick={() => onStart(task.id)}
          >
            Focus on this task instead
          </button>
        )}
      </section>

      <div className={styles.actions}>
        <button type="button" className={theme.button} onClick={onEdit}>
          <IconPencil size={18} aria-hidden="true" />
          Edit
        </button>
        <button type="button" className={theme.button} onClick={onRemove}>
          <IconTrash size={18} aria-hidden="true" />
          Remove
        </button>
        {task.start === null ? (
          <button
            type="button"
            className={theme.button}
            disabled={!canPlace}
            onClick={() => onPlace(task.id)}
          >
            <IconCalendarPlus size={18} aria-hidden="true" />
            Place on the dial
          </button>
        ) : (
          <button type="button" className={theme.button} onClick={() => onUnschedule(task.id)}>
            <IconCalendarOff size={18} aria-hidden="true" />
            Take off the dial
          </button>
        )}
      </div>
    </section>
  )
}
