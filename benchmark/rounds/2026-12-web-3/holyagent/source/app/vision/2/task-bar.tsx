"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBarDown,
  IconArrowsMove,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClockHour3,
  IconPencil,
  IconPlayerPlay,
  IconTrash,
  IconWaveSine,
  IconX,
} from "@tabler/icons-react"
import { useEffect, useId, useRef } from "react"
import type { KeyboardEvent } from "react"

import { categoryLabel, formatDuration, SLOT_MINUTES, type Task } from "../../tide/data"
import type { TimerState } from "../../tide/use-tide"
import { CategoryIcon } from "./category-icon"
import { describeTarget, formatRange } from "./geometry"
import type { Session } from "./use-placement"

import controls from "./controls.module.css"
import styles from "./task-bar.module.css"

interface TaskBarProps {
  /** The selected task, if any. */
  readonly task: Task | null
  readonly timer: TimerState
  /** A keyboard placement in progress; it takes the bar over. */
  readonly session: Session | null
  readonly onToggleDone: (id: string) => void
  readonly onStartFocus: (id: string) => void
  readonly onMove: (id: string) => void
  readonly onUnschedule: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
  readonly step: (delta: number) => void
  readonly shelf: (toShelf: boolean) => void
  readonly place: () => void
  readonly cancel: () => void
}

/** The actions of the selected task, or the controls of a keyboard placement in progress. */
export function TaskBar(props: TaskBarProps) {
  const { task, session } = props
  return (
    <fieldset className={styles.bar}>
      <legend className={controls.srOnly}>Selected task</legend>
      {session && session.via === "keyboard" ? (
        <PlacingBar
          session={session}
          step={props.step}
          shelf={props.shelf}
          place={props.place}
          cancel={props.cancel}
        />
      ) : task ? (
        <Details {...props} task={task} />
      ) : (
        <p className={styles.empty}>
          Select a block or a chip to focus on it, move it, edit it or remove it.
        </p>
      )}
    </fieldset>
  )
}

function Details({
  task,
  timer,
  onToggleDone,
  onStartFocus,
  onMove,
  onUnschedule,
  onEdit,
  onRemove,
}: TaskBarProps & { readonly task: Task }) {
  const scheduled = task.start !== null
  const active = timer.taskId === task.id && timer.status !== "idle"
  const focusedMinutes = Math.floor(task.focusedMs / 60_000)
  const doneId = useId()
  return (
    <>
      <div className={styles.details}>
        <label className={styles.done} htmlFor={doneId}>
          <Checkbox.Root
            id={doneId}
            className={styles.checkbox}
            checked={task.done}
            onCheckedChange={() => onToggleDone(task.id)}
            aria-label={`Done: ${task.title}`}
          >
            <Checkbox.Indicator className={styles.indicator}>
              <IconCheck size={18} stroke={3} aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          Done
        </label>
        <div className={styles.text}>
          <h3 className={styles.title}>{task.title}</h3>
          <ul className={styles.meta}>
            <li>
              <IconClockHour3 size={16} stroke={1.75} aria-hidden="true" />
              {task.start === null
                ? `On the shelf, ${formatDuration(task.minutes)}`
                : `${formatRange(task.start, task.start + task.minutes)}, ${formatDuration(task.minutes)}`}
            </li>
            <li>
              <CategoryIcon category={task.category} />
              {categoryLabel(task.category)}
            </li>
            <li>
              <IconWaveSine size={16} stroke={1.75} aria-hidden="true" />
              {focusedMinutes === 0 ? "No focus yet" : `${formatDuration(focusedMinutes)} focused`}
            </li>
          </ul>
          {task.notes ? <p className={styles.notes}>{task.notes}</p> : null}
        </div>
      </div>
      <div className={styles.actions}>
        {active ? (
          <span className={styles.live}>
            <IconWaveSine size={18} stroke={2} aria-hidden="true" />
            {timer.status === "running" ? "In focus now" : "Focus paused"}
          </span>
        ) : (
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            onClick={() => onStartFocus(task.id)}
          >
            <IconPlayerPlay size={18} stroke={2.25} aria-hidden="true" />
            Start focus
          </button>
        )}
        <button type="button" className={controls.button} onClick={() => onMove(task.id)}>
          <IconArrowsMove size={18} stroke={2} aria-hidden="true" />
          {scheduled ? "Move" : "Place on timeline"}
        </button>
        {scheduled ? (
          <button type="button" className={controls.button} onClick={() => onUnschedule(task.id)}>
            <IconArrowBarDown size={18} stroke={2} aria-hidden="true" />
            Back to shelf
          </button>
        ) : null}
        <button type="button" className={controls.button} onClick={() => onEdit(task.id)}>
          <IconPencil size={18} stroke={2} aria-hidden="true" />
          Edit
        </button>
        <button type="button" className={controls.button} onClick={() => onRemove(task.id)}>
          <IconTrash size={18} stroke={2} aria-hidden="true" />
          Remove
        </button>
      </div>
    </>
  )
}

function PlacingBar({
  session,
  step,
  shelf,
  place,
  cancel,
}: {
  readonly session: Session
  readonly step: (delta: number) => void
  readonly shelf: (toShelf: boolean) => void
  readonly place: () => void
  readonly cancel: () => void
}) {
  const placeRef = useRef<HTMLButtonElement>(null)
  // The bar appears when a task is picked up, so focus moves to it once, on mount.
  useEffect(() => {
    placeRef.current?.focus()
  }, [])

  const onShelf = session.target.kind === "shelf"
  const blocked = session.target.kind === "band" && session.target.blockedBy.length > 0

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const hour = event.shiftKey ? 60 : SLOT_MINUTES
    if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      step(-hour)
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      step(hour)
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      shelf(true)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      shelf(false)
    }
  }

  return (
    // The keys work from any button in the bar, so the handler sits on the group.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className={styles.placing} onKeyDown={onKeyDown}>
      <div className={styles.text}>
        <h3 className={styles.title}>Placing {session.title}</h3>
        <p className={styles.status} data-blocked={blocked || undefined}>
          {describeTarget(session.target, session.minutes)}
        </p>
        <p className={styles.keys}>
          Left and right arrows move it by {SLOT_MINUTES} minutes, with Shift by an hour.
          {session.origin === "band" ? " Down sends it to the shelf, up brings it back." : ""} Enter
          places it, Escape cancels.
        </p>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className={controls.button}
          disabled={onShelf}
          onClick={() => step(-SLOT_MINUTES)}
        >
          <IconChevronLeft size={18} stroke={2} aria-hidden="true" />
          Earlier
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={onShelf}
          onClick={() => step(SLOT_MINUTES)}
        >
          Later
          <IconChevronRight size={18} stroke={2} aria-hidden="true" />
        </button>
        {session.origin === "band" ? (
          <button type="button" className={controls.button} onClick={() => shelf(!onShelf)}>
            <IconArrowBarDown size={18} stroke={2} aria-hidden="true" />
            {onShelf ? "Back to timeline" : "To shelf"}
          </button>
        ) : null}
        <button
          type="button"
          ref={placeRef}
          className={`${controls.button} ${controls.primary}`}
          onClick={place}
        >
          <IconCheck size={18} stroke={2.5} aria-hidden="true" />
          {onShelf ? "Put on shelf" : "Place here"}
        </button>
        <button type="button" className={controls.button} onClick={cancel}>
          <IconX size={18} stroke={2} aria-hidden="true" />
          Cancel
        </button>
      </div>
    </div>
  )
}
