"use client"

/** The controls a task carries wherever it is shown: tick, focus, grip and menu. */

import {
  IconArrowBarRight,
  IconGripVertical,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, type PointerEvent as ReactPointerEvent } from "react"

import type { Task } from "../../_tide/data"
import styles from "./broadsheet.module.css"
import { useDesk } from "./desk"
import { ActionMenu, IconButton, TickBox, type MenuEntry } from "./ui"

/** The checkbox that marks a task done or open again. */
export function TaskTick({ task }: { readonly task: Task }) {
  const desk = useDesk()
  return (
    <TickBox
      checked={task.done}
      label={`${task.title}, done`}
      onCheckedChange={() => {
        desk.tide.toggleDone(task.id)
        desk.announce(task.done ? `${task.title} reopened.` : `${task.title} marked done.`)
      }}
    />
  )
}

/** Starts, pauses or resumes focus on a task. Done tasks have none. */
export function FocusButton({ task }: { readonly task: Task }) {
  const desk = useDesk()
  const { timer } = desk.tide
  if (task.done) return null
  const active = timer.status !== "idle" && timer.taskId === task.id
  const running = active && timer.status === "running"
  const label = running
    ? `Pause focus on ${task.title}`
    : active
      ? `Resume focus on ${task.title}`
      : `Start focus on ${task.title}`
  return (
    <IconButton
      label={label}
      icon={
        running ? (
          <IconPlayerPause aria-hidden="true" size={16} stroke={2} />
        ) : (
          <IconPlayerPlay aria-hidden="true" size={16} stroke={2} />
        )
      }
      tone={active ? "ink" : "plain"}
      onClick={() => desk.toggleFocus(task.id)}
    />
  )
}

/**
 * The grip is the visible handle for moving a task. A pointer drags from it (or from the
 * rest of the task); the keyboard presses it, then moves the task with the arrow keys.
 */
export function GripButton({ task }: { readonly task: Task }) {
  const desk = useDesk()
  const placing = desk.placement?.taskId === task.id
  // Enter or Space that confirms a placement must not also count as a click that starts one.
  const lastConfirm = useRef(Number.NEGATIVE_INFINITY)
  return (
    <IconButton
      label={`Move ${task.title}`}
      tip="Drag it, or press Enter and use the arrow keys"
      icon={<IconGripVertical aria-hidden="true" size={16} stroke={1.75} />}
      className={styles.grip}
      data-grip=""
      data-grip-for={task.id}
      data-placing={placing ? "" : undefined}
      onClick={() => {
        if (placing || performance.now() - lastConfirm.current < 500) return
        desk.beginPlacement(task.id, task.start ?? desk.defaultMinute)
      }}
      onKeyDown={(event) => {
        if (!placing) return
        if (event.key === "Enter" || event.key === " ") lastConfirm.current = performance.now()
        desk.placementKeyDown(event)
      }}
      onKeyUp={(event) => {
        if (performance.now() - lastConfirm.current < 500 && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault()
        }
      }}
      onBlur={() => {
        if (placing) desk.cancelPlacement()
      }}
    />
  )
}

/** Edit, return to the margin and remove. */
export function TaskMenu({ task }: { readonly task: Task }) {
  const desk = useDesk()
  const entries: MenuEntry[] = [
    {
      label: "Edit task",
      icon: <IconPencil aria-hidden="true" size={16} stroke={1.75} />,
      onSelect: () => desk.onEdit(task.id),
    },
  ]
  if (task.start !== null) {
    entries.push({
      label: "Return to the margin",
      icon: <IconArrowBarRight aria-hidden="true" size={16} stroke={1.75} />,
      onSelect: () => desk.returnToMargin(task.id),
    })
  }
  entries.push({
    label: "Remove task",
    icon: <IconTrash aria-hidden="true" size={16} stroke={1.75} />,
    onSelect: () => desk.onRemove(task.id),
    danger: true,
  })
  return <ActionMenu label={`More actions for ${task.title}`} entries={entries} />
}

/**
 * Starts a drag from anywhere on a task except its own controls. On touch only the grip
 * drags, so the rest of the task still scrolls the page.
 */
export function startDragFromBody(
  event: ReactPointerEvent<HTMLElement>,
  begin: (event: ReactPointerEvent<HTMLElement>) => void,
): void {
  const target = event.target
  if (!(target instanceof Element)) return
  const onGrip = target.closest("[data-grip]") !== null
  if (event.pointerType === "touch" && !onGrip) return
  if (!onGrip && target.closest("button, a, input, textarea, [role='checkbox'], [role='menuitem']")) {
    return
  }
  begin(event)
}
