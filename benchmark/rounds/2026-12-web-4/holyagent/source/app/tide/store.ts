"use client"

import { useReducer } from "react"

import { EXAMPLE_TASKS, type Task, type TaskKind } from "./data"

/**
 * The focus session. `startedAt` is the epoch time the current running stretch began, null while
 * paused; `accumulatedMs` holds the earlier stretches of this session.
 */
export interface Focus {
  readonly taskId: string
  readonly status: "running" | "paused"
  readonly startedAt: number | null
  readonly accumulatedMs: number
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly focus: Focus | null
  readonly nextId: number
}

export interface NewTask {
  readonly title: string
  readonly kind?: TaskKind
  readonly minutes: number
  readonly start?: number | null
  readonly note?: string
}

export type TaskEdit = Partial<Pick<Task, "title" | "kind" | "minutes" | "start" | "note">>

type Action =
  | { readonly type: "add"; readonly task: NewTask }
  | { readonly type: "edit"; readonly id: string; readonly edit: TaskEdit }
  | { readonly type: "remove"; readonly id: string; readonly now: number }
  | { readonly type: "toggleDone"; readonly id: string; readonly now: number }
  | { readonly type: "schedule"; readonly id: string; readonly start: number | null }
  | { readonly type: "start"; readonly id: string; readonly now: number }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "resume"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }

/** The milliseconds of the focus session so far, at `now`. */
export function sessionMs(focus: Focus, now: number): number {
  const running = focus.status === "running" && focus.startedAt !== null
  return focus.accumulatedMs + (running ? Math.max(0, now - (focus.startedAt ?? now)) : 0)
}

/** Ends the focus session, if any, adding its time to its task. */
function commitFocus(state: TideState, now: number): TideState {
  const { focus } = state
  if (focus === null) return state
  const spent = sessionMs(focus, now)
  return {
    ...state,
    focus: null,
    tasks: state.tasks.map((task) =>
      task.id === focus.taskId ? { ...task, focusedMs: task.focusedMs + spent } : task,
    ),
  }
}

function reducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add": {
      const id = `n${state.nextId}`
      const created: Task = {
        id,
        title: action.task.title.trim() || "Untitled task",
        kind: action.task.kind ?? "personal",
        minutes: clampMinutes(action.task.minutes),
        start: action.task.start ?? null,
        done: false,
        focusedMs: 0,
        note: action.task.note ?? "",
      }
      return { ...state, nextId: state.nextId + 1, tasks: [...state.tasks, created] }
    }
    case "edit": {
      const { edit } = action
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id
            ? {
                ...task,
                ...edit,
                title: edit.title === undefined ? task.title : edit.title.trim() || task.title,
                minutes: edit.minutes === undefined ? task.minutes : clampMinutes(edit.minutes),
              }
            : task,
        ),
      }
    }
    case "remove": {
      const settled = state.focus?.taskId === action.id ? commitFocus(state, action.now) : state
      return { ...settled, tasks: settled.tasks.filter((task) => task.id !== action.id) }
    }
    case "toggleDone": {
      const settled = state.focus?.taskId === action.id ? commitFocus(state, action.now) : state
      return {
        ...settled,
        tasks: settled.tasks.map((task) =>
          task.id === action.id ? { ...task, done: !task.done } : task,
        ),
      }
    }
    case "schedule":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, start: action.start } : task,
        ),
      }
    case "start": {
      if (state.focus?.taskId === action.id) {
        return reducer(state, { type: "resume", now: action.now })
      }
      const settled = commitFocus(state, action.now)
      return {
        ...settled,
        focus: { taskId: action.id, status: "running", startedAt: action.now, accumulatedMs: 0 },
        tasks: settled.tasks.map((task) =>
          task.id === action.id && task.done ? { ...task, done: false } : task,
        ),
      }
    }
    case "pause": {
      const { focus } = state
      if (focus === null || focus.status === "paused") return state
      return {
        ...state,
        focus: {
          ...focus,
          status: "paused",
          startedAt: null,
          accumulatedMs: sessionMs(focus, action.now),
        },
      }
    }
    case "resume": {
      const { focus } = state
      if (focus === null || focus.status === "running") return state
      return { ...state, focus: { ...focus, status: "running", startedAt: action.now } }
    }
    case "stop":
      return commitFocus(state, action.now)
  }
}

/** Estimates stay between 5 minutes and 8 hours, in whole minutes. */
export function clampMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 30
  return Math.min(480, Math.max(5, Math.round(minutes)))
}

export interface Tide {
  readonly tasks: readonly Task[]
  /** Tasks on today's timeline, earliest first. */
  readonly scheduled: readonly Task[]
  /** Tasks waiting to be scheduled, in the order they were added. */
  readonly unscheduled: readonly Task[]
  readonly focus: Focus | null
  /** The task the focus session is on, or null. */
  readonly focusTask: Task | null
  add: (task: NewTask) => string
  edit: (id: string, edit: TaskEdit) => void
  remove: (id: string) => void
  toggleDone: (id: string) => void
  /** Puts a task on the timeline at `start` (minutes after midnight), or takes it off with null. */
  schedule: (id: string, start: number | null) => void
  /** Starts focus on a task, ending any session on another task first. */
  startFocus: (id: string) => void
  pauseFocus: () => void
  resumeFocus: () => void
  /** Ends the session and adds its time to the task. */
  stopFocus: () => void
}

/**
 * Tide's in-memory state for one vision: today's tasks and the focus session, seeded with the
 * example content. Each vision calls it once at its top and passes the result down.
 */
export function useTide(): Tide {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    tasks: EXAMPLE_TASKS,
    focus: null,
    nextId: 1,
  }))
  const scheduled = state.tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const unscheduled = state.tasks.filter((task) => task.start === null)
  const focusTask = state.tasks.find((task) => task.id === state.focus?.taskId) ?? null
  return {
    tasks: state.tasks,
    scheduled,
    unscheduled,
    focus: state.focus,
    focusTask,
    add: (task) => {
      const id = `n${state.nextId}`
      dispatch({ type: "add", task })
      return id
    },
    edit: (id, edit) => dispatch({ type: "edit", id, edit }),
    remove: (id) => dispatch({ type: "remove", id, now: Date.now() }),
    toggleDone: (id) => dispatch({ type: "toggleDone", id, now: Date.now() }),
    schedule: (id, start) => dispatch({ type: "schedule", id, start }),
    startFocus: (id) => dispatch({ type: "start", id, now: Date.now() }),
    pauseFocus: () => dispatch({ type: "pause", now: Date.now() }),
    resumeFocus: () => dispatch({ type: "resume", now: Date.now() }),
    stopFocus: () => dispatch({ type: "stop", now: Date.now() }),
  }
}

/** Focus spent on a task at `now`, in milliseconds, the running session included. */
export function spentMs(task: Task, focus: Focus | null, now: number | null): number {
  if (focus === null || focus.taskId !== task.id) return task.focusedMs
  return task.focusedMs + sessionMs(focus, now ?? Date.now())
}

/** Focus still to go on a task at `now`, in milliseconds; never below zero. */
export function remainingMs(task: Task, focus: Focus | null, now: number | null): number {
  return Math.max(0, task.minutes * 60_000 - spentMs(task, focus, now))
}

/** The share of a task's estimate already focused, from 0 to 1. */
export function progress(task: Task, focus: Focus | null, now: number | null): number {
  return Math.min(1, spentMs(task, focus, now) / (task.minutes * 60_000))
}
