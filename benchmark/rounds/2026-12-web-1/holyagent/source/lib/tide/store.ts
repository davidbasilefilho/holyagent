"use client"

import { useReducer } from "react"

import { INITIAL_STATE } from "./data"
import { clampEstimate, clampStart, minutesOfDay, timerElapsedMs } from "./time"
import type { FocusSession, TagId, Task, TideState, Timer } from "./types"

/** Tide's in-memory state: today's tasks, the focus log and the timer. One instance per page. */

export interface NewTask {
  readonly title: string
  readonly tag: TagId
  readonly estimate: number
  readonly notes?: string
  /** Schedule it straight away at this minute, or leave it unscheduled. */
  readonly start?: number | null
}

export type TaskPatch = Partial<Pick<Task, "title" | "notes" | "tag" | "estimate" | "done">>

type Action =
  | { readonly type: "add"; readonly task: NewTask }
  | { readonly type: "update"; readonly id: string; readonly patch: TaskPatch }
  | { readonly type: "remove"; readonly id: string; readonly now: number }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "move"; readonly id: string; readonly delta: number }
  | { readonly type: "resize"; readonly id: string; readonly delta: number }
  | { readonly type: "start"; readonly id: string; readonly now: number }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "resume"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }

function mapTask(state: TideState, id: string, change: (task: Task) => Task): TideState {
  return { ...state, tasks: state.tasks.map((task) => (task.id === id ? change(task) : task)) }
}

/** Closes the live segment of a running timer into the focus log. */
function closeSegment(state: TideState, now: number): TideState {
  const { timer } = state
  if (!timer || timer.segmentStart === null) return state
  const length = now - timer.segmentStart
  if (length < 1000) {
    return {
      ...state,
      timer: { ...timer, segmentStart: null, elapsedMs: timer.elapsedMs + Math.max(0, length) },
    }
  }
  const session: FocusSession = {
    id: `s${state.nextId}`,
    taskId: timer.taskId,
    startMin: minutesOfDay(timer.segmentStart),
    endMin: minutesOfDay(now),
  }
  // A segment that crosses midnight is kept to today's part.
  const sessions =
    session.endMin >= session.startMin ? [...state.sessions, session] : state.sessions
  return {
    ...state,
    sessions,
    nextId: state.nextId + 1,
    timer: { ...timer, segmentStart: null, elapsedMs: timer.elapsedMs + length },
  }
}

/** Ends the timer run and adds its time to the task. */
function stopTimer(state: TideState, now: number): TideState {
  if (!state.timer) return state
  const closed = closeSegment(state, now)
  const { timer } = closed
  if (!timer) return closed
  const elapsed = timerElapsedMs(timer, now)
  return {
    ...mapTask(closed, timer.taskId, (task) => ({ ...task, focusedMs: task.focusedMs + elapsed })),
    timer: null,
  }
}

export function tideReducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add": {
      const estimate = clampEstimate(action.task.estimate)
      const start = action.task.start ?? null
      const task: Task = {
        id: `t${state.nextId}`,
        title: action.task.title.trim() || "Untitled task",
        notes: action.task.notes?.trim() ?? "",
        tag: action.task.tag,
        estimate,
        start: start === null ? null : clampStart(start, estimate),
        done: false,
        focusedMs: 0,
      }
      return { ...state, tasks: [...state.tasks, task], nextId: state.nextId + 1 }
    }
    case "update":
      return mapTask(state, action.id, (task) => {
        const estimate =
          action.patch.estimate === undefined ? task.estimate : clampEstimate(action.patch.estimate)
        const title =
          action.patch.title === undefined ? task.title : action.patch.title.trim() || task.title
        return {
          ...task,
          ...action.patch,
          title,
          estimate,
          start: task.start === null ? null : clampStart(task.start, estimate),
        }
      })
    case "remove": {
      const stopped = state.timer?.taskId === action.id ? stopTimer(state, action.now) : state
      return {
        ...stopped,
        tasks: stopped.tasks.filter((task) => task.id !== action.id),
        sessions: stopped.sessions.filter((session) => session.taskId !== action.id),
      }
    }
    case "schedule":
      return mapTask(state, action.id, (task) => ({
        ...task,
        start: clampStart(action.start, task.estimate),
      }))
    case "unschedule":
      return mapTask(state, action.id, (task) => ({ ...task, start: null }))
    case "move":
      return mapTask(state, action.id, (task) =>
        task.start === null
          ? task
          : { ...task, start: clampStart(task.start + action.delta, task.estimate) },
      )
    case "resize":
      return mapTask(state, action.id, (task) => {
        const estimate = clampEstimate(task.estimate + action.delta)
        return {
          ...task,
          estimate,
          start: task.start === null ? null : clampStart(task.start, estimate),
        }
      })
    case "start": {
      if (state.timer?.taskId === action.id) {
        return state.timer.status === "paused"
          ? tideReducer(state, { type: "resume", now: action.now })
          : state
      }
      const stopped = stopTimer(state, action.now)
      const timer: Timer = {
        taskId: action.id,
        status: "running",
        segmentStart: action.now,
        elapsedMs: 0,
      }
      return { ...stopped, timer }
    }
    case "pause": {
      if (state.timer?.status !== "running") return state
      const closed = closeSegment(state, action.now)
      return closed.timer ? { ...closed, timer: { ...closed.timer, status: "paused" } } : closed
    }
    case "resume":
      if (state.timer?.status !== "paused") return state
      return { ...state, timer: { ...state.timer, status: "running", segmentStart: action.now } }
    case "stop":
      return stopTimer(state, action.now)
  }
}

export interface TideActions {
  /** Adds a task and returns nothing; the new task is the last in `state.tasks`. */
  readonly addTask: (task: NewTask) => void
  readonly updateTask: (id: string, patch: TaskPatch) => void
  readonly toggleDone: (id: string) => void
  /** Removes a task and its focus log; stops the timer if it runs on it. */
  readonly removeTask: (id: string) => void
  /** Puts a task on the timeline at `start` (snapped to 15 minutes and kept inside the day). */
  readonly scheduleTask: (id: string, start: number) => void
  readonly unscheduleTask: (id: string) => void
  /** Moves a scheduled task by `delta` minutes (use `SNAP_MIN` for one step). */
  readonly moveTask: (id: string, delta: number) => void
  /** Changes a task's length by `delta` minutes. */
  readonly resizeTask: (id: string, delta: number) => void
  /** Starts focus on a task; stops a run on another task first, resumes a paused run on this one. */
  readonly startTimer: (id: string) => void
  readonly pauseTimer: () => void
  readonly resumeTimer: () => void
  /** Ends the run and adds its time to the task. */
  readonly stopTimer: () => void
}

/** The whole store for one vision. Call once near the top of the vision and pass things down. */
export function useTide(initial: TideState = INITIAL_STATE): {
  readonly state: TideState
  readonly actions: TideActions
} {
  const [state, dispatch] = useReducer(tideReducer, initial)
  const actions: TideActions = {
    addTask: (task) => dispatch({ type: "add", task }),
    updateTask: (id, patch) => dispatch({ type: "update", id, patch }),
    toggleDone: (id) => {
      const task = state.tasks.find((item) => item.id === id)
      if (task) dispatch({ type: "update", id, patch: { done: !task.done } })
    },
    removeTask: (id) => dispatch({ type: "remove", id, now: Date.now() }),
    scheduleTask: (id, start) => dispatch({ type: "schedule", id, start }),
    unscheduleTask: (id) => dispatch({ type: "unschedule", id }),
    moveTask: (id, delta) => dispatch({ type: "move", id, delta }),
    resizeTask: (id, delta) => dispatch({ type: "resize", id, delta }),
    startTimer: (id) => dispatch({ type: "start", id, now: Date.now() }),
    pauseTimer: () => dispatch({ type: "pause", now: Date.now() }),
    resumeTimer: () => dispatch({ type: "resume", now: Date.now() }),
    stopTimer: () => dispatch({ type: "stop", now: Date.now() }),
  }
  return { state, actions }
}
