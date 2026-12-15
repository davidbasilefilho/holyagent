"use client"

/**
 * Tide's in-memory state: today's tasks, the focus timer and the focus sessions logged
 * today. Each vision calls `useTide()` once and renders from what it returns; the state
 * starts from the shared example content and lives as long as the page.
 */

import { useReducer } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  EXAMPLE_SESSIONS,
  EXAMPLE_TASKS,
  SNAP_MIN,
  type FocusSession,
  type Task,
  type TaskTag,
} from "./data"
import { minuteOfDay, placeStart } from "./time"

/** The focus timer. A run may span several stretches separated by pauses. */
export type Timer =
  | { readonly status: "idle" }
  | {
      readonly status: "running"
      readonly taskId: string
      /** When the current stretch started (epoch milliseconds). */
      readonly stretchStartedAt: number
      /** Seconds focused in earlier stretches of this run. */
      readonly runSec: number
    }
  | { readonly status: "paused"; readonly taskId: string; readonly runSec: number }

export interface TideState {
  readonly tasks: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: Timer
  readonly nextId: number
}

/** What a new task needs; the rest has defaults. */
export interface NewTask {
  readonly title: string
  readonly durationMin?: number
  readonly tag?: TaskTag
  readonly notes?: string
  readonly start?: number | null
}

/** The fields of a task an edit may change. */
export type TaskPatch = Partial<Pick<Task, "title" | "notes" | "tag" | "durationMin" | "start">>

type Action =
  | { readonly type: "add"; readonly id: string; readonly task: NewTask }
  | { readonly type: "update"; readonly id: string; readonly patch: TaskPatch }
  | { readonly type: "toggleDone"; readonly id: string; readonly at: number }
  | { readonly type: "remove"; readonly id: string; readonly at: number }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "start"; readonly id: string; readonly at: number }
  | { readonly type: "pause"; readonly at: number }
  | { readonly type: "resume"; readonly at: number }
  | { readonly type: "stop"; readonly at: number }

/** Counts tasks added in this page, so each new task gets a unique id. */
let newTaskCount = 0

const INITIAL_STATE: TideState = {
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  timer: { status: "idle" },
  nextId: 1,
}

function stretchSec(startedAt: number, at: number): number {
  return Math.max(0, (at - startedAt) / 1000)
}

/** Ends the running stretch, if any: logs it as a session and credits the task. */
function closeStretch(state: TideState, at: number): TideState {
  const { timer } = state
  if (timer.status !== "running") return state
  const seconds = stretchSec(timer.stretchStartedAt, at)
  const sessions =
    seconds >= 1
      ? [
          ...state.sessions,
          {
            id: `s-${state.nextId}`,
            taskId: timer.taskId,
            startMin: minuteOfDay(timer.stretchStartedAt),
            durationSec: seconds,
          },
        ]
      : state.sessions
  return {
    ...state,
    nextId: state.nextId + 1,
    sessions,
    tasks: state.tasks.map((task) =>
      task.id === timer.taskId ? { ...task, focusedSec: task.focusedSec + seconds } : task,
    ),
    timer: { status: "paused", taskId: timer.taskId, runSec: timer.runSec + seconds },
  }
}

function stopTimer(state: TideState, at: number): TideState {
  return { ...closeStretch(state, at), timer: { status: "idle" } }
}

function timerTaskId(timer: Timer): string | null {
  return timer.status === "idle" ? null : timer.taskId
}

export function tideReducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add": {
      const durationMin = Math.max(5, action.task.durationMin ?? 30)
      const start =
        action.task.start === undefined || action.task.start === null
          ? null
          : placeStart(action.task.start, durationMin)
      const task: Task = {
        id: action.id,
        title: action.task.title.trim() || "Untitled task",
        notes: action.task.notes?.trim() ?? "",
        tag: action.task.tag ?? "deep",
        durationMin,
        start,
        done: false,
        focusedSec: 0,
      }
      return { ...state, nextId: state.nextId + 1, tasks: [...state.tasks, task] }
    }
    case "update": {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.id) return task
          const next = { ...task, ...action.patch }
          const title = next.title.trim() || task.title
          const durationMin = Math.max(5, next.durationMin)
          const start = next.start === null ? null : placeStart(next.start, durationMin)
          return { ...next, title, durationMin, start }
        }),
      }
    }
    case "toggleDone": {
      const task = state.tasks.find((candidate) => candidate.id === action.id)
      if (task === undefined) return state
      const base =
        !task.done && timerTaskId(state.timer) === action.id ? stopTimer(state, action.at) : state
      return {
        ...base,
        tasks: base.tasks.map((candidate) =>
          candidate.id === action.id ? { ...candidate, done: !candidate.done } : candidate,
        ),
      }
    }
    case "remove": {
      const base = timerTaskId(state.timer) === action.id ? stopTimer(state, action.at) : state
      return {
        ...base,
        tasks: base.tasks.filter((task) => task.id !== action.id),
        sessions: base.sessions.filter((session) => session.taskId !== action.id),
      }
    }
    case "schedule": {
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id
            ? { ...task, start: placeStart(action.start, task.durationMin) }
            : task,
        ),
      }
    }
    case "unschedule": {
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === action.id ? { ...task, start: null } : task)),
      }
    }
    case "start": {
      const target = state.tasks.find((task) => task.id === action.id)
      if (target === undefined) return state
      if (state.timer.status === "running" && state.timer.taskId === action.id) return state
      const base = stopTimer(state, action.at)
      const nowMin = minuteOfDay(action.at)
      return {
        ...base,
        tasks: base.tasks.map((task) => {
          if (task.id !== action.id) return task
          // Starting focus on an unscheduled task puts it on the timeline at the current time.
          const start =
            task.start ?? placeStart(Math.floor(nowMin / SNAP_MIN) * SNAP_MIN, task.durationMin)
          return { ...task, start, done: false }
        }),
        timer: { status: "running", taskId: action.id, stretchStartedAt: action.at, runSec: 0 },
      }
    }
    case "pause": {
      return closeStretch(state, action.at)
    }
    case "resume": {
      const { timer } = state
      if (timer.status !== "paused") return state
      return {
        ...state,
        timer: {
          status: "running",
          taskId: timer.taskId,
          stretchStartedAt: action.at,
          runSec: timer.runSec,
        },
      }
    }
    case "stop": {
      return stopTimer(state, action.at)
    }
  }
}

/** Everything a vision needs: the state, derived lists and the actions. */
export interface Tide {
  readonly tasks: readonly Task[]
  /** Scheduled tasks, earliest first. */
  readonly scheduled: readonly Task[]
  /** Unscheduled tasks, in the order they were added. */
  readonly unscheduled: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: Timer
  /** The task the timer is on, running or paused, or null. */
  readonly activeTask: Task | null
  /** Adds a task and returns its id. */
  readonly addTask: (task: NewTask) => string
  readonly updateTask: (id: string, patch: TaskPatch) => void
  readonly toggleDone: (id: string) => void
  readonly removeTask: (id: string) => void
  /** Puts a task on the timeline; the start snaps to the grid and stays in the day. */
  readonly schedule: (id: string, start: number) => void
  readonly unschedule: (id: string) => void
  /** Starts focus on a task, ending any other run first. */
  readonly startFocus: (id: string) => void
  readonly pauseFocus: () => void
  readonly resumeFocus: () => void
  readonly stopFocus: () => void
}

export function useTide(): Tide {
  const [state, dispatch] = useReducer(tideReducer, INITIAL_STATE)
  const scheduled = state.tasks
    .filter((task) => task.start !== null)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const unscheduled = state.tasks.filter((task) => task.start === null)
  const activeId = timerTaskId(state.timer)
  const activeTask =
    activeId === null ? null : (state.tasks.find((task) => task.id === activeId) ?? null)
  return {
    tasks: state.tasks,
    scheduled,
    unscheduled,
    sessions: state.sessions,
    timer: state.timer,
    activeTask,
    addTask: (task) => {
      newTaskCount += 1
      const id = `t-new-${newTaskCount}`
      dispatch({ type: "add", id, task })
      return id
    },
    updateTask: (id, patch) => dispatch({ type: "update", id, patch }),
    toggleDone: (id) => dispatch({ type: "toggleDone", id, at: Date.now() }),
    removeTask: (id) => dispatch({ type: "remove", id, at: Date.now() }),
    schedule: (id, start) => dispatch({ type: "schedule", id, start }),
    unschedule: (id) => dispatch({ type: "unschedule", id }),
    startFocus: (id) => dispatch({ type: "start", id, at: Date.now() }),
    pauseFocus: () => dispatch({ type: "pause", at: Date.now() }),
    resumeFocus: () => dispatch({ type: "resume", at: Date.now() }),
    stopFocus: () => dispatch({ type: "stop", at: Date.now() }),
  }
}

// ---------------------------------------------------------------------------
// Derived values for the timer. Pass `now` from `useNow()`; it is null before hydration.
// ---------------------------------------------------------------------------

/** Seconds focused in the current run of the timer, pauses excluded. */
export function timerRunSec(timer: Timer, now: number | null): number {
  if (timer.status === "idle") return 0
  if (timer.status === "paused" || now === null) return timer.runSec
  return timer.runSec + stretchSec(timer.stretchStartedAt, now)
}

/** Seconds focused on a task so far, the running stretch included. */
export function taskFocusedSec(task: Task, timer: Timer, now: number | null): number {
  if (timer.status === "running" && timer.taskId === task.id && now !== null) {
    return task.focusedSec + stretchSec(timer.stretchStartedAt, now)
  }
  return task.focusedSec
}

/** Seconds left of a task's planned time; negative once it runs over. */
export function taskRemainingSec(task: Task, timer: Timer, now: number | null): number {
  return task.durationMin * 60 - taskFocusedSec(task, timer, now)
}

/** Share of a task's planned time already focused, from 0 to 1. */
export function taskProgress(task: Task, timer: Timer, now: number | null): number {
  if (task.durationMin <= 0) return 0
  return Math.min(1, taskFocusedSec(task, timer, now) / (task.durationMin * 60))
}

/** The running stretch as a span on the timeline, or null when the timer is not running. */
export function liveStretch(
  timer: Timer,
  now: number | null,
): { readonly taskId: string; readonly startMin: number; readonly endMin: number } | null {
  if (timer.status !== "running" || now === null) return null
  return {
    taskId: timer.taskId,
    startMin: minuteOfDay(timer.stretchStartedAt),
    endMin: minuteOfDay(now),
  }
}

// ---------------------------------------------------------------------------
// Timeline layout
// ---------------------------------------------------------------------------

/** A scheduled task with the lane it takes among the tasks it overlaps. */
export interface LaidOutTask {
  readonly task: Task
  readonly start: number
  readonly end: number
  /** Zero-based lane within its overlap group. */
  readonly lane: number
  /** How many lanes its overlap group needs. */
  readonly lanes: number
}

/** Places overlapping tasks side by side: each overlap group gets as many lanes as it needs. */
export function layoutLanes(tasks: readonly Task[]): LaidOutTask[] {
  const sorted = tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .sort((a, b) => a.start - b.start || b.durationMin - a.durationMin)
  const result: LaidOutTask[] = []
  let group: { task: Task; start: number; end: number; lane: number }[] = []
  let groupEnd = -Infinity
  const flush = () => {
    const lanes = group.reduce((max, item) => Math.max(max, item.lane + 1), 1)
    for (const item of group) result.push({ ...item, lanes })
    group = []
  }
  for (const task of sorted) {
    const start = task.start
    const end = start + task.durationMin
    if (start >= groupEnd) {
      flush()
      groupEnd = -Infinity
    }
    const laneEnds: number[] = []
    for (const item of group) laneEnds[item.lane] = Math.max(laneEnds[item.lane] ?? 0, item.end)
    let lane = 0
    while ((laneEnds[lane] ?? -Infinity) > start) lane += 1
    group.push({ task, start, end, lane })
    groupEnd = Math.max(groupEnd, end)
  }
  flush()
  return result
}

export { DAY_END_MIN, DAY_START_MIN }
