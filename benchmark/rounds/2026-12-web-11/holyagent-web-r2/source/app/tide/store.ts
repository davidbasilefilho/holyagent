// The planner's state and every change to it, as one pure reducer the five visions share.

import {
  type CategoryId,
  DAY_END,
  DAY_START,
  exampleSessions,
  exampleTasks,
  type Opening,
  type Session,
  STEP,
  type Task,
} from "./data"
import { clock, length, span, spokenSpan } from "./time"

export type TimerStatus = "idle" | "running" | "paused"

/** A short message on the page, with a way back when the change can be undone. */
export interface Notice {
  readonly id: number
  readonly text: string
  readonly undo: boolean
}

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

export interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The time of day, in seconds after midnight. */
  readonly now: number
  /** The task the timer holds while it runs or is paused. */
  readonly timerId: string | null
  readonly status: TimerStatus
  readonly selectedId: string | null
  readonly notice: Notice | null
  /** What a screen reader hears after a change that is visible in itself. */
  readonly spoken: string
  readonly undoTasks: ReadonlyArray<Task> | null
  readonly serial: number
}

export type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "toggle"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "unplace"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "say"; readonly text: string }
  | { readonly type: "notify"; readonly text: string }
  | { readonly type: "dismiss" }

export const openingState = (opening: Opening): State => ({
  tasks: exampleTasks(opening.now),
  sessions: exampleSessions(opening.now),
  now: opening.now,
  timerId: null,
  status: "idle",
  selectedId: "t3",
  notice: null,
  spoken: "",
  undoTasks: null,
  serial: 100,
})

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

/** Keeps a task of this length inside the planner's day. */
export const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, start))

/** The scheduled task that already holds part of this span, if any. */
export const blockerOf = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

const fits = (tasks: ReadonlyArray<Task>, id: string | null, start: number, minutes: number) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  blockerOf(tasks, id, start, minutes) === undefined

/** The free start closest to `start`, or null when no gap of the day is long enough. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
): number | null => {
  const origin = clampStart(start, minutes)
  for (let distance = 0; distance <= DAY_END - DAY_START; distance += STEP) {
    if (fits(tasks, id, origin + distance, minutes)) return origin + distance
    if (fits(tasks, id, origin - distance, minutes)) return origin - distance
  }
  return null
}

/** The next free start from `from` on in one direction, or null at the edge of the day. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  from: number,
  minutes: number,
  direction: 1 | -1,
): number | null => {
  for (
    let start = from;
    start >= DAY_START && start + minutes <= DAY_END;
    start += direction * STEP
  )
    if (fits(tasks, id, start, minutes)) return start
  return null
}

/** Where a task lands when nobody says when: the first gap from now on, else any gap. */
export const firstFree = (state: State, id: string | null, minutes: number) => {
  const now = Math.ceil(state.now / 60 / STEP) * STEP
  return nextFree(state.tasks, id, now, minutes, 1) ?? nearestFree(state.tasks, id, now, minutes)
}

const note = (state: State, text: string, undo = false): Pick<State, "notice" | "serial"> => ({
  notice: { id: state.serial, text, undo },
  serial: state.serial + 1,
})

const patch = (state: State, id: string, change: Partial<Task>) =>
  state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task))

const idle = { timerId: null, status: "idle" } as const

const tick = (state: State, seconds: number): State => {
  const now = Math.min(DAY_END * 60 - 1, state.now + seconds)
  const task = state.tasks.find(({ id }) => id === state.timerId)
  if (state.status !== "running" || task === undefined) return { ...state, now }
  const focused = task.focused + seconds
  const planned = task.minutes * 60
  const over = task.focused < planned && focused >= planned
  return {
    ...state,
    now,
    tasks: patch(state, task.id, { focused }),
    sessions: state.sessions.map((session, index) =>
      index === state.sessions.length - 1 ? { ...session, to: now } : session,
    ),
    ...(over
      ? note(state, `The planned time for “${task.title}” is up. The timer keeps counting.`)
      : {}),
  }
}

const start = (state: State, id: string): State => {
  const task = state.tasks.find((item) => item.id === id)
  if (task === undefined || (state.status === "running" && state.timerId === id)) return state
  const place = task.start ?? firstFree(state, id, task.minutes)
  const landed = task.start === null && place !== null
  return {
    ...state,
    tasks: patch(state, id, { start: place, done: false }),
    sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
    timerId: id,
    status: "running",
    selectedId: id,
    spoken: `Focus started on ${task.title}.`,
    ...(landed && place !== null
      ? note(state, `“${task.title}” is now on the day at ${clock(place)}`)
      : {}),
  }
}

export const reduce = (state: State, action: Action): State => {
  const target = "id" in action ? state.tasks.find((task) => task.id === action.id) : undefined
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "select":
      return { ...state, selectedId: action.id }
    case "add": {
      const id = `n${state.serial}`
      const { draft } = action
      return {
        ...state,
        tasks: [...state.tasks, { ...draft, id, done: false, focused: 0 }],
        selectedId: id,
        ...note(
          state,
          draft.start === null
            ? `Added “${draft.title}”`
            : `Added “${draft.title}” at ${clock(draft.start)}`,
        ),
      }
    }
    case "edit":
      return {
        ...state,
        tasks: patch(state, action.id, action.draft),
        ...note(state, `Saved “${action.draft.title}”`),
      }
    case "toggle": {
      if (target === undefined) return state
      const finishing = !target.done
      return {
        ...state,
        tasks: patch(state, target.id, { done: finishing }),
        ...(finishing && state.timerId === target.id ? idle : {}),
        spoken: finishing ? `${target.title} is done.` : `${target.title} is open again.`,
      }
    }
    case "remove": {
      if (target === undefined) return state
      return {
        ...state,
        undoTasks: state.tasks,
        tasks: state.tasks.filter((task) => task.id !== target.id),
        selectedId: state.selectedId === target.id ? null : state.selectedId,
        ...(state.timerId === target.id ? idle : {}),
        ...note(state, `Removed “${target.title}”`, true),
      }
    }
    case "undo": {
      if (state.undoTasks === null) return state
      const kept = new Set(state.tasks.map((task) => task.id))
      const restored = state.undoTasks.find((task) => !kept.has(task.id))
      if (restored === undefined) return { ...state, notice: null, undoTasks: null }
      // The gap may have been taken since: then the task comes back to the waiting list.
      const free =
        restored.start !== null &&
        blockerOf(state.tasks, restored.id, restored.start, restored.minutes) === undefined
      return {
        ...state,
        tasks: [...state.tasks, free ? restored : { ...restored, start: null }],
        selectedId: restored.id,
        notice: null,
        undoTasks: null,
        spoken: `${restored.title} is back.`,
      }
    }
    case "place": {
      if (target === undefined) return state
      const moved = target.start !== null
      return {
        ...state,
        tasks: patch(state, target.id, { start: action.start }),
        selectedId: target.id,
        spoken: `${target.title} ${moved ? "moved to" : "scheduled for"} ${spokenSpan(action.start, target.minutes)}.`,
      }
    }
    case "unplace":
      if (target === undefined || target.start === null) return state
      return {
        ...state,
        tasks: patch(state, target.id, { start: null }),
        ...(state.timerId === target.id ? idle : {}),
        spoken: `${target.title} is waiting again.`,
      }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.status === "running"
        ? { ...state, status: "paused", spoken: "Focus paused." }
        : state
    case "stop": {
      const task = state.tasks.find(({ id }) => id === state.timerId)
      if (task === undefined) return state
      return {
        ...state,
        ...idle,
        selectedId: task.id,
        ...note(
          state,
          task.focused < 60
            ? `Stopped “${task.title}”`
            : `Stopped “${task.title}” with ${length(Math.floor(task.focused / 60))} focused`,
        ),
      }
    }
    case "say":
      return { ...state, spoken: action.text }
    case "notify":
      return { ...state, ...note(state, action.text) }
    case "dismiss":
      return { ...state, notice: null }
  }
}

export interface DayTotals {
  /** Minutes planned and focused, and tasks done, over everything scheduled today. */
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

export const dayTotals = (tasks: ReadonlyArray<Task>): DayTotals => {
  const scheduled = tasks.filter((task) => task.start !== null)
  return {
    planned: scheduled.reduce((sum, task) => sum + task.minutes, 0),
    focused: tasks.reduce((sum, task) => sum + task.focused, 0) / 60,
    done: scheduled.filter((task) => task.done).length,
    count: scheduled.length,
  }
}

/** The task a scheduled start would collide with, in words. */
export const blockedText = (task: Task) =>
  `Taken by “${task.title}”${task.start === null ? "" : `, ${span(task.start, task.minutes)}`}`
