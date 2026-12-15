"use client"

import { createContext, use, useReducer, type ReactNode } from "react"

import { SEED_TASKS } from "./data"
import { minuteOfDay } from "./time"
import type { FocusRun, FocusState, Task, TaskDraft, TideState } from "./types"

type Action =
  | { type: "add"; task: Task }
  | { type: "update"; id: string; patch: Partial<Omit<Task, "id">> }
  | { type: "remove"; id: string; now: number }
  | { type: "restore"; task: Task; index: number }
  | { type: "toggleDone"; id: string; now: number }
  | { type: "schedule"; id: string; start: number | null }
  | { type: "focusStart"; id: string; now: number }
  | { type: "focusPause"; now: number }
  | { type: "focusResume"; now: number }
  | { type: "focusStop"; now: number }

function initialState(): TideState {
  return { tasks: SEED_TASKS, focus: null, runs: [] }
}

/** The state with the current run of the timer closed: its time banked and the run recorded. */
function closeRun(state: TideState, now: number): TideState {
  const focus = state.focus
  if (focus === null || focus.runStartedAt === null) return state
  const runMs = Math.max(0, now - focus.runStartedAt)
  const run: FocusRun = { taskId: focus.taskId, from: minuteOfDay(focus.runStartedAt), to: minuteOfDay(now) }
  return {
    ...state,
    focus: { ...focus, status: "paused", bankedMs: focus.bankedMs + runMs, runStartedAt: null },
    runs: runMs >= 1000 && run.to > run.from ? [...state.runs, run] : state.runs,
  }
}

/** The state with the timer stopped: its session's time banked on the task. */
function stopFocus(state: TideState, now: number): TideState {
  if (state.focus === null) return state
  const closed = closeRun(state, now)
  const focus = closed.focus
  if (focus === null) return closed
  return {
    ...closed,
    focus: null,
    tasks: closed.tasks.map((task) =>
      task.id === focus.taskId ? { ...task, focusedMs: task.focusedMs + focus.bankedMs } : task,
    ),
  }
}

function reducer(state: TideState, action: Action): TideState {
  switch (action.type) {
    case "add":
      return { ...state, tasks: [...state.tasks, action.task] }
    case "update":
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === action.id ? { ...task, ...action.patch } : task)),
      }
    case "remove": {
      const base = state.focus?.taskId === action.id ? stopFocus(state, action.now) : state
      return { ...base, tasks: base.tasks.filter((task) => task.id !== action.id) }
    }
    case "restore": {
      if (state.tasks.some((task) => task.id === action.task.id)) return state
      const tasks = [...state.tasks]
      tasks.splice(Math.min(action.index, tasks.length), 0, action.task)
      return { ...state, tasks }
    }
    case "toggleDone": {
      const task = state.tasks.find((entry) => entry.id === action.id)
      if (task === undefined) return state
      const base = !task.done && state.focus?.taskId === action.id ? stopFocus(state, action.now) : state
      return {
        ...base,
        tasks: base.tasks.map((entry) => (entry.id === action.id ? { ...entry, done: !entry.done } : entry)),
      }
    }
    case "schedule":
      return {
        ...state,
        tasks: state.tasks.map((task) => (task.id === action.id ? { ...task, start: action.start } : task)),
      }
    case "focusStart": {
      if (state.focus?.taskId === action.id) {
        return state.focus.status === "paused" ? reducer(state, { type: "focusResume", now: action.now }) : state
      }
      const base = stopFocus(state, action.now)
      const focus: FocusState = { taskId: action.id, status: "running", bankedMs: 0, runStartedAt: action.now }
      return {
        ...base,
        focus,
        tasks: base.tasks.map((task) => (task.id === action.id && task.done ? { ...task, done: false } : task)),
      }
    }
    case "focusPause":
      return closeRun(state, action.now)
    case "focusResume":
      if (state.focus === null || state.focus.status === "running") return state
      return { ...state, focus: { ...state.focus, status: "running", runStartedAt: action.now } }
    case "focusStop":
      return stopFocus(state, action.now)
  }
}

let idCounter = 0
function newId(): string {
  idCounter += 1
  return `t-new-${Date.now().toString(36)}-${idCounter}`
}

export interface TideActions {
  /** Adds a task and returns its id. */
  add(draft: TaskDraft): string
  update(id: string, patch: Partial<Omit<Task, "id">>): void
  /** Removes a task, stopping the timer if it runs on it, and returns what `restore` needs to undo it. */
  remove(id: string): { task: Task; index: number } | null
  restore(task: Task, index: number): void
  toggleDone(id: string): void
  /** Puts a task on the timeline at a start minute, or takes it off with `null`. */
  schedule(id: string, start: number | null): void
  /** Starts the timer on a task (or resumes it if it is paused on that task), stopping any other session. */
  focusStart(id: string): void
  focusPause(): void
  focusResume(): void
  focusStop(): void
}

export interface Tide {
  readonly state: TideState
  readonly actions: TideActions
}

/** Tide's state for one page, with the example content as its start. */
export function useTideStore(): Tide {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)

  const actions: TideActions = {
    add(draft) {
      const id = newId()
      dispatch({
        type: "add",
        task: {
          id,
          title: draft.title.trim() || "Untitled task",
          note: draft.note ?? "",
          category: draft.category ?? "focus",
          duration: draft.duration ?? 30,
          start: draft.start ?? null,
          done: false,
          focusedMs: 0,
        },
      })
      return id
    },
    update(id, patch) {
      dispatch({ type: "update", id, patch })
    },
    remove(id) {
      const index = state.tasks.findIndex((task) => task.id === id)
      const task = state.tasks[index]
      if (task === undefined) return null
      dispatch({ type: "remove", id, now: Date.now() })
      return { task, index }
    },
    restore(task, index) {
      dispatch({ type: "restore", task, index })
    },
    toggleDone(id) {
      dispatch({ type: "toggleDone", id, now: Date.now() })
    },
    schedule(id, start) {
      dispatch({ type: "schedule", id, start })
    },
    focusStart(id) {
      dispatch({ type: "focusStart", id, now: Date.now() })
    },
    focusPause() {
      dispatch({ type: "focusPause", now: Date.now() })
    },
    focusResume() {
      dispatch({ type: "focusResume", now: Date.now() })
    },
    focusStop() {
      dispatch({ type: "focusStop", now: Date.now() })
    },
  }

  return { state, actions }
}

const TideContext = createContext<Tide | null>(null)

/** Gives the tree below one page's Tide state. Each vision mounts its own. */
export function TideProvider({ children }: { readonly children: ReactNode }) {
  const tide = useTideStore()
  return <TideContext value={tide}>{children}</TideContext>
}

/** The Tide state of the nearest {@link TideProvider}. */
export function useTide(): Tide {
  const tide = use(TideContext)
  if (tide === null) throw new Error("useTide must be used inside a TideProvider")
  return tide
}

// ---------------------------------------------------------------------------------------------------------
// Selectors.

/** Tasks on the timeline, by start time. */
export function scheduledTasks(tasks: readonly Task[]): (Task & { readonly start: number })[] {
  return tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
}

/** Tasks waiting to be scheduled, in the order they were added. */
export function unscheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => task.start === null)
}

/** Focus time of the timer's current session so far, in ms; 0 when the timer is off. */
export function sessionElapsedMs(focus: FocusState | null, now: number | null): number {
  if (focus === null) return 0
  const running = focus.runStartedAt !== null && now !== null ? Math.max(0, now - focus.runStartedAt) : 0
  return focus.bankedMs + running
}

/** All focus time on a task, banked and live, in ms. */
export function taskFocusedMs(task: Task, focus: FocusState | null, now: number | null): number {
  return task.focusedMs + (focus?.taskId === task.id ? sessionElapsedMs(focus, now) : 0)
}

/** Planned time left on a task, in ms; negative once focus has run past the plan. */
export function taskRemainingMs(task: Task, focus: FocusState | null, now: number | null): number {
  return task.duration * 60_000 - taskFocusedMs(task, focus, now)
}

/** Share of the planned time already focused, from 0 to 1. */
export function taskProgress(task: Task, focus: FocusState | null, now: number | null): number {
  if (task.duration <= 0) return 0
  return Math.min(1, Math.max(0, taskFocusedMs(task, focus, now) / (task.duration * 60_000)))
}

/** The run of the timer in progress as a span of the timeline, or `null` when it is not running. */
export function liveRun(focus: FocusState | null, now: number | null): FocusRun | null {
  if (focus === null || focus.runStartedAt === null || now === null) return null
  return { taskId: focus.taskId, from: minuteOfDay(focus.runStartedAt), to: minuteOfDay(now) }
}

/** Every run of the timer today, finished and live, to draw on the timeline. */
export function allRuns(state: TideState, now: number | null): FocusRun[] {
  const live = liveRun(state.focus, now)
  return live === null ? [...state.runs] : [...state.runs, live]
}

/** Totals of today, for summaries. */
export function todayTotals(state: TideState, now: number | null) {
  const scheduled = scheduledTasks(state.tasks)
  const plannedMinutes = scheduled.reduce((sum, task) => sum + task.duration, 0)
  const focusedMs = state.tasks.reduce((sum, task) => sum + taskFocusedMs(task, state.focus, now), 0)
  return {
    plannedMinutes,
    focusedMinutes: focusedMs / 60_000,
    tasksDone: state.tasks.filter((task) => task.done).length,
    tasksTotal: state.tasks.length,
  }
}
