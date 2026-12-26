"use client"

/**
 * The in-memory state of Tide, shared by every vision: today's tasks, the focus timer and the past
 * week. One store lives per browser tab, so moving between visions keeps the same day.
 *
 * The store only exists in the browser. During the static prerender `useTide()` returns null, and
 * a vision renders its empty frame; the day appears on the first client render. That keeps the
 * example day anchored to the real present without any hydration mismatch.
 */

import { useSyncExternalStore } from "react"

import {
  DAY_MINUTES,
  MAX_DURATION,
  MIN_DURATION,
  QUARTER,
  buildWeek,
  seedTasks,
  weekTotals,
  type ReviewDay,
  type ReviewTotals,
  type Task,
} from "./data"

/** The focus timer. `startedAt` is the epoch time of the running session, or null while paused. */
export interface Timer {
  readonly taskId: string
  readonly startedAt: number | null
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly timer: Timer | null
  /** Local midnight of today, epoch milliseconds. */
  readonly dayStart: number
  readonly week: readonly ReviewDay[]
  readonly totals: ReviewTotals
}

// ---------------------------------------------------------------------------------------------
// The store

let state: TideState | null = null
let nextId = 100
let finishTimeout: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function midnight(time: number): number {
  const date = new Date(time)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function create(): TideState {
  const now = Date.now()
  const dayStart = midnight(now)
  const week = buildWeek(new Date(dayStart))
  return {
    tasks: seedTasks((now - dayStart) / 60_000),
    timer: null,
    dayStart,
    week,
    totals: weekTotals(week),
  }
}

function current(): TideState {
  state ??= create()
  return state
}

function set(next: TideState): void {
  state = next
  scheduleFinish()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getServerSnapshot(): null {
  return null
}

/** Stops the timer by itself when the running task has no time left. */
function scheduleFinish(): void {
  clearTimeout(finishTimeout)
  const timer = state?.timer
  if (!state || !timer || timer.startedAt === null) return
  const task = state.tasks.find((candidate) => candidate.id === timer.taskId)
  if (!task) return
  const left = task.duration * 60_000 - focusedMs(task, timer, Date.now())
  finishTimeout = setTimeout(() => tide.stopFocus(), Math.max(0, left))
}

// ---------------------------------------------------------------------------------------------
// Pure helpers

/** Rounds a minute of the day to the nearest quarter-hour within the day. */
export function snapStart(minutes: number, durationMinutes = 0): number {
  const snapped = Math.round(minutes / QUARTER) * QUARTER
  return Math.min(DAY_MINUTES - Math.max(durationMinutes, QUARTER), Math.max(0, snapped))
}

/** Rounds a duration to whole quarter-hours between the shortest and longest allowed. */
export function snapDuration(minutes: number): number {
  const snapped = Math.round(minutes / QUARTER) * QUARTER
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, snapped))
}

/** Focused time on a task in milliseconds, including the running session if it is this task's. */
export function focusedMs(task: Task, timer: Timer | null, now: number): number {
  const running =
    timer && timer.taskId === task.id && timer.startedAt !== null
      ? Math.max(0, now - timer.startedAt)
      : 0
  return Math.min(task.duration * 60_000, task.focusedMs + running)
}

/** Time left on a task in milliseconds, never below zero. */
export function remainingMs(task: Task, timer: Timer | null, now: number): number {
  return Math.max(0, task.duration * 60_000 - focusedMs(task, timer, now))
}

/** The share of a task already focused, from 0 to 1. */
export function focusedShare(task: Task, timer: Timer | null, now: number): number {
  return task.duration > 0 ? focusedMs(task, timer, now) / (task.duration * 60_000) : 0
}

/** Minutes since today's midnight for an epoch time. */
export function minuteOfDay(now: number, dayStart: number): number {
  return (now - dayStart) / 60_000
}

/** Whether a span overlaps any scheduled task other than `exceptId`. */
export function overlaps(
  tasks: readonly Task[],
  start: number,
  duration: number,
  exceptId?: string,
): boolean {
  return tasks.some(
    (task) =>
      task.id !== exceptId &&
      task.start !== null &&
      task.start < start + duration &&
      start < task.start + task.duration,
  )
}

/**
 * The free quarter-hour start nearest to `desired` where a task of `duration` fits without
 * overlapping another, or null if the day has no such gap.
 */
export function nearestFreeStart(
  tasks: readonly Task[],
  duration: number,
  desired: number,
  exceptId?: string,
): number | null {
  const origin = snapStart(desired, duration)
  for (let distance = 0; distance <= DAY_MINUTES; distance += QUARTER) {
    for (const candidate of distance === 0 ? [origin] : [origin + distance, origin - distance]) {
      if (candidate < 0 || candidate + duration > DAY_MINUTES) continue
      if (!overlaps(tasks, candidate, duration, exceptId)) return candidate
    }
  }
  return null
}

/** A task that has a time on the timeline. */
export type ScheduledTask = Task & { readonly start: number }

/** Today's scheduled tasks in time order. */
export function scheduledTasks(tasks: readonly Task[]): ScheduledTask[] {
  return tasks
    .filter((task): task is ScheduledTask => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
}

/** Tasks still waiting for a time, in the order they were added. */
export function unscheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => task.start === null)
}

// ---------------------------------------------------------------------------------------------
// Actions

function update(id: string, change: (task: Task) => Task): void {
  const now = current()
  set({ ...now, tasks: now.tasks.map((task) => (task.id === id ? change(task) : task)) })
}

/** Banks the running session into its task and returns the state with the timer paused. */
function bank(from: TideState, time: number): TideState {
  const timer = from.timer
  if (!timer || timer.startedAt === null) return from
  return {
    ...from,
    tasks: from.tasks.map((task) =>
      task.id === timer.taskId ? { ...task, focusedMs: focusedMs(task, timer, time) } : task,
    ),
    timer: { ...timer, startedAt: null },
  }
}

/** Everything a vision can do to the day. Each action applies at once and notifies every view. */
export const tide = {
  /** Adds a task, unscheduled unless a start is given. Returns its id. */
  addTask(input: { title: string; duration: number; start?: number | null }): string {
    const now = current()
    const id = `t${nextId++}`
    const duration = snapDuration(input.duration)
    const start =
      input.start === undefined || input.start === null ? null : snapStart(input.start, duration)
    const task: Task = {
      id,
      title: input.title.trim() || "Untitled task",
      duration,
      start,
      done: false,
      focusedMs: 0,
    }
    set({ ...now, tasks: [...now.tasks, task] })
    return id
  },

  /** Changes a task's title, duration or start. */
  editTask(id: string, patch: { title?: string; duration?: number; start?: number | null }): void {
    update(id, (task) => {
      const duration = patch.duration === undefined ? task.duration : snapDuration(patch.duration)
      const start =
        patch.start === undefined
          ? task.start === null
            ? null
            : snapStart(task.start, duration)
          : patch.start === null
            ? null
            : snapStart(patch.start, duration)
      return {
        ...task,
        title: patch.title === undefined ? task.title : patch.title.trim() || task.title,
        duration,
        start,
        focusedMs: Math.min(task.focusedMs, duration * 60_000),
      }
    })
  },

  /** Puts a task on the timeline at a start, snapped to a quarter-hour. */
  schedule(id: string, start: number): void {
    update(id, (task) => ({ ...task, start: snapStart(start, task.duration) }))
  },

  /** Takes a task off the timeline, back to the unscheduled list. Stops focus on it. */
  unschedule(id: string): void {
    const now = current()
    const banked = now.timer?.taskId === id ? { ...bank(now, Date.now()), timer: null } : now
    set({
      ...banked,
      tasks: banked.tasks.map((task) => (task.id === id ? { ...task, start: null } : task)),
    })
  },

  /** Marks a task done, or not done again. Completing the task in focus stops the timer. */
  setDone(id: string, done: boolean): void {
    const now = current()
    const banked = done && now.timer?.taskId === id ? { ...bank(now, Date.now()), timer: null } : now
    set({
      ...banked,
      tasks: banked.tasks.map((task) => (task.id === id ? { ...task, done } : task)),
    })
  },

  /** Deletes a task. Removing the task in focus stops the timer. */
  removeTask(id: string): void {
    const now = current()
    set({
      ...now,
      tasks: now.tasks.filter((task) => task.id !== id),
      timer: now.timer?.taskId === id ? null : now.timer,
    })
  },

  /**
   * Starts focus on a task, banking any session running on another. An unscheduled task is put
   * on the timeline at the present quarter-hour first, so focus always runs against the timeline.
   * A done task is reopened.
   */
  startFocus(id: string): void {
    const time = Date.now()
    const banked = bank(current(), time)
    const minute = Math.floor(minuteOfDay(time, banked.dayStart) / QUARTER) * QUARTER
    set({
      ...banked,
      tasks: banked.tasks.map((task) =>
        task.id === id
          ? {
              ...task,
              done: false,
              start: task.start ?? snapStart(minute, task.duration),
              focusedMs: task.focusedMs >= task.duration * 60_000 ? 0 : task.focusedMs,
            }
          : task,
      ),
      timer: { taskId: id, startedAt: time },
    })
  },

  /** Pauses the running session, keeping the task in focus. */
  pauseFocus(): void {
    set(bank(current(), Date.now()))
  },

  /** Resumes a paused session. */
  resumeFocus(): void {
    const now = current()
    if (!now.timer || now.timer.startedAt !== null) return
    set({ ...now, timer: { ...now.timer, startedAt: Date.now() } })
  },

  /** Stops focus altogether, banking the time spent. */
  stopFocus(): void {
    const now = current()
    if (!now.timer) return
    set({ ...bank(now, Date.now()), timer: null })
  },
} as const

export type TideActions = typeof tide

// ---------------------------------------------------------------------------------------------
// Hooks

/** The whole day, or null during the static prerender. */
export function useTide(): TideState | null {
  return useSyncExternalStore(subscribe, current, getServerSnapshot)
}

interface Clock {
  readonly subscribe: (listener: () => void) => () => void
  readonly read: () => number
}

const clocks = new Map<number, Clock>()

function makeClock(interval: number): Clock {
  let value = Date.now()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let repeat: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()
  const tick = () => {
    value = Date.now()
    for (const listener of listeners) listener()
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1) {
        value = Date.now()
        // Align the first tick to the wall clock, then keep the interval.
        timeout = setTimeout(
          () => {
            tick()
            repeat = setInterval(tick, interval)
          },
          interval - (Date.now() % interval),
        )
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          clearTimeout(timeout)
          clearInterval(repeat)
        }
      }
    },
    read: () => value,
  }
}

function clockFor(interval: number): Clock {
  let clock = clocks.get(interval)
  if (!clock) {
    clock = makeClock(interval)
    clocks.set(interval, clock)
  }
  return clock
}

/**
 * The present, epoch milliseconds, refreshed every `interval` milliseconds (aligned to the wall
 * clock, so a one-minute clock turns on the minute). Null during the static prerender.
 */
export function useNow(interval = 1000): number | null {
  const clock = clockFor(interval)
  return useSyncExternalStore(clock.subscribe, clock.read, getServerSnapshot)
}

/** Whether the visitor asked for reduced motion. False during the static prerender. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)")
      query.addEventListener("change", listener)
      return () => query.removeEventListener("change", listener)
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  )
}
