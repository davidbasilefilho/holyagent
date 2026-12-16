"use client"

import { useReducer } from "react"

import {
  type FocusSession,
  MINUTES_IN_DAY,
  SEED_SESSIONS,
  SEED_TASKS,
  type TagId,
  type Task,
} from "./data"
import { minuteOfDay } from "./time"

/* ------------------------------------------------------------------------------------------------
 * State
 * ---------------------------------------------------------------------------------------------- */

export type TimerStatus = "idle" | "running" | "paused"

export interface TimerState {
  readonly status: TimerStatus
  /** The task the timer runs on, or `null` while idle. */
  readonly taskId: string | null
  /** Epoch ms when the current running stretch began, or `null` while paused or idle. */
  readonly segmentStart: number | null
  /** Milliseconds banked in this session before the current running stretch. */
  readonly bankedMs: number
  /** Where this session began on today's timeline, in minutes since midnight. */
  readonly sessionStartMin: number | null
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: TimerState
}

const IDLE: TimerState = {
  status: "idle",
  taskId: null,
  segmentStart: null,
  bankedMs: 0,
  sessionStartMin: null,
}

export const INITIAL_STATE: TideState = { tasks: SEED_TASKS, sessions: SEED_SESSIONS, timer: IDLE }

/** What a new or edited task is made of. */
export interface TaskDraft {
  readonly title: string
  readonly notes: string
  readonly tag: TagId
  readonly duration: number
  /** Leave out to keep it unscheduled (new task) or where it is (edit). */
  readonly start?: number | null
}

type Action =
  | { type: "add"; id: string; draft: TaskDraft }
  | { type: "restore"; task: Task; index: number }
  | { type: "update"; id: string; draft: Partial<TaskDraft> }
  | { type: "toggleDone"; id: string; now: number }
  | { type: "remove"; id: string; now: number }
  | { type: "schedule"; id: string; start: number | null }
  | { type: "timerStart"; id: string; now: number }
  | { type: "timerPause"; now: number }
  | { type: "timerResume"; now: number }
  | { type: "timerStop"; now: number }

/* ------------------------------------------------------------------------------------------------
 * Reducer
 * ---------------------------------------------------------------------------------------------- */

const clampStart = (start: number, duration: number) =>
  Math.min(Math.max(Math.round(start), 0), MINUTES_IN_DAY - duration)

function runningMs(timer: TimerState, now: number): number {
  if (timer.status === "running" && timer.segmentStart !== null) {
    return timer.bankedMs + Math.max(0, now - timer.segmentStart)
  }
  return timer.bankedMs
}

let sessionCounter = 0

/** Ends the session that is open, banking its time on the task and logging it on the timeline. */
function closeSession(state: TideState, now: number): TideState {
  const { timer } = state
  if (timer.status === "idle" || timer.taskId === null) return state
  const ms = runningMs(timer, now)
  const seconds = Math.round(ms / 1000)
  const taskId = timer.taskId
  const tasks = state.tasks.map((task) =>
    task.id === taskId ? { ...task, focusedSec: task.focusedSec + seconds } : task,
  )
  sessionCounter += 1
  const sessions =
    seconds >= 1 && timer.sessionStartMin !== null
      ? [
          ...state.sessions,
          {
            id: `s-live-${sessionCounter}-${now.toString(36)}`,
            taskId,
            startMin: timer.sessionStartMin,
            seconds,
          },
        ]
      : state.sessions
  return { tasks, sessions, timer: IDLE }
}

function reducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add": {
      const { draft } = action
      const task: Task = {
        id: action.id,
        title: draft.title.trim() || "Untitled task",
        notes: draft.notes.trim(),
        tag: draft.tag,
        duration: draft.duration,
        start: draft.start == null ? null : clampStart(draft.start, draft.duration),
        done: false,
        focusedSec: 0,
      }
      return { ...state, tasks: [...state.tasks, task] }
    }
    case "restore": {
      if (state.tasks.some((task) => task.id === action.task.id)) return state
      const tasks = [...state.tasks]
      tasks.splice(Math.min(action.index, tasks.length), 0, action.task)
      return { ...state, tasks }
    }
    case "update": {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.id) return task
          const duration = action.draft.duration ?? task.duration
          const start = action.draft.start === undefined ? task.start : action.draft.start
          return {
            ...task,
            title: action.draft.title === undefined ? task.title : action.draft.title.trim() || task.title,
            notes: action.draft.notes === undefined ? task.notes : action.draft.notes.trim(),
            tag: action.draft.tag ?? task.tag,
            duration,
            start: start === null ? null : clampStart(start, duration),
          }
        }),
      }
    }
    case "toggleDone": {
      const target = state.tasks.find((task) => task.id === action.id)
      if (!target) return state
      // Completing the task the timer runs on ends the session first, so its time counts.
      const base =
        !target.done && state.timer.taskId === action.id ? closeSession(state, action.now) : state
      return {
        ...base,
        tasks: base.tasks.map((task) => (task.id === action.id ? { ...task, done: !task.done } : task)),
      }
    }
    case "remove": {
      const base = state.timer.taskId === action.id ? closeSession(state, action.now) : state
      return { ...base, tasks: base.tasks.filter((task) => task.id !== action.id) }
    }
    case "schedule": {
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id
            ? { ...task, start: action.start === null ? null : clampStart(action.start, task.duration) }
            : task,
        ),
      }
    }
    case "timerStart": {
      const closed = closeSession(state, action.now)
      const nowMin = minuteOfDay(action.now)
      const tasks = closed.tasks.map((task) => {
        if (task.id !== action.id) return task
        // A task you start focusing on lands on the timeline at the current time.
        const start = task.start ?? clampStart(Math.floor(nowMin / 5) * 5, task.duration)
        return { ...task, start, done: false }
      })
      return {
        ...closed,
        tasks,
        timer: {
          status: "running",
          taskId: action.id,
          segmentStart: action.now,
          bankedMs: 0,
          sessionStartMin: nowMin,
        },
      }
    }
    case "timerPause": {
      if (state.timer.status !== "running") return state
      return {
        ...state,
        timer: {
          ...state.timer,
          status: "paused",
          bankedMs: runningMs(state.timer, action.now),
          segmentStart: null,
        },
      }
    }
    case "timerResume": {
      if (state.timer.status !== "paused") return state
      return { ...state, timer: { ...state.timer, status: "running", segmentStart: action.now } }
    }
    case "timerStop": {
      return closeSession(state, action.now)
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * The hook every vision uses
 * ---------------------------------------------------------------------------------------------- */

let idCounter = 0
const newId = () => {
  idCounter += 1
  return `task-${idCounter}-${Date.now().toString(36)}`
}

export interface TideActions {
  /** Adds a task and returns its id. */
  add: (draft: TaskDraft) => string
  update: (id: string, draft: Partial<TaskDraft>) => void
  toggleDone: (id: string) => void
  /** Removes a task and returns what is needed to undo it, or `null` if there was no such task. */
  remove: (id: string) => { task: Task; index: number } | null
  /** Puts a removed task back where it was. */
  restore: (removed: { task: Task; index: number }) => void
  /** Places a task on the timeline at `start` (minutes since midnight), or `null` to unschedule it. */
  schedule: (id: string, start: number | null) => void
  startTimer: (id: string) => void
  pauseTimer: () => void
  resumeTimer: () => void
  stopTimer: () => void
}

/**
 * Tide's in-memory state for one vision: the tasks, today's focus sessions and the focus timer,
 * seeded with the shared example content.
 */
export function useTide(): readonly [TideState, TideActions] {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE)

  const actions: TideActions = {
    add: (draft) => {
      const id = newId()
      dispatch({ type: "add", id, draft })
      return id
    },
    update: (id, draft) => dispatch({ type: "update", id, draft }),
    toggleDone: (id) => dispatch({ type: "toggleDone", id, now: Date.now() }),
    remove: (id) => {
      const index = state.tasks.findIndex((task) => task.id === id)
      const task = state.tasks[index]
      dispatch({ type: "remove", id, now: Date.now() })
      return task ? { task, index } : null
    },
    restore: ({ task, index }) => dispatch({ type: "restore", task, index }),
    schedule: (id, start) => dispatch({ type: "schedule", id, start }),
    startTimer: (id) => dispatch({ type: "timerStart", id, now: Date.now() }),
    pauseTimer: () => dispatch({ type: "timerPause", now: Date.now() }),
    resumeTimer: () => dispatch({ type: "timerResume", now: Date.now() }),
    stopTimer: () => dispatch({ type: "timerStop", now: Date.now() }),
  }

  return [state, actions] as const
}

/* ------------------------------------------------------------------------------------------------
 * Selectors
 * ---------------------------------------------------------------------------------------------- */

/** Total focus on a task in ms, counting the session that is open. `now` may be `null` before hydration. */
export function focusedMs(task: Task, timer: TimerState, now: number | null): number {
  const banked = task.focusedSec * 1000
  if (timer.taskId !== task.id) return banked
  return banked + runningMs(timer, now ?? timer.segmentStart ?? 0)
}

/** Planned time left on a task in ms. Negative once the task runs over. */
export function remainingMs(task: Task, timer: TimerState, now: number | null): number {
  return task.duration * 60_000 - focusedMs(task, timer, now)
}

/** Length of the session that is open, in ms (0 when idle). */
export function sessionMs(timer: TimerState, now: number | null): number {
  if (timer.status === "idle") return 0
  return runningMs(timer, now ?? timer.segmentStart ?? 0)
}

export function scheduledTasks(state: TideState): Task[] {
  return state.tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
}

export function unscheduledTasks(state: TideState): Task[] {
  return state.tasks.filter((task) => task.start === null)
}

export function findTask(state: TideState, id: string | null): Task | undefined {
  return id === null ? undefined : state.tasks.find((task) => task.id === id)
}

/** Today's figures so far, in the shape of a review day, for comparing today with last week. */
export function todaySummary(state: TideState, now: number | null) {
  const scheduled = state.tasks.filter((task) => task.start !== null)
  const focusedSec =
    state.sessions.reduce((sum, session) => sum + session.seconds, 0) +
    Math.round(sessionMs(state.timer, now) / 1000)
  return {
    plannedMin: scheduled.reduce((sum, task) => sum + task.duration, 0),
    focusedMin: Math.round(focusedSec / 60),
    tasksPlanned: scheduled.length,
    tasksDone: state.tasks.filter((task) => task.done).length,
    sessions: state.sessions.length + (state.timer.status === "idle" ? 0 : 1),
  }
}

/** The first free slot of `duration` minutes at or after `from`, on the snap grid. */
export function nextFreeSlot(tasks: readonly Task[], duration: number, from: number, step = 15): number {
  const busy = tasks
    .filter((task): task is Task & { start: number } => task.start !== null && !task.done)
    .map((task) => [task.start, task.start + task.duration] as const)
  let candidate = Math.ceil(from / step) * step
  while (candidate + duration <= MINUTES_IN_DAY) {
    const end = candidate + duration
    const clash = busy.find(([start, stop]) => candidate < stop && end > start)
    if (!clash) return candidate
    candidate = Math.ceil(clash[1] / step) * step
  }
  return Math.max(0, MINUTES_IN_DAY - duration)
}
