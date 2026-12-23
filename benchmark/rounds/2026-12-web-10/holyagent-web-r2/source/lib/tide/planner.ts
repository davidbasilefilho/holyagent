"use client"

import { useEffect, useReducer, useSyncExternalStore } from "react"

import {
  type CategoryId,
  CLOCK_START,
  DAY_END,
  DAY_START,
  type DayRecord,
  PAST_DAYS,
  type Session,
  type Task,
  TODAY,
  TODAY_SESSIONS,
  TODAY_TASKS,
} from "./data"
import {
  byStart,
  clamp,
  clockTime,
  conflictAt,
  countdown,
  duration,
  firstFree,
  isScheduled,
  remainingOf,
  SLOT,
  spanOf,
} from "./time"

/** `ended` is a timer whose plan has run out: it waits for more time, done or stop. */
export interface Timer {
  readonly taskId: string
  readonly status: "running" | "paused" | "ended"
}

export interface Notice {
  readonly id: number
  readonly text: string
  readonly tone: "info" | "error"
  readonly undo: boolean
}

/** A task being placed from the keyboard, at the start it would take. */
export interface Placing {
  readonly taskId: string
  readonly start: number
}

export interface TaskDraft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

interface Snapshot {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
  readonly selectedId: string | null
}

export interface PlannerState extends Snapshot {
  /** The example day's clock, in seconds since midnight. */
  readonly clock: number
  /** Seconds of the day that pass in one real second. */
  readonly speed: 1 | 60
  readonly placing: Placing | null
  readonly notice: Notice | null
  readonly undo: Snapshot | null
  readonly nextId: number
}

export type PlannerAction =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "speed"; readonly speed: 1 | 60 }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly draft: TaskDraft }
  | { readonly type: "update"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "toggleDone"; readonly id: string }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "extend" }
  | { readonly type: "beginPlacing"; readonly id: string }
  | { readonly type: "nudge"; readonly minutes: number }
  | { readonly type: "commitPlacing" }
  | { readonly type: "cancelPlacing" }
  | { readonly type: "say"; readonly text: string; readonly tone?: Notice["tone"] }
  | { readonly type: "dismiss"; readonly id: number }

export const INITIAL_STATE: PlannerState = {
  tasks: TODAY_TASKS,
  sessions: TODAY_SESSIONS,
  timer: null,
  selectedId: "today-3",
  clock: CLOCK_START,
  speed: 1,
  placing: null,
  notice: null,
  undo: null,
  nextId: 1,
}

const taskOf = (state: PlannerState, id: string) => state.tasks.find((task) => task.id === id)

const say = (
  state: PlannerState,
  text: string,
  tone: Notice["tone"] = "info",
  undo = false,
): PlannerState => ({
  ...state,
  notice: { id: state.nextId, text, tone, undo },
  nextId: state.nextId + 1,
})

const patch = (
  state: PlannerState,
  id: string,
  change: (task: Task) => Partial<Task>,
): PlannerState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change(task) } : task)),
})

/** Why a task cannot start at `start`, in words, or null when it can. */
export const whyNot = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) => {
  if (start < DAY_START) return `The day starts at ${clockTime(DAY_START)}.`
  if (start + minutes > DAY_END) return "That runs past midnight."
  const other = conflictAt(tasks, id, start, minutes)
  return other === null || other.start === null
    ? null
    : `That overlaps ${other.title}, ${spanOf(other.start, other.minutes)}.`
}

/** Starts a stretch of focus now, so the timeline shows the time as it is spent. */
const openSession = (state: PlannerState, taskId: string): PlannerState => ({
  ...state,
  timer: { taskId, status: "running" },
  sessions: [...state.sessions, { taskId, from: state.clock, to: state.clock }],
})

const start = (state: PlannerState, id: string): PlannerState => {
  const task = taskOf(state, id)
  if (task === undefined) return state
  if (state.timer?.taskId === id && state.timer.status === "running") return state
  if (remainingOf(task) === 0) {
    const extended = extend(state, id)
    return remainingOf(taskOf(extended, id) ?? task) === 0 ? extended : start(extended, id)
  }
  const opened = openSession(
    patch({ ...state, selectedId: id, placing: null }, id, () => ({ done: false })),
    id,
  )
  if (task.start !== null) {
    const verb = state.timer?.taskId === id ? "Resumed" : "Started"
    return say(opened, `${verb} ${task.title}, ${countdown(remainingOf(task))} left.`)
  }
  const slot = firstFree(state.tasks, id, task.minutes, Math.floor(state.clock / 60 / SLOT) * SLOT)
  if (slot === null) return say(opened, `Started ${task.title}. The day has no free slot for it.`)
  return say(
    patch(opened, id, () => ({ start: slot })),
    `Started ${task.title} and set it at ${clockTime(slot)}, the next free slot.`,
  )
}

/** Gives a task another quarter of an hour, when nothing follows it directly. */
const extend = (state: PlannerState, id: string): PlannerState => {
  const task = taskOf(state, id)
  if (task === undefined) return state
  const minutes = Math.max(task.minutes, Math.ceil(task.focused / 60 / SLOT) * SLOT) + SLOT
  const reason = task.start === null ? null : whyNot(state.tasks, id, task.start, minutes)
  if (reason !== null) return say(state, `No room for ${duration(SLOT)} more. ${reason}`, "error")
  return say(
    patch(state, id, () => ({ minutes })),
    `${task.title} is now ${duration(minutes)}.`,
  )
}

const tick = (state: PlannerState, seconds: number): PlannerState => {
  const passed = Math.min(seconds, DAY_END * 60 - state.clock)
  if (passed <= 0) return state
  const clock = state.clock + passed
  const running = state.timer?.status === "running" ? state.timer : null
  const task = running === null ? undefined : taskOf(state, running.taskId)
  if (running === null || task === undefined) return { ...state, clock }
  const focused = Math.min(passed, remainingOf(task))
  const next: PlannerState = {
    ...patch(state, task.id, () => ({ focused: task.focused + focused })),
    clock,
    sessions: state.sessions.map((entry, index) =>
      index === state.sessions.length - 1 ? { ...entry, to: entry.to + focused } : entry,
    ),
  }
  return focused < remainingOf(task)
    ? next
    : say(
        { ...next, timer: { ...running, status: "ended" } },
        `The time planned for ${task.title} is up.`,
      )
}

const reduce = (state: PlannerState, action: PlannerAction): PlannerState => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "speed":
      return { ...state, speed: action.speed }
    case "select":
      return { ...state, selectedId: action.id }
    case "add": {
      const id = `new-${state.nextId}`
      const { title, start: at, minutes } = action.draft
      return say(
        {
          ...state,
          tasks: [...state.tasks, { ...action.draft, id, done: false, focused: 0 }],
          selectedId: id,
        },
        at === null ? `Added ${title}.` : `Added ${title}, ${spanOf(at, minutes)}.`,
      )
    }
    case "update": {
      const { draft } = action
      const timer =
        state.timer?.taskId === action.id && state.timer.status === "ended"
          ? { ...state.timer, status: "paused" as const }
          : state.timer
      return say(
        { ...patch(state, action.id, () => draft), timer },
        `Saved ${draft.title}, ${draft.start === null ? duration(draft.minutes) : spanOf(draft.start, draft.minutes)}.`,
      )
    }
    case "remove": {
      const task = taskOf(state, action.id)
      if (task === undefined) return state
      const { tasks, sessions, timer, selectedId } = state
      return say(
        {
          ...state,
          tasks: tasks.filter((entry) => entry.id !== action.id),
          sessions: sessions.filter((entry) => entry.taskId !== action.id),
          timer: timer?.taskId === action.id ? null : timer,
          selectedId: selectedId === action.id ? null : selectedId,
          placing: state.placing?.taskId === action.id ? null : state.placing,
          undo: {
            tasks,
            sessions,
            // An undone removal comes back paused, since no time was counted in between.
            timer:
              timer?.taskId === action.id && timer.status === "running"
                ? { ...timer, status: "paused" }
                : timer,
            selectedId,
          },
        },
        `Removed ${task.title}.`,
        "info",
        true,
      )
    }
    case "undo":
      return state.undo === null
        ? state
        : say({ ...state, ...state.undo, undo: null }, "Brought the task back.")
    case "toggleDone": {
      const task = taskOf(state, action.id)
      if (task === undefined) return state
      return say(
        {
          ...patch(state, action.id, () => ({ done: !task.done })),
          timer: state.timer?.taskId === action.id && !task.done ? null : state.timer,
          placing: state.placing?.taskId === action.id ? null : state.placing,
        },
        task.done ? `${task.title} is open again.` : `${task.title} is done.`,
      )
    }
    case "schedule": {
      const task = taskOf(state, action.id)
      if (task === undefined) return state
      const reason = whyNot(state.tasks, action.id, action.start, task.minutes)
      if (reason !== null) return say(state, reason, "error")
      const next = { ...state, selectedId: action.id }
      return task.start === action.start
        ? next
        : say(
            patch(next, action.id, () => ({ start: action.start })),
            `${task.title} is set for ${spanOf(action.start, task.minutes)}.`,
          )
    }
    case "unschedule": {
      const task = taskOf(state, action.id)
      if (task === undefined || task.start === null) return state
      return say(
        {
          ...patch(state, action.id, () => ({ start: null })),
          timer: state.timer?.taskId === action.id ? null : state.timer,
          selectedId: action.id,
        },
        `${task.title} is off the day and waiting again.`,
      )
    }
    case "start":
      return start(state, action.id)
    case "pause": {
      if (state.timer?.status !== "running") return state
      const task = taskOf(state, state.timer.taskId)
      return say(
        { ...state, timer: { ...state.timer, status: "paused" } },
        task === undefined ? "Paused." : `Paused, ${countdown(remainingOf(task))} left.`,
      )
    }
    case "stop": {
      if (state.timer === null) return state
      const task = taskOf(state, state.timer.taskId)
      return say(
        { ...state, timer: null, selectedId: state.timer.taskId },
        task === undefined
          ? "Stopped."
          : `Stopped ${task.title} after ${duration(Math.floor(task.focused / 60))} of focus.`,
      )
    }
    case "extend": {
      if (state.timer === null) return state
      const { taskId } = state.timer
      const next = extend(state, taskId)
      const task = taskOf(next, taskId)
      return task === undefined || remainingOf(task) === 0
        ? next
        : { ...openSession(next, taskId), notice: next.notice }
    }
    case "beginPlacing": {
      const task = taskOf(state, action.id)
      if (task === undefined) return state
      const at = task.start ?? firstFree(state.tasks, task.id, task.minutes, state.clock / 60)
      if (at === null) return say(state, `The day has no free slot for ${task.title}.`, "error")
      return {
        ...state,
        selectedId: task.id,
        placing: { taskId: task.id, start: at },
        notice: null,
      }
    }
    case "nudge": {
      const task = state.placing === null ? undefined : taskOf(state, state.placing.taskId)
      if (state.placing === null || task === undefined) return state
      const at = clamp(state.placing.start + action.minutes, DAY_START, DAY_END - task.minutes)
      return { ...state, placing: { ...state.placing, start: at } }
    }
    case "commitPlacing": {
      if (state.placing === null) return state
      const { taskId, start: at } = state.placing
      const task = taskOf(state, taskId)
      if (task === undefined || whyNot(state.tasks, taskId, at, task.minutes) !== null) return state
      return reduce({ ...state, placing: null }, { type: "schedule", id: taskId, start: at })
    }
    case "cancelPlacing":
      return { ...state, placing: null }
    case "say":
      return say(state, action.text, action.tone)
    case "dismiss":
      return state.notice?.id === action.id ? { ...state, notice: null } : state
  }
}

/** How long a message stays; one with an undo stays longer. */
const NOTICE_MS = 5000
const UNDO_MS = 9000

/** The planner of one vision: its state, the values derived from it and the way to change it. */
export const usePlanner = () => {
  const [state, dispatch] = useReducer(reduce, INITIAL_STATE)
  const { speed, notice, tasks, timer, selectedId, placing } = state

  useEffect(() => {
    let last = Date.now()
    const interval = setInterval(() => {
      // Whole seconds only, with the rest carried over, so a throttled tab catches up exactly.
      const seconds = Math.floor((Date.now() - last + 50) / 1000)
      if (seconds <= 0) return
      last += seconds * 1000
      dispatch({ type: "tick", seconds: seconds * speed })
    }, 1000)
    return () => clearInterval(interval)
  }, [speed])

  useEffect(() => {
    if (notice === null) return undefined
    const timeout = setTimeout(
      () => dispatch({ type: "dismiss", id: notice.id }),
      notice.undo ? UNDO_MS : NOTICE_MS,
    )
    return () => clearTimeout(timeout)
  }, [notice])

  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id) ?? null
  const today: DayRecord = {
    id: TODAY.id,
    weekday: TODAY.weekday,
    short: TODAY.short,
    date: TODAY.date,
    tasks,
  }
  const selected = find(selectedId)

  return {
    state,
    dispatch,
    find,
    scheduled: byStart(tasks),
    waiting: tasks.filter((task) => !isScheduled(task)),
    selected,
    /** The task the timer shows: the one it runs on, else the selected one. */
    focusTask: find(timer?.taskId) ?? selected,
    placingTask: find(placing?.taskId),
    /** The past six days and today, which grows as the day goes. */
    week: [...PAST_DAYS, today],
    /** The minute of the day it is now. */
    now: state.clock / 60,
  }
}

export type Planner = ReturnType<typeof usePlanner>

const HASH_EVENT = "tide:hash"

const subscribeHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify)
  window.addEventListener(HASH_EVENT, notify)
  return () => {
    window.removeEventListener("hashchange", notify)
    window.removeEventListener(HASH_EVENT, notify)
  }
}

/** The view named in the address's hash, so a reload and a copied link open the same view. */
export const useHashView = <View extends string>(views: ReadonlyArray<View>, fallback: View) => {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  )
  const view = views.find((name) => name === hash) ?? fallback
  const setView = (next: View) => {
    window.history.replaceState(null, "", next === fallback ? "#" : `#${next}`)
    window.dispatchEvent(new Event(HASH_EVENT))
  }
  return [view, setView] as const
}
