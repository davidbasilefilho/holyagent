import { useEffect, useEffectEvent, useReducer, useState } from "react"

import {
  type Category,
  DAY_END,
  OPENING_TIME,
  type Session,
  SESSIONS,
  STEP,
  type Task,
  TASKS,
} from "./data"
import { nearestFree, nextFree } from "./time"

/** What the add and edit forms hand over. */
export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

interface Planner {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** Seconds after midnight. */
  readonly now: number
  /** The task the timer is on, running or paused; null when it is stopped. */
  readonly timer: { readonly id: string; readonly running: boolean } | null
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "add"; readonly id: string; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "done"; readonly id: string; readonly done: boolean }
  | { readonly type: "place"; readonly id: string; readonly start: number | null }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }

const change = (tasks: ReadonlyArray<Task>, id: string, patch: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...patch } : task))

/** The start a task gets when it asks for `wanted`: the nearest free one, or none in a full day. */
const settle = (tasks: ReadonlyArray<Task>, id: string, minutes: number, wanted: number | null) =>
  wanted === null ? null : nearestFree(tasks, { id, minutes }, wanted)

const without = (timer: Planner["timer"], id: string) => (timer?.id === id ? null : timer)

const tick = (state: Planner, seconds: number): Planner => {
  const now = Math.min(DAY_END * 60, state.now + seconds)
  const passed = now - state.now
  const { timer } = state
  if (passed === 0) return state
  if (timer === null || !timer.running) return { ...state, now }
  return {
    ...state,
    now,
    tasks: state.tasks.map((task) =>
      task.id === timer.id ? { ...task, focused: task.focused + passed } : task,
    ),
    sessions: state.sessions.map((session, index) =>
      index === state.sessions.length - 1 ? { ...session, to: now } : session,
    ),
  }
}

const start = (state: Planner, id: string): Planner => {
  const task = state.tasks.find((entry) => entry.id === id)
  if (task === undefined || (state.timer?.id === id && state.timer.running)) return state
  // A waiting task is set on the day before it runs, so its time has somewhere to show.
  const wanted = Math.floor(state.now / 60 / STEP) * STEP
  const slot = { id, minutes: task.minutes }
  return {
    ...state,
    tasks: change(state.tasks, id, {
      done: false,
      start: task.start ?? nextFree(state.tasks, slot, wanted),
    }),
    timer: { id, running: true },
    sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
  }
}

const reduce = (state: Planner, action: Action): Planner => {
  const { tasks } = state
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "add": {
      const { draft, id } = action
      const code = Math.max(0, ...tasks.map((task) => task.code)) + 1
      const place = settle(tasks, id, draft.minutes, draft.start)
      return {
        ...state,
        tasks: [...tasks, { ...draft, id, code, start: place, done: false, focused: 0 }],
      }
    }
    case "edit": {
      const { draft, id } = action
      const place = settle(tasks, id, draft.minutes, draft.start)
      return { ...state, tasks: change(tasks, id, { ...draft, start: place }) }
    }
    case "remove":
      return {
        ...state,
        tasks: tasks.filter((task) => task.id !== action.id),
        timer: without(state.timer, action.id),
      }
    case "restore": {
      const { task } = action
      const place = settle(tasks, task.id, task.minutes, task.start)
      return {
        ...state,
        tasks: [...tasks, { ...task, start: place }].toSorted((a, b) => a.code - b.code),
      }
    }
    case "done":
      return {
        ...state,
        tasks: change(tasks, action.id, { done: action.done }),
        timer: action.done ? without(state.timer, action.id) : state.timer,
      }
    case "place":
      return {
        ...state,
        tasks: change(tasks, action.id, { start: action.start }),
        timer: action.start === null ? without(state.timer, action.id) : state.timer,
      }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.timer === null ? state : { ...state, timer: { ...state.timer, running: false } }
    case "stop":
      return { ...state, timer: null }
  }
}

const OPENING: Planner = { tasks: TASKS, sessions: SESSIONS, now: OPENING_TIME, timer: null }

/** How much faster the example day runs with the fast clock on, to see a whole task pass. */
export const FAST = 60

/**
 * The state of the day and its clock. `onTick` hears of every step of the clock with the seconds
 * it is about to add, so a caller can notice a task running out.
 */
export const usePlanner = (
  onTick: (state: Planner, seconds: number, dispatch: (action: Action) => void) => void,
) => {
  const [state, dispatch] = useReducer(reduce, OPENING)
  const [fast, setFast] = useState(false)

  const step = useEffectEvent((seconds: number) => {
    onTick(state, seconds, dispatch)
    dispatch({ type: "tick", seconds })
  })

  useEffect(() => {
    // Whole seconds since the clock was set, so the count never drifts or skips.
    const origin = performance.now()
    const rate = fast ? FAST : 1
    let counted = 0
    const timer = setInterval(
      () => {
        const total = Math.floor(((performance.now() - origin) / 1000) * rate)
        if (total === counted) return
        step(total - counted)
        counted = total
      },
      fast ? 100 : 200,
    )
    return () => clearInterval(timer)
  }, [fast])

  return { ...state, dispatch, fast, setFast }
}
