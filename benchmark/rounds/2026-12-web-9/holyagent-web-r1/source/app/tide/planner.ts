"use client"

import { useEffect, useReducer, useRef } from "react"

import {
  type CategoryId,
  DAY_END,
  DAY_START,
  EXAMPLE_SESSIONS,
  EXAMPLE_TASKS,
  type Session,
  SLOT,
  type Task,
} from "./data"
import { clockTime, duration, readClock, span, useClock } from "./time"

/** The planner every vision runs on: tasks, focus sessions and the messages about them. */

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

export interface Notice {
  readonly id: number
  readonly text: string
  readonly undo: boolean
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The task the timer is on, running or paused. */
  readonly activeId: string | null
  readonly selectedId: string | null
  readonly notice: Notice | null
  readonly removed: { readonly task: Task; readonly sessions: ReadonlyArray<Session> } | null
}

type Action =
  | { readonly type: "add"; readonly id: string; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft; readonly at: number }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "toggle"; readonly id: string; readonly at: number }
  | { readonly type: "remove"; readonly id: string; readonly at: number }
  | { readonly type: "undo" }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "start"; readonly id: string; readonly at: number }
  | { readonly type: "pause"; readonly at: number }
  | { readonly type: "stop"; readonly at: number }
  | { readonly type: "timeUp"; readonly id: string; readonly at: number }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "say"; readonly text: string }
  | { readonly type: "hush"; readonly id: number }

/** The scheduled task that would overlap a stretch of the day, if any. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) =>
  tasks.find(
    (task) =>
      task.id !== exceptId &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

export const inDay = (start: number, minutes: number) =>
  start >= DAY_START && start + minutes <= DAY_END

export const isFree = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) => inDay(start, minutes) && conflictAt(tasks, start, minutes, exceptId) === undefined

/** Every start of the day a task of this length fits at. */
export const freeStarts = (tasks: ReadonlyArray<Task>, minutes: number, exceptId?: string) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + minutes <= DAY_END; start += SLOT)
    if (isFree(tasks, start, minutes, exceptId)) starts.push(start)
  return starts
}

/** The free start closest to the wanted one, or null when the day has no room left. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  wanted: number,
  minutes: number,
  exceptId?: string,
) =>
  freeStarts(tasks, minutes, exceptId).reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best,
    null,
  )

/** The first free start from the present on, else the closest one before it. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  nowSeconds: number,
  minutes: number,
  exceptId?: string,
) => {
  const from = Math.floor(nowSeconds / 60 / SLOT) * SLOT
  const starts = freeStarts(tasks, minutes, exceptId)
  return starts.find((start) => start >= from) ?? starts.at(-1) ?? null
}

export const focusedSeconds = (sessions: ReadonlyArray<Session>, taskId: string, now: number) =>
  sessions.reduce(
    (sum, session) =>
      session.taskId === taskId ? sum + Math.max(0, (session.to ?? now) - session.from) : sum,
    0,
  )

const closeSessions = (sessions: ReadonlyArray<Session>, at: number) =>
  sessions.map((session) => (session.to === null ? { ...session, to: at } : session))

const isRunning = (sessions: ReadonlyArray<Session>) =>
  sessions.some((session) => session.to === null)

const say = (state: State, text: string, undo = false): Notice => ({
  id: (state.notice?.id ?? 0) + 1,
  text,
  undo,
})

const patch = (state: State, id: string, change: Partial<Task>) =>
  state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task))

const reduce = (state: State, action: Action): State => {
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  switch (action.type) {
    case "add": {
      const { draft, id } = action
      const where =
        draft.start === null ? "It is waiting" : `It starts at ${clockTime(draft.start)}`
      return {
        ...state,
        tasks: [...state.tasks, { ...draft, id, done: false }],
        selectedId: id,
        notice: say(state, `Added ${draft.title}. ${where}.`),
      }
    }
    case "edit":
      return {
        ...state,
        tasks: patch(state, action.id, action.draft),
        notice: say(state, `Saved ${action.draft.title}.`),
      }
    case "schedule": {
      const task = find(action.id)
      if (task === undefined) return state
      if (!isFree(state.tasks, action.start, task.minutes, task.id)) return state
      return {
        ...state,
        tasks: patch(state, task.id, { start: action.start }),
        selectedId: task.id,
        notice: say(state, `${task.title} is set for ${span(action.start, task.minutes)}.`),
      }
    }
    case "unschedule": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return state
      return {
        ...state,
        tasks: patch(state, task.id, { start: null }),
        notice: say(state, `${task.title} is waiting again.`),
      }
    }
    case "toggle": {
      const task = find(action.id)
      if (task === undefined) return state
      const stops = !task.done && state.activeId === task.id
      return {
        ...state,
        tasks: patch(state, task.id, { done: !task.done }),
        sessions: stops ? closeSessions(state.sessions, action.at) : state.sessions,
        activeId: stops ? null : state.activeId,
        notice: say(state, task.done ? `${task.title} is open again.` : `${task.title} is done.`),
      }
    }
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      const sessions =
        state.activeId === task.id ? closeSessions(state.sessions, action.at) : state.sessions
      return {
        ...state,
        tasks: state.tasks.filter((other) => other.id !== task.id),
        sessions: sessions.filter((session) => session.taskId !== task.id),
        activeId: state.activeId === task.id ? null : state.activeId,
        selectedId: state.selectedId === task.id ? null : state.selectedId,
        removed: { task, sessions: sessions.filter((session) => session.taskId === task.id) },
        notice: say(state, `Removed ${task.title}.`, true),
      }
    }
    case "undo": {
      if (state.removed === null) return state
      const { task, sessions } = state.removed
      const fits = task.start === null || isFree(state.tasks, task.start, task.minutes, task.id)
      return {
        ...state,
        tasks: [...state.tasks, fits ? task : { ...task, start: null }],
        sessions: [...state.sessions, ...sessions],
        selectedId: task.id,
        removed: null,
        notice: say(state, `Brought back ${task.title}.`),
      }
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "start": {
      const task = find(action.id)
      if (task === undefined || task.done) return state
      const place =
        task.start === null ? firstFree(state.tasks, action.at, task.minutes) : task.start
      const placed = task.start === null && place !== null
      return {
        ...state,
        tasks: patch(state, task.id, { start: place }),
        sessions: [
          ...closeSessions(state.sessions, action.at),
          { taskId: task.id, from: action.at, to: null },
        ],
        activeId: task.id,
        selectedId: task.id,
        notice: say(
          state,
          placed
            ? `Focusing on ${task.title}, set for ${clockTime(place)}.`
            : `Focusing on ${task.title}.`,
        ),
      }
    }
    case "pause":
      return {
        ...state,
        sessions: closeSessions(state.sessions, action.at),
        notice: say(state, "Focus paused."),
      }
    case "stop":
      return {
        ...state,
        sessions: closeSessions(state.sessions, action.at),
        activeId: null,
        notice: say(state, "Focus stopped. The time so far is kept."),
      }
    case "timeUp": {
      const task = find(action.id)
      if (task === undefined || !isRunning(state.sessions)) return state
      // A page that slept past the end still counts only the time the plan had.
      const past = focusedSeconds(state.sessions, task.id, action.at) - task.minutes * 60
      return {
        ...state,
        sessions: closeSessions(state.sessions, action.at - Math.max(0, past)),
        notice: say(state, `Time is up for ${task.title}. Mark it done or add 15 min.`),
      }
    }
    case "extend": {
      const task = find(action.id)
      if (task === undefined) return state
      const minutes = task.minutes + SLOT
      if (task.start !== null && !isFree(state.tasks, task.start, minutes, task.id)) {
        const next = conflictAt(state.tasks, task.start, minutes, task.id)
        return {
          ...state,
          notice: say(
            state,
            next === undefined
              ? "The day ends there, so there is no room for 15 min more."
              : `No room for 15 min more: ${next.title} starts at ${clockTime(next.start ?? 0)}.`,
          ),
        }
      }
      return {
        ...state,
        tasks: patch(state, task.id, { minutes }),
        notice: say(state, `${task.title} now takes ${duration(minutes)}.`),
      }
    }
    case "say":
      return { ...state, notice: say(state, action.text) }
    case "hush":
      return state.notice?.id === action.id ? { ...state, notice: null } : state
  }
}

const INITIAL: State = {
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  activeId: null,
  selectedId: "guide",
  notice: null,
  removed: null,
}

const NOTICE_MS = 5000
const UNDO_MS = 9000

export const usePlanner = () => {
  const now = useClock()
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const added = useRef(0)
  const { tasks, sessions, activeId, selectedId, notice } = state

  const focused = (id: string) => focusedSeconds(sessions, id, now)
  const active = tasks.find((task) => task.id === activeId)
  const running = active !== undefined && isRunning(sessions)
  const over = running && focused(active.id) >= active.minutes * 60

  useEffect(() => {
    if (!over || activeId === null) return
    dispatch({ type: "timeUp", id: activeId, at: readClock() })
    // The pause button is gone now; whoever had the focus on it goes on from what replaced it.
    if (document.activeElement === document.body) focusSoon("[data-timer-main]", true)
  }, [over, activeId])

  useEffect(() => {
    if (notice === null) return
    const timeout = setTimeout(
      () => dispatch({ type: "hush", id: notice.id }),
      notice.undo ? UNDO_MS : NOTICE_MS,
    )
    return () => clearTimeout(timeout)
  }, [notice])

  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))

  return {
    now,
    tasks,
    sessions,
    notice,
    removedId: state.removed?.task.id,
    scheduled,
    /** Unscheduled tasks, with the finished ones last. */
    waiting: tasks
      .filter((task) => task.start === null)
      .toSorted((a, b) => Number(a.done) - Number(b.done)),
    active,
    selected: tasks.find((task) => task.id === selectedId),
    running,
    focused,
    /** Seconds of the plan that are left. */
    remaining: (task: Task) => Math.max(0, task.minutes * 60 - focused(task.id)),
    /** The share of the plan that is focused, 0 to 1. */
    share: (task: Task) => Math.min(1, focused(task.id) / (task.minutes * 60)),
    totals: {
      planned: scheduled.reduce((sum, task) => sum + task.minutes, 0),
      focused: Math.floor(tasks.reduce((sum, task) => sum + focused(task.id), 0) / 60),
      done: tasks.filter((task) => task.done).length,
      tasks: tasks.length,
    },
    add: (draft: Draft) => {
      added.current += 1
      const id = `added-${added.current}`
      dispatch({ type: "add", id, draft })
      return id
    },
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft, at: readClock() }),
    schedule: (id: string, start: number) => dispatch({ type: "schedule", id, start }),
    unschedule: (id: string) => dispatch({ type: "unschedule", id }),
    toggle: (id: string) => dispatch({ type: "toggle", id, at: readClock() }),
    remove: (id: string) => dispatch({ type: "remove", id, at: readClock() }),
    undo: () => dispatch({ type: "undo" }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    start: (id: string) => dispatch({ type: "start", id, at: readClock() }),
    pause: () => dispatch({ type: "pause", at: readClock() }),
    stop: () => dispatch({ type: "stop", at: readClock() }),
    extend: (id: string) => dispatch({ type: "extend", id }),
    say: (text: string) => dispatch({ type: "say", text }),
  }
}

export type Planner = ReturnType<typeof usePlanner>

const inSight = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) => element.getClientRects().length > 0,
  )

/**
 * Moves the keyboard to an element once the change that shows it has rendered. When it belongs to
 * a view that is not open and the focus would be lost, the tab of the open view takes it.
 */
export const focusSoon = (selector: string, preventScroll = false) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const lost = document.activeElement === document.body
      const found = inSight(selector) ?? (lost ? inSight('nav [aria-current="page"]') : undefined)
      found?.focus({ preventScroll })
    }),
  )
}
