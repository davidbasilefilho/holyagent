"use client"

import { useEffect, useReducer } from "react"

import {
  blockerAt,
  type CategoryId,
  clockTime,
  DAY_END,
  EXAMPLE_TASKS,
  lengthText,
  nearestFree,
  nextFree,
  OPENING_CLOCK,
  OPENING_TASK,
  secondsLeft,
  SLOT,
  spanText,
  type Task,
} from "./tide"

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

/** What just happened, for the message on screen and the screen reader. */
export interface Notice {
  readonly key: number
  readonly text: string
  /** Shown on screen; otherwise it is only read out, as the change is already visible. */
  readonly visible: boolean
  readonly undo: Task | null
}

export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  /** Seconds after midnight on the example day. */
  readonly clock: number
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly fast: boolean
  readonly notice: Notice | null
  readonly serial: number
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "toggleDone"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "fast"; readonly on: boolean }
  | { readonly type: "say"; readonly text: string }
  | { readonly type: "dismiss" }

/** How much faster the example clock runs when it is sped up. */
export const FAST_RATE = 60

const INITIAL: State = {
  tasks: EXAMPLE_TASKS,
  clock: OPENING_CLOCK,
  timer: null,
  selectedId: OPENING_TASK,
  fast: false,
  notice: null,
  serial: 0,
}

const withNotice = (state: State, text: string, visible = false, undo: Task | null = null) => {
  const serial = state.serial + 1
  return { ...state, serial, notice: { key: serial, text, visible, undo } }
}

const patch = (state: State, id: string, change: (task: Task) => Task): State => ({
  ...state,
  tasks: state.tasks.map((item) => (item.id === id ? change(item) : item)),
})

const tick = (state: State, seconds: number): State => {
  const clock = Math.min(DAY_END * 60, state.clock + seconds)
  const passed = clock - state.clock
  if (passed <= 0) return state
  const moved = { ...state, clock }
  const { timer } = state
  if (timer === null || !timer.running) return moved
  const running = state.tasks.find((item) => item.id === timer.taskId)
  if (running === undefined) return { ...moved, timer: null }
  const focused = Math.min(running.minutes * 60, running.focused + passed)
  const next = patch(moved, running.id, (item) => ({ ...item, focused }))
  if (focused < running.minutes * 60) return next
  return withNotice(
    { ...next, timer: null, selectedId: running.id },
    `Time is up for ${running.title}. Mark it done or add 15 minutes.`,
    true,
  )
}

const reduce = (state: State, action: Action): State => {
  const find = (id: string) => state.tasks.find((item) => item.id === id)
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "select":
      return state.selectedId === action.id ? state : { ...state, selectedId: action.id }
    case "add": {
      const id = `new${state.serial + 1}`
      const added: Task = { ...action.draft, id, focused: 0, done: false }
      const place = added.start === null ? "" : ` at ${clockTime(added.start)}`
      return withNotice(
        { ...state, tasks: [...state.tasks, added], selectedId: id },
        `Added ${added.title}${place}.`,
        true,
      )
    }
    case "edit": {
      const next = patch(state, action.id, (item) => ({
        ...item,
        ...action.draft,
        focused: Math.min(item.focused, action.draft.minutes * 60),
      }))
      return withNotice(next, `Saved ${action.draft.title}.`)
    }
    case "toggleDone": {
      const item = find(action.id)
      if (item === undefined) return state
      const next = patch(state, item.id, (old) => ({ ...old, done: !old.done }))
      const timer = state.timer?.taskId === item.id ? null : state.timer
      return withNotice(
        { ...next, timer },
        item.done ? `${item.title} is open again.` : `${item.title} is done.`,
      )
    }
    case "remove": {
      const item = find(action.id)
      if (item === undefined) return state
      const timer = state.timer?.taskId === item.id ? null : state.timer
      return withNotice(
        {
          ...state,
          timer,
          tasks: state.tasks.filter((other) => other.id !== item.id),
          selectedId: state.selectedId === item.id ? (timer?.taskId ?? null) : state.selectedId,
        },
        `Removed ${item.title}.`,
        true,
        item,
      )
    }
    case "restore": {
      const { task } = action
      const clash = task.start !== null && blockerAt(state.tasks, task.start, task.minutes) !== null
      const back = clash ? { ...task, start: null } : task
      return withNotice(
        { ...state, tasks: [...state.tasks, back], selectedId: task.id },
        clash
          ? `${task.title} is back, unscheduled: its old time is taken.`
          : `${task.title} is back.`,
        clash,
      )
    }
    case "schedule": {
      const item = find(action.id)
      if (item === undefined) return state
      const blocker = blockerAt(state.tasks, action.start, item.minutes, item.id)
      if (blocker !== null) return withNotice(state, `${blocker.title} is already there.`, true)
      const next = patch(state, item.id, (old) => ({ ...old, start: action.start }))
      return withNotice(
        { ...next, selectedId: item.id },
        `${item.title} is set for ${spanText(action.start, item.minutes)}.`,
      )
    }
    case "unschedule": {
      const item = find(action.id)
      if (item === undefined) return state
      const next = patch(state, item.id, (old) => ({ ...old, start: null }))
      return withNotice({ ...next, selectedId: item.id }, `${item.title} is unscheduled.`)
    }
    case "extend": {
      const item = find(action.id)
      if (item === undefined) return state
      const minutes = item.minutes + SLOT
      const blocker =
        item.start === null ? null : blockerAt(state.tasks, item.start, minutes, item.id)
      if (blocker !== null)
        return withNotice(
          state,
          `No room for 15 more minutes: ${blocker.title} comes next. Move one of them first.`,
          true,
        )
      if (item.start !== null && item.start + minutes > DAY_END)
        return withNotice(state, "No room for 15 more minutes before midnight.", true)
      return withNotice(
        patch(state, item.id, (old) => ({ ...old, minutes })),
        `${item.title} is now ${lengthText(minutes)}.`,
      )
    }
    case "start": {
      const item = find(action.id)
      if (item === undefined || item.done || secondsLeft(item) === 0) return state
      const timer = { taskId: item.id, running: true }
      if (item.start !== null)
        return withNotice(
          { ...state, timer, selectedId: item.id },
          `Focus is running on ${item.title}.`,
        )
      // A focus session runs against the timeline, so a waiting task gets a slot as it starts.
      const from = Math.floor(state.clock / 60 / SLOT) * SLOT
      const start =
        nextFree(state.tasks, from, item.minutes, item.id) ??
        nearestFree(state.tasks, from, item.minutes, item.id)
      if (start === null)
        return withNotice(state, `Today has no gap of ${lengthText(item.minutes)} left.`, true)
      const next = patch(state, item.id, (old) => ({ ...old, start }))
      return withNotice(
        { ...next, timer, selectedId: item.id },
        `Focus is running on ${item.title}, set for ${spanText(start, item.minutes)}.`,
        true,
      )
    }
    case "pause":
      return state.timer === null
        ? state
        : withNotice({ ...state, timer: { ...state.timer, running: false } }, "Focus is paused.")
    case "stop": {
      const item = state.timer === null ? undefined : find(state.timer.taskId)
      if (item === undefined) return { ...state, timer: null }
      return withNotice(
        { ...state, timer: null, selectedId: item.id },
        `Focus stopped. ${lengthText(item.focused / 60)} spent on ${item.title}.`,
      )
    }
    case "fast":
      return { ...state, fast: action.on }
    case "say":
      return withNotice(state, action.text, true)
    case "dismiss":
      return state.notice === null ? state : { ...state, notice: null }
  }
}

/** The planner's state and everything that can be done to it. Each vision holds its own. */
export function useTide() {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { fast } = state

  useEffect(() => {
    const every = fast ? 100 : 1000
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      dispatch({ type: "tick", seconds: ((now - last) / 1000) * (fast ? FAST_RATE : 1) })
      last = now
    }, every)
    return () => window.clearInterval(id)
  }, [fast])

  const find = (id: string | null | undefined) =>
    id === null || id === undefined ? null : (state.tasks.find((item) => item.id === id) ?? null)
  const selected = find(state.selectedId)

  return {
    tasks: state.tasks,
    timer: state.timer,
    fast,
    notice: state.notice,
    selected,
    /** What the focus panel is about: the task the timer is on, else the selected one. */
    focusTask: find(state.timer?.taskId) ?? selected,
    /** Minutes after midnight, with a fraction. */
    now: state.clock / 60,
    /** The time between two updates of the clock, for transitions that should run even. */
    tickLength: fast ? "100ms" : "1000ms",
    select: (id: string | null) => dispatch({ type: "select", id }),
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    toggleDone: (id: string) => dispatch({ type: "toggleDone", id }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    restore: (task: Task) => dispatch({ type: "restore", task }),
    schedule: (id: string, start: number) => dispatch({ type: "schedule", id, start }),
    unschedule: (id: string) => dispatch({ type: "unschedule", id }),
    extend: (id: string) => dispatch({ type: "extend", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    setFast: (on: boolean) => dispatch({ type: "fast", on }),
    say: (text: string) => dispatch({ type: "say", text }),
    dismiss: () => dispatch({ type: "dismiss" }),
  }
}

export type Tide = ReturnType<typeof useTide>

export type FocusState = "none" | "idle" | "running" | "paused" | "spent" | "done"

/** What the main timer button does for `task` right now, in the words every vision uses. */
export const focusControl = (tide: Tide, task: Task | null) => {
  const session = task !== null && tide.timer?.taskId === task.id ? tide.timer : null
  const base = { active: session !== null, running: session?.running === true }
  if (task === null)
    return { ...base, state: "none", label: "Start focus", press: () => {} } as const
  if (session?.running === true)
    return { ...base, state: "running", label: "Pause", press: tide.pause } as const
  if (task.done)
    return {
      ...base,
      state: "done",
      label: "Reopen task",
      press: () => tide.toggleDone(task.id),
    } as const
  if (secondsLeft(task) === 0)
    return {
      ...base,
      state: "spent",
      label: "Add 15 minutes",
      press: () => tide.extend(task.id),
    } as const
  if (session !== null)
    return {
      ...base,
      state: "paused",
      label: "Resume",
      press: () => tide.start(task.id),
    } as const
  return {
    ...base,
    state: "idle",
    label: "Start focus",
    press: () => tide.start(task.id),
  } as const
}
