"use client"

import { useEffect, useReducer } from "react"

import { CLOCK_START, type Draft, EXAMPLE_TASKS, type Task } from "./data"
import { clashAt, clock, currentTask, length, nextFree, remaining } from "./time"

export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

/** A short message shown to everybody and read out, with an undo when something was removed. */
export interface Message {
  readonly id: number
  readonly text: string
  readonly undo: Task | null
}

interface State {
  /** Seconds since midnight on the example day. */
  readonly clock: number
  /** Whether the clock runs a minute a second, to see an hour pass without waiting for it. */
  readonly fast: boolean
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly message: Message | null
  /** A line for screen readers only. */
  readonly spoken: string
  readonly serial: number
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "fast"; readonly on: boolean }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "done"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "place"; readonly id: string; readonly start: number | null }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "say"; readonly text: string; readonly visible: boolean }
  | { readonly type: "dismiss" }

const FAST = 60
const LAST_SECOND = 24 * 3600 - 1

const INITIAL: State = {
  clock: CLOCK_START,
  fast: false,
  tasks: EXAMPLE_TASKS,
  timer: null,
  selectedId: "grant",
  message: null,
  spoken: "",
  serial: 0,
}

const told = (state: State, text: string, undo: Task | null = null): State => ({
  ...state,
  serial: state.serial + 1,
  message: { id: state.serial + 1, text, undo },
})

const patched = (state: State, id: string, patch: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)),
})

const tick = (state: State, seconds: number): State => {
  const next = Math.min(LAST_SECOND, state.clock + seconds * (state.fast ? FAST : 1))
  const passed = next - state.clock
  if (passed <= 0) return state
  const moved = { ...state, clock: next }
  const { timer } = state
  if (timer?.running !== true) return moved
  const task = state.tasks.find((entry) => entry.id === timer.taskId)
  if (task === undefined) return moved
  const after = patched(moved, task.id, { focused: task.focused + passed })
  return remaining(task) > 0 && remaining(task) - passed <= 0
    ? told(after, `The time planned for “${task.title}” is up. The timer keeps counting.`)
    : after
}

const begin = (state: State, id: string): State => {
  const task = state.tasks.find((entry) => entry.id === id)
  if (task === undefined) return state
  const running: State = {
    ...patched(state, id, { done: false }),
    timer: { taskId: id, running: true },
    selectedId: id,
  }
  if (task.start !== null) return running
  const start = nextFree(state.tasks, Math.floor(state.clock / 60), task.minutes, id)
  return start === null
    ? told(running, "The day has no gap long enough for this task, so it runs unscheduled.")
    : told(
        patched(running, id, { start }),
        `“${task.title}” is on the timeline at ${clock(start)}, the next free time.`,
      )
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "fast":
      return { ...state, fast: action.on }
    case "add": {
      const id = `task-${state.serial + 1}`
      const task: Task = { ...action.draft, id, focused: 0, done: false }
      return told(
        { ...state, tasks: [...state.tasks, task], selectedId: id },
        task.start === null
          ? `Added “${task.title}”.`
          : `Added “${task.title}” at ${clock(task.start)}.`,
      )
    }
    case "edit":
      return told(patched(state, action.id, action.draft), `Saved “${action.draft.title}”.`)
    case "done": {
      const task = state.tasks.find((entry) => entry.id === action.id)
      if (task === undefined) return state
      const next = patched(state, task.id, { done: !task.done })
      return told(
        !task.done && state.timer?.taskId === task.id ? { ...next, timer: null } : next,
        task.done ? `“${task.title}” is open again.` : `“${task.title}” is done.`,
      )
    }
    case "remove": {
      const task = state.tasks.find((entry) => entry.id === action.id)
      if (task === undefined) return state
      return told(
        {
          ...state,
          tasks: state.tasks.filter((entry) => entry.id !== task.id),
          timer: state.timer?.taskId === task.id ? null : state.timer,
          selectedId: state.selectedId === task.id ? null : state.selectedId,
        },
        `Removed “${task.title}”.`,
        task,
      )
    }
    case "undo": {
      const task = state.message?.undo
      if (task === undefined || task === null) return state
      const taken =
        task.start !== null && clashAt(state.tasks, task.start, task.minutes, task.id) !== null
      return told(
        {
          ...state,
          tasks: [...state.tasks, taken ? { ...task, start: null } : task],
          selectedId: task.id,
        },
        taken
          ? `“${task.title}” is back, unscheduled: its time was taken.`
          : `“${task.title}” is back.`,
      )
    }
    case "place": {
      const task = state.tasks.find((entry) => entry.id === action.id)
      if (task === undefined || task.start === action.start) return state
      return told(
        { ...patched(state, task.id, { start: action.start }), selectedId: task.id },
        action.start === null
          ? `“${task.title}” is off the timeline and waiting again.`
          : `“${task.title}” is at ${clock(action.start)}.`,
      )
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "start":
      return begin(state, action.id)
    case "pause":
      return state.timer === null ? state : { ...state, timer: { ...state.timer, running: false } }
    case "stop": {
      const task = state.tasks.find((entry) => entry.id === state.timer?.taskId)
      const stopped = { ...state, timer: null }
      return task === undefined
        ? stopped
        : told(
            stopped,
            `Stopped. ${length(Math.floor(task.focused / 60))} focused on “${task.title}” so far.`,
          )
    }
    case "say":
      return action.visible
        ? told(state, action.text)
        : { ...state, spoken: action.text, serial: state.serial + 1 }
    case "dismiss":
      return { ...state, message: null }
  }
}

/** The state of one vision and everything a person can do to it, in memory. */
export const useTide = () => {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { fast, tasks, timer, selectedId } = state

  useEffect(() => {
    let last = performance.now()
    const interval = setInterval(
      () => {
        const now = performance.now()
        dispatch({ type: "tick", seconds: (now - last) / 1000 })
        last = now
      },
      fast ? 100 : 1000,
    )
    return () => clearInterval(interval)
  }, [fast])

  const byId = (id: string | null | undefined) => tasks.find((task) => task.id === id) ?? null
  const minute = Math.floor(state.clock / 60)
  const selected = byId(selectedId)
  const timed = byId(timer?.taskId)

  return {
    tasks,
    timer,
    fast,
    message: state.message,
    spoken: state.spoken,
    /** Seconds since midnight, and the same as a whole minute of the day. */
    seconds: state.clock,
    minute,
    selected,
    /** The task the timer is on, running or paused. */
    timed,
    /** What the focus panel shows: the timed task, else the selected one, else what is due. */
    focus: timed ?? selected ?? currentTask(tasks, minute),
    isRunning: (id: string) => timer?.taskId === id && timer.running,
    byId,
    setFast: (on: boolean) => dispatch({ type: "fast", on }),
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    toggleDone: (id: string) => dispatch({ type: "done", id }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    undo: () => dispatch({ type: "undo" }),
    place: (id: string, start: number) => dispatch({ type: "place", id, start }),
    unplace: (id: string) => dispatch({ type: "place", id, start: null }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    /** Shows and reads out a message. */
    tell: (text: string) => dispatch({ type: "say", text, visible: true }),
    /** Reads a line out to screen readers only. */
    speak: (text: string) => dispatch({ type: "say", text, visible: false }),
    dismiss: () => dispatch({ type: "dismiss" }),
  }
}

export type Tide = ReturnType<typeof useTide>
