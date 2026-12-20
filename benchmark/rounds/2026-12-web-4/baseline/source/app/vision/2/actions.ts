"use client"

/** The board's actions: each changes the shared day and says what happened to screen readers. */

import { announce } from "../../../lib/tide/announce"
import type { Task } from "../../../lib/tide/data"
import { clock24, durationLong } from "../../../lib/tide/format"
import { remainingMs, tide, type TideState } from "../../../lib/tide/store"

function minutesLeft(state: TideState, id: string): number {
  const task = state.tasks.find((candidate) => candidate.id === id)
  if (!task) return 0
  return Math.ceil(remainingMs(task, state.timer, Date.now()) / 60_000)
}

export function boardNow(task: Task): void {
  tide.startFocus(task.id)
  const total = task.duration * 60_000
  const left = Math.ceil((task.focusedMs >= total ? total : total - task.focusedMs) / 60_000)
  const where = task.start === null ? " It is on the board from now." : ""
  announce(`Now boarding: ${task.title}. ${durationLong(left)} left.${where}`)
}

export function holdFocus(state: TideState, task: Task): void {
  tide.pauseFocus()
  announce(`${task.title} on hold. ${durationLong(minutesLeft(state, task.id))} left.`)
}

export function resumeFocus(state: TideState, task: Task): void {
  tide.resumeFocus()
  announce(`Boarding resumed: ${task.title}. ${durationLong(minutesLeft(state, task.id))} left.`)
}

export function stopFocus(task: Task): void {
  tide.stopFocus()
  announce(`Boarding stopped for ${task.title}.`)
}

export function arrive(task: Task): void {
  tide.setDone(task.id, true)
  announce(`${task.title} arrived. Marked done.`)
}

export function reopen(task: Task): void {
  tide.setDone(task.id, false)
  announce(`${task.title} reopened.`)
}

export function toPlatform(task: Task): void {
  tide.unschedule(task.id)
  announce(`${task.title} returned to the awaiting platform.`)
}

export function removeService(task: Task): void {
  tide.removeTask(task.id)
  announce(`${task.title} removed.`)
}

export function scheduleAt(task: Task, start: number): void {
  tide.schedule(task.id, start)
  announce(`${task.title} on the board at ${clock24(start)}, until ${clock24(start + task.duration)}.`)
}
