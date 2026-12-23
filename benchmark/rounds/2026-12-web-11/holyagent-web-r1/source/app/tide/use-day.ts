"use client"

import { useEffect, useReducer } from "react"

import { EXAMPLE_SESSIONS, EXAMPLE_TASKS, NOW_SECONDS } from "./data"
import {
  agenda,
  clock,
  conflict,
  DAY_END,
  type Draft,
  firstFit,
  length,
  progress,
  remaining,
  type Session,
  span,
  STEP,
  taken,
  type Task,
} from "./model"

/** A task that was removed, with its place in the list and its sessions, so it can come back. */
interface Removed {
  readonly task: Task
  readonly index: number
  readonly sessions: ReadonlyArray<Session>
}

/** Something that just happened, in words, with what to bring back when it can be undone. */
export interface Notice {
  readonly id: number
  readonly text: string
  readonly undo?: Removed
}

type TimerStatus = "running" | "paused" | "up"

interface Timer {
  readonly taskId: string
  readonly status: TimerStatus
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The clock, in seconds of the day. */
  readonly now: number
  /** Whether the clock runs sixty times faster, a minute each second. */
  readonly fast: boolean
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly notice: Notice
  /** How many tasks were added, for their ids. */
  readonly added: number
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "fast"; readonly on: boolean }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "update"; readonly id: string; readonly draft: Draft }
  | { readonly type: "toggle"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "stop" }
  | { readonly type: "extend" }
  | { readonly type: "say"; readonly text: string }

const say = (state: State, text: string, undo?: Notice["undo"]): State => ({
  ...state,
  notice: { id: state.notice.id + 1, text, ...(undo === undefined ? {} : { undo }) },
})

const patch = (state: State, id: string, change: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

/** Moves the clock on, and the focus with it while the timer runs. */
const tick = (state: State, seconds: number): State => {
  const now = Math.min(DAY_END * 60, state.now + seconds)
  const passed = now - state.now
  if (passed <= 0) return state
  const moved = { ...state, now }
  if (state.timer?.status !== "running") return moved
  const { taskId } = state.timer
  const task = state.tasks.find(({ id }) => id === taskId)
  if (task === undefined) return { ...moved, timer: null }
  const spent = Math.min(passed, remaining(task))
  const last = state.sessions.at(-1)
  const sessions =
    last?.taskId === taskId && Math.abs(last.end - state.now) < 1
      ? [...state.sessions.slice(0, -1), { ...last, end: last.end + spent }]
      : [...state.sessions, { taskId, start: state.now, end: state.now + spent }]
  const next = { ...patch(moved, taskId, { focused: task.focused + spent }), sessions }
  return remaining(task) - spent > 0
    ? next
    : say({ ...next, timer: { taskId, status: "up" } }, `Time is up on ${task.title}.`)
}

const reduce = (state: State, action: Action): State => {
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "fast":
      return { ...state, fast: action.on }
    case "add": {
      const id = `added-${state.added + 1}`
      const task: Task = { ...action.draft, id, focused: 0, done: false }
      const where =
        task.start === null ? "Added to the waiting tasks" : `Scheduled at ${clock(task.start)}`
      return say(
        { ...state, tasks: [...state.tasks, task], added: state.added + 1, selectedId: id },
        `${where}: ${task.title}.`,
      )
    }
    case "update":
      return say(patch(state, action.id, action.draft), `Saved ${action.draft.title}.`)
    case "toggle": {
      const task = find(action.id)
      if (task === undefined) return state
      const next = patch(state, action.id, { done: !task.done })
      return say(
        !task.done && state.timer?.taskId === action.id ? { ...next, timer: null } : next,
        task.done ? `Reopened ${task.title}.` : `Done: ${task.title}.`,
      )
    }
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      return say(
        {
          ...state,
          tasks: state.tasks.filter(({ id }) => id !== action.id),
          sessions: state.sessions.filter(({ taskId }) => taskId !== action.id),
          timer: state.timer?.taskId === action.id ? null : state.timer,
          selectedId: state.selectedId === action.id ? null : state.selectedId,
        },
        `Removed ${task.title}.`,
        {
          task,
          index: state.tasks.indexOf(task),
          sessions: state.sessions.filter(({ taskId }) => taskId === task.id),
        },
      )
    }
    case "undo": {
      const { undo } = state.notice
      if (undo === undefined) return state
      const { task, index } = undo
      // Its old slot may have been filled in the meantime, and then it waits instead.
      const free =
        task.start !== null && conflict(state.tasks, task.start, task.minutes) === undefined
      return say(
        {
          ...state,
          tasks: state.tasks.toSpliced(index, 0, free ? task : { ...task, start: null }),
          sessions: [...undo.sessions, ...state.sessions],
          selectedId: task.id,
        },
        `Brought back ${task.title}.`,
      )
    }
    case "schedule": {
      const task = find(action.id)
      if (task === undefined) return state
      const other = conflict(state.tasks, action.start, task.minutes, task.id)
      if (other !== undefined)
        return say(state, `No room at ${clock(action.start)}. ${taken(other)}`)
      return say(
        { ...patch(state, task.id, { start: action.start }), selectedId: task.id },
        `${task.title} is set for ${span(action.start, task.minutes)}.`,
      )
    }
    case "unschedule": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return state
      const next = patch(state, task.id, { start: null })
      return say(
        state.timer?.taskId === task.id ? { ...next, timer: null } : next,
        `${task.title} is waiting again.`,
      )
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "start": {
      const task = find(action.id)
      if (task === undefined || task.done) return state
      if (remaining(task) === 0)
        return { ...state, selectedId: task.id, timer: { taskId: task.id, status: "up" } }
      const start = task.start ?? firstFit(state.tasks, task.minutes, state.now / 60)
      const placed = task.start === null && start !== null
      return say(
        {
          ...patch(state, task.id, { start }),
          selectedId: task.id,
          timer: { taskId: task.id, status: "running" },
        },
        placed
          ? `Focus started on ${task.title}, set for ${clock(start)}.`
          : `Focus started on ${task.title}.`,
      )
    }
    case "pause":
      return state.timer?.status === "running"
        ? say({ ...state, timer: { ...state.timer, status: "paused" } }, "Focus paused.")
        : state
    case "resume":
      return state.timer?.status === "paused"
        ? say({ ...state, timer: { ...state.timer, status: "running" } }, "Focus resumed.")
        : state
    case "stop": {
      const task = state.timer === null ? undefined : find(state.timer.taskId)
      if (task === undefined) return state
      return say(
        { ...state, timer: null, selectedId: task.id },
        `Stopped. ${length(task.focused / 60)} focused on ${task.title}.`,
      )
    }
    case "extend": {
      const task = state.timer === null ? undefined : find(state.timer.taskId)
      if (task === undefined) return state
      const minutes = task.minutes + STEP
      const other =
        task.start === null ? undefined : conflict(state.tasks, task.start, minutes, task.id)
      if (other !== undefined) return say(state, `No room to add time. ${taken(other)}`)
      if (task.start !== null && task.start + minutes > DAY_END)
        return say(state, "No room to add time. The day ends at 23:00.")
      return say(
        {
          ...patch(state, task.id, { minutes }),
          timer: { taskId: task.id, status: "running" },
        },
        `15 more minutes on ${task.title}.`,
      )
    }
    case "say":
      return say(state, action.text)
  }
}

const INITIAL: State = {
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  now: NOW_SECONDS,
  fast: false,
  timer: null,
  selectedId: "proposal",
  notice: { id: 0, text: "" },
  added: 0,
}

/** What the timer's two controls do now. The second is off while there is nothing to stop. */
interface Control {
  readonly label: string
  readonly run: () => void
}

/** The day, its clock and its timer, and everything a person can do with them. */
export const useDay = () => {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { fast } = state

  useEffect(() => {
    // The seconds come from the browser's clock, so a tab that slept catches up.
    let last = performance.now()
    const timer = setInterval(
      () => {
        const time = performance.now()
        dispatch({ type: "tick", seconds: ((time - last) / 1000) * (fast ? 60 : 1) })
        last = time
      },
      fast ? 250 : 1000,
    )
    return () => clearInterval(timer)
  }, [fast])

  const scheduled = agenda(state.tasks)
  const waiting = state.tasks
    .filter((task) => task.start === null)
    .toSorted((a, b) => Number(a.done) - Number(b.done))
  const selected = state.tasks.find(({ id }) => id === state.selectedId) ?? null
  const timed = state.tasks.find(({ id }) => id === state.timer?.taskId) ?? null
  const minute = state.now / 60

  /** The task the focus timer is about: the one it runs on, else the selected one. */
  const focusTask =
    timed ??
    selected ??
    scheduled.find((task) => !task.done && task.start + task.minutes > minute) ??
    null
  const status = timed === null ? "idle" : (state.timer?.status ?? "idle")

  const primary = ((): Control | null => {
    if (focusTask === null) return null
    const { id, done } = focusTask
    if (done) return { label: "Reopen task", run: () => dispatch({ type: "toggle", id }) }
    if (status === "running") return { label: "Pause", run: () => dispatch({ type: "pause" }) }
    if (status === "paused") return { label: "Resume", run: () => dispatch({ type: "resume" }) }
    if (status === "up") return { label: "Mark done", run: () => dispatch({ type: "toggle", id }) }
    return { label: "Start focus", run: () => dispatch({ type: "start", id }) }
  })()

  const planned = scheduled.reduce((total, task) => total + task.minutes, 0)
  const focusedSeconds = scheduled.reduce((total, task) => total + task.focused, 0)

  return {
    ...state,
    minute,
    scheduled,
    waiting,
    open: waiting.filter((task) => !task.done).length,
    selected,
    focus: {
      task: focusTask,
      status,
      active: status !== "idle",
      primary,
      left: focusTask === null ? 0 : remaining(focusTask),
      progress: focusTask === null ? 0 : progress(focusTask),
      stop: () => dispatch({ type: "stop" }),
      extend: () => dispatch({ type: "extend" }),
    },
    totals: {
      planned,
      focused: focusedSeconds / 60,
      done: scheduled.filter((task) => task.done).length,
      count: scheduled.length,
      share: planned === 0 ? 0 : Math.min(1, focusedSeconds / 60 / planned),
    },
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    update: (id: string, draft: Draft) => dispatch({ type: "update", id, draft }),
    toggle: (id: string) => dispatch({ type: "toggle", id }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    undo: () => dispatch({ type: "undo" }),
    schedule: (id: string, start: number) => dispatch({ type: "schedule", id, start }),
    unschedule: (id: string) => dispatch({ type: "unschedule", id }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    resume: () => dispatch({ type: "resume" }),
    say: (text: string) => dispatch({ type: "say", text }),
    setFast: (on: boolean) => dispatch({ type: "fast", on }),
  }
}

export type Day = ReturnType<typeof useDay>
