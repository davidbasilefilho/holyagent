"use client"

/**
 * Tide's shared in-memory state: today's tasks and the focus timer, with every action a vision
 * needs. Each vision calls `useTide()` once and gets its own copy, seeded from the examples.
 */

import { useCallback, useReducer, useRef, useState, useSyncExternalStore } from "react"

import { EXAMPLE_TASKS, clampStart, type Task, type TaskInput } from "./data"

export type TimerStatus = "idle" | "running" | "paused"

export interface TimerState {
  readonly status: TimerStatus
  /** The task the timer runs on; `null` while idle. */
  readonly taskId: string | null
  /** When the current running stretch began, as `Date.now()`; `null` unless running. */
  readonly runningSince: number | null
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
}

type Action =
  | { type: "add"; id: string; input: TaskInput; start: number | null }
  | { type: "update"; id: string; input: TaskInput }
  | { type: "toggleDone"; id: string }
  | { type: "remove"; id: string }
  | { type: "schedule"; id: string; start: number }
  | { type: "unschedule"; id: string }
  | { type: "start"; id: string; now: number }
  | { type: "pause"; now: number }
  | { type: "resume"; now: number }
  | { type: "stop"; now: number }

const IDLE: TimerState = { status: "idle", taskId: null, runningSince: null }

function bankRunning(state: TideState, now: number): readonly Task[] {
  const { timer } = state
  if (timer.status !== "running" || timer.runningSince === null || timer.taskId === null) {
    return state.tasks
  }
  const spent = Math.max(0, now - timer.runningSince)
  return state.tasks.map((task) =>
    task.id === timer.taskId ? { ...task, focusedMs: task.focusedMs + spent } : task,
  )
}

function reducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add": {
      const task: Task = {
        id: action.id,
        title: action.input.title.trim(),
        minutes: action.input.minutes,
        category: action.input.category,
        notes: action.input.notes?.trim() ?? "",
        done: false,
        start: action.start === null ? null : clampStart(action.start, action.input.minutes),
        focusedMs: 0,
      }
      return { ...state, tasks: [...state.tasks, task] }
    }
    case "update":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id
            ? {
                ...task,
                title: action.input.title.trim(),
                minutes: action.input.minutes,
                category: action.input.category,
                notes: action.input.notes?.trim() ?? task.notes,
                start: task.start === null ? null : clampStart(task.start, action.input.minutes),
              }
            : task,
        ),
      }
    case "toggleDone":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, done: !task.done } : task,
        ),
      }
    case "remove": {
      const timer = state.timer.taskId === action.id ? IDLE : state.timer
      return { tasks: state.tasks.filter((task) => task.id !== action.id), timer }
    }
    case "schedule":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, start: clampStart(action.start, task.minutes) } : task,
        ),
      }
    case "unschedule":
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === action.id ? { ...task, start: null } : task)),
      }
    case "start": {
      if (!state.tasks.some((task) => task.id === action.id)) return state
      const tasks = bankRunning(state, action.now)
      return { tasks, timer: { status: "running", taskId: action.id, runningSince: action.now } }
    }
    case "pause":
      if (state.timer.status !== "running") return state
      return {
        tasks: bankRunning(state, action.now),
        timer: { ...state.timer, status: "paused", runningSince: null },
      }
    case "resume":
      if (state.timer.status !== "paused") return state
      return { ...state, timer: { ...state.timer, status: "running", runningSince: action.now } }
    case "stop":
      if (state.timer.status === "idle") return state
      return { tasks: bankRunning(state, action.now), timer: IDLE }
  }
}

function initialState(): TideState {
  return { tasks: EXAMPLE_TASKS, timer: IDLE }
}

let nextId = 0

export interface Tide {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  /** The task the timer runs on, if any. */
  readonly activeTask: Task | null
  /** Adds a task, unscheduled unless `start` is given, and returns its id. */
  add: (input: TaskInput, start?: number | null) => string
  update: (id: string, input: TaskInput) => void
  toggleDone: (id: string) => void
  remove: (id: string) => void
  /** Places a task on the timeline; the start snaps to the slot grid and stays inside the day. */
  schedule: (id: string, start: number) => void
  unschedule: (id: string) => void
  /** Starts the timer on a task, banking any time running on another task first. */
  startTimer: (id: string) => void
  pauseTimer: () => void
  resumeTimer: () => void
  stopTimer: () => void
}

/** Today's tasks and focus timer, held in memory. */
export function useTide(): Tide {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)
  const activeTask = state.tasks.find((task) => task.id === state.timer.taskId) ?? null

  const add = useCallback((input: TaskInput, start: number | null = null) => {
    nextId += 1
    const id = `t-new-${nextId}`
    dispatch({ type: "add", id, input, start })
    return id
  }, [])

  return {
    tasks: state.tasks,
    timer: state.timer,
    activeTask,
    add,
    update: (id, input) => dispatch({ type: "update", id, input }),
    toggleDone: (id) => dispatch({ type: "toggleDone", id }),
    remove: (id) => dispatch({ type: "remove", id }),
    schedule: (id, start) => dispatch({ type: "schedule", id, start }),
    unschedule: (id) => dispatch({ type: "unschedule", id }),
    startTimer: (id) => dispatch({ type: "start", id, now: Date.now() }),
    pauseTimer: () => dispatch({ type: "pause", now: Date.now() }),
    resumeTimer: () => dispatch({ type: "resume", now: Date.now() }),
    stopTimer: () => dispatch({ type: "stop", now: Date.now() }),
  }
}

export interface FocusProgress {
  /** Focus time spent on the task so far, the running stretch included, in milliseconds. */
  readonly focusedMs: number
  /** Planned time left, in milliseconds; 0 once the plan is used up. */
  readonly remainingMs: number
  /** Time past the plan, in milliseconds; 0 until the plan is used up. */
  readonly overMs: number
  /** Share of the planned time used, from 0 to 1. */
  readonly fraction: number
}

/**
 * The live focus numbers for a task. Re-renders about four times a second while the timer runs
 * on it, and not at all otherwise.
 */
export function useFocusProgress(task: Task | null, timer: TimerState): FocusProgress {
  const running = task !== null && timer.status === "running" && timer.taskId === task.id
  const now = useTicker(running ? 250 : null)
  const live = running && timer.runningSince !== null && now !== null
  const focusedMs = (task?.focusedMs ?? 0) + (live ? Math.max(0, now - timer.runningSince!) : 0)
  const plannedMs = (task?.minutes ?? 0) * 60_000
  return {
    focusedMs,
    remainingMs: Math.max(0, plannedMs - focusedMs),
    overMs: Math.max(0, focusedMs - plannedMs),
    fraction: plannedMs === 0 ? 0 : Math.min(1, focusedMs / plannedMs),
  }
}

let tickNow = 0

/**
 * `Date.now()`, refreshed every `intervalMs` while it is a number; `null` on the server. While
 * `intervalMs` is `null` the value is stale and nothing re-renders.
 */
export function useTicker(intervalMs: number | null): number | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (intervalMs === null) return () => {}
      tickNow = Date.now()
      onChange()
      const id = window.setInterval(() => {
        tickNow = Date.now()
        onChange()
      }, intervalMs)
      return () => window.clearInterval(id)
    },
    [intervalMs],
  )
  return useSyncExternalStore(
    subscribe,
    () => tickNow,
    () => null,
  )
}

function subscribeMinute(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 15_000)
  return () => window.clearInterval(id)
}

function currentMinute(): number {
  const date = new Date()
  return date.getHours() * 60 + date.getMinutes()
}

/**
 * The current local time in minutes after midnight, for a "now" line on the timeline; `null`
 * while rendering on the server, so the static export never disagrees with the browser.
 */
export function useNowMinutes(): number | null {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => null)
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)")
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Whether the person asked for reduced motion; `false` on the server. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  )
}

/**
 * A polite screen reader announcement: render `message` in a visually hidden element with
 * `aria-live="polite"` and call `announce(text)` after a change the eye sees but the ear would
 * not, such as a drop on the timeline or a timer start.
 */
export function useAnnouncer(): { message: string; announce: (text: string) => void } {
  const [message, setMessage] = useState("")
  const flip = useRef(false)
  const announce = useCallback((text: string) => {
    // A trailing no-break space makes a repeat of the same text a new message.
    flip.current = !flip.current
    setMessage(flip.current ? text : `${text} `)
  }, [])
  return { message, announce }
}
