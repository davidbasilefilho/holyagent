"use client"

import { useEffect, useReducer } from "react"

import {
  type CategoryId,
  DAY_END,
  DAY_START,
  OPENING_TIME,
  type Session,
  SESSIONS,
  SLOT,
  type Task,
  TASKS,
} from "./data"
import { clock, span } from "./format"
import { rescueFocus } from "./motion"

/** What the task form edits. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly duration: number
  readonly start: number | null
}

/** A short message about what just happened, with a way back when there is one. */
export interface Notice {
  readonly key: number
  readonly text: string
  readonly undo: boolean
  /** Whether it is only spoken, because what is on screen already says it. */
  readonly quiet: boolean
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The task in the timer, and whether its time is running. */
  readonly focus: { readonly id: string; readonly running: boolean } | null
  /** Seconds since midnight on the example day's clock. */
  readonly now: number
  /** Whether a second on the wall is a minute on the clock. */
  readonly fast: boolean
  readonly notice: Notice | null
  readonly before: Pick<State, "tasks" | "focus"> | null
  readonly nextId: number
}

type Action =
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "toggleDone" | "remove" | "shelve" | "start"; readonly id: string }
  | { readonly type: "pause" | "stop" | "extend" | "undo" | "dismiss" }
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "pace"; readonly fast: boolean }
  | { readonly type: "say"; readonly text: string }

/** The scheduled task that `duration` minutes from `start` would run into, if any. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  duration: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      start < task.start + task.duration &&
      task.start < start + duration,
  )

/** The free start nearest to `wanted`, or null when the day has no room for `duration`. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  duration: number,
  wanted: number,
) => {
  let best: number | null = null
  for (let start = DAY_START; start + duration <= DAY_END; start += SLOT)
    if (
      conflictAt(tasks, id, start, duration) === undefined &&
      (best === null || Math.abs(start - wanted) < Math.abs(best - wanted))
    )
      best = start
  return best
}

/** The first free start from `wanted` on, or the nearest one before it when nothing later fits. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  duration: number,
  wanted: number,
) => {
  for (let start = Math.max(DAY_START, wanted); start + duration <= DAY_END; start += SLOT)
    if (conflictAt(tasks, id, start, duration) === undefined) return start
  return nearestFree(tasks, id, duration, wanted)
}

/** Tasks on the day in order of time. */
export const scheduledOf = (tasks: ReadonlyArray<Task>) =>
  tasks
    .flatMap((task) => (task.start === null ? [] : [{ ...task, start: task.start }]))
    .toSorted((a, b) => a.start - b.start)

export type Scheduled = ReturnType<typeof scheduledOf>[number]

/** Seconds of the plan that are left. */
export const remainingOf = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

/** The focused share of a task's plan, 0 to 1. */
export const progressOf = (task: Task) => Math.min(1, task.focused / (task.duration * 60))

const say = (state: State, text: string, undo = false, quiet = false): State => ({
  ...state,
  notice: { key: (state.notice?.key ?? 0) + 1, text, undo, quiet },
})

const whisper = (state: State, text: string) => say(state, text, false, true)

/** Remembers the plan as it is, so the change about to be made can be taken back. */
const remember = (state: State): State => ({
  ...state,
  before: { tasks: state.tasks, focus: state.focus },
})

/** Takes the last change back, and keeps the time focused since it was made. */
const undo = (state: State): State => {
  if (state.before === null) return say(state, "There is nothing to undo.")
  const { tasks, focus } = state.before
  const kept = tasks.some(({ id }) => id === state.focus?.id) ? state.focus : null
  return say(
    {
      ...state,
      tasks: tasks.map((task) => ({
        ...task,
        focused: state.tasks.find(({ id }) => id === task.id)?.focused ?? task.focused,
      })),
      focus: kept ?? (focus === null ? null : { ...focus, running: false }),
      before: null,
    },
    "Undone.",
  )
}

const change = (state: State, id: string, edit: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...edit } : task)),
})

const tick = (state: State, seconds: number): State => {
  const now = Math.min(DAY_END * 60, state.now + seconds)
  const elapsed = now - state.now
  const task = state.tasks.find(({ id }) => id === state.focus?.id)
  if (elapsed === 0) return state
  if (task === undefined || state.focus?.running !== true) return { ...state, now }
  const step = Math.min(elapsed, remainingOf(task))
  const last = state.sessions.at(-1)
  const next: State = {
    ...change(state, task.id, { focused: task.focused + step }),
    now,
    sessions:
      last?.taskId === task.id
        ? [...state.sessions.slice(0, -1), { ...last, to: state.now + step }]
        : state.sessions,
  }
  return step < elapsed || remainingOf(task) === step
    ? say(
        { ...next, focus: { id: task.id, running: false } },
        `Time is up for “${task.title}”. Mark it done or add 15 minutes.`,
      )
    : next
}

const start = (state: State, id: string): State => {
  const task = state.tasks.find((candidate) => candidate.id === id)
  if (task === undefined || task.done || remainingOf(task) === 0) return state
  const running: State = {
    ...state,
    focus: { id, running: true },
    sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
  }
  if (task.start !== null) return whisper(running, `Focusing on “${task.title}”.`)
  const now = Math.floor(state.now / 60 / SLOT) * SLOT
  const free = nextFree(state.tasks, id, task.duration, now)
  return free === null
    ? say(running, `Focusing on “${task.title}”. The day has no gap long enough to place it.`)
    : say(
        change(running, id, { start: free }),
        `Focusing on “${task.title}”, placed at ${clock(free)}.`,
      )
}

const reduce = (state: State, action: Action): State => {
  const task = "id" in action ? state.tasks.find(({ id }) => id === action.id) : undefined
  switch (action.type) {
    case "add": {
      const added = { ...action.draft, id: `task-${state.nextId}`, done: false, focused: 0 }
      return say(
        { ...remember(state), tasks: [...state.tasks, added], nextId: state.nextId + 1 },
        added.start === null
          ? `Added “${added.title}”.`
          : `Added “${added.title}” at ${clock(added.start)}.`,
        true,
      )
    }
    case "edit":
      return say(
        change(remember(state), action.id, action.draft),
        `Saved “${action.draft.title}”.`,
        true,
      )
    case "place": {
      if (task === undefined || task.start === action.start) return state
      const conflict = conflictAt(state.tasks, task.id, action.start, task.duration)
      return conflict === undefined
        ? say(
            change(remember(state), task.id, { start: action.start }),
            `“${task.title}” is set for ${span(action.start, task.duration)}.`,
            true,
          )
        : say(state, `“${task.title}” would overlap “${conflict.title}”. It was not moved.`)
    }
    case "shelve":
      return task === undefined || task.start === null
        ? state
        : say(
            change(remember(state), task.id, { start: null }),
            `“${task.title}” is off the timeline and waiting again.`,
            true,
          )
    case "toggleDone":
      return task === undefined
        ? state
        : say(
            {
              ...change(remember(state), task.id, { done: !task.done }),
              focus: state.focus?.id === task.id ? null : state.focus,
            },
            task.done ? `“${task.title}” is open again.` : `Done: “${task.title}”.`,
            true,
          )
    case "remove":
      return task === undefined
        ? state
        : say(
            {
              ...remember(state),
              tasks: state.tasks.filter(({ id }) => id !== task.id),
              focus: state.focus?.id === task.id ? null : state.focus,
            },
            `Removed “${task.title}”.`,
            true,
          )
    case "start":
      return start(state, action.id)
    case "pause":
      return state.focus === null
        ? state
        : whisper({ ...state, focus: { ...state.focus, running: false } }, "Paused.")
    case "stop": {
      const focused = state.tasks.find(({ id }) => id === state.focus?.id)
      return focused === undefined
        ? state
        : whisper(
            { ...state, focus: null },
            `Stopped. ${Math.floor(focused.focused / 60)} minutes kept on “${focused.title}”.`,
          )
    }
    case "extend": {
      const focused = state.tasks.find(({ id }) => id === state.focus?.id)
      if (focused === undefined) return state
      const duration = focused.duration + SLOT
      if (focused.start !== null && focused.start + duration > DAY_END)
        return say(state, "The day ends there, so the task cannot grow.")
      const blocked =
        focused.start === null
          ? undefined
          : conflictAt(state.tasks, focused.id, focused.start, duration)
      return blocked === undefined
        ? say(
            change(remember(state), focused.id, { duration }),
            `Added 15 minutes to “${focused.title}”.`,
            true,
          )
        : say(state, `No room for 15 more minutes: “${blocked.title}” comes next. Move it first.`)
    }
    case "undo":
      return undo(state)
    case "dismiss":
      return { ...state, notice: null }
    case "tick":
      return tick(state, action.seconds)
    case "pace":
      return whisper(
        { ...state, fast: action.fast },
        action.fast ? "The clock runs a minute every second." : "The clock runs in real time.",
      )
    case "say":
      return say(state, action.text)
  }
}

const INITIAL: State = {
  tasks: TASKS,
  sessions: SESSIONS,
  focus: { id: "grant", running: false },
  now: OPENING_TIME,
  fast: false,
  notice: null,
  before: null,
  nextId: 1,
}

/** How long, in milliseconds, one step of the clock takes at each pace. */
export const tickMs = (fast: boolean) => (fast ? 100 : 1000)

/** The whole state of a vision: today's tasks, the clock and the timer, with the ways to change it. */
/** The task beside another in its list, which takes the focus when the other is removed. */
const neighbourOf = (tasks: readonly Task[], id: string) => {
  const waiting = tasks.find((task) => task.id === id)?.start === null
  const list = waiting ? tasks.filter((task) => task.start === null) : scheduledOf(tasks)
  const index = list.findIndex((task) => task.id === id)
  const beside = list[index + 1] ?? list[index - 1] ?? tasks.find((task) => task.id !== id)
  return beside?.id
}

/** The task that taking the last change back brings back or moves. */
const undoneBy = ({ tasks, before }: State) => {
  const changed = before?.tasks.find((old) => {
    const task = tasks.find(({ id }) => id === old.id)
    return task === undefined || task.start !== old.start || task.done !== old.done
  })
  return (changed ?? before?.tasks[0])?.id
}

export const usePlanner = () => {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { fast } = state

  useEffect(() => {
    const rate = fast ? 60 : 1
    let last = performance.now()
    const timer = setInterval(
      () => {
        const seconds = Math.floor(((performance.now() - last) / 1000) * rate)
        if (seconds <= 0) return
        last += (seconds / rate) * 1000
        dispatch({ type: "tick", seconds })
      },
      fast ? 100 : 250,
    )
    return () => clearInterval(timer)
  }, [fast])

  const focusTask = state.tasks.find(({ id }) => id === state.focus?.id)
  const scheduled = scheduledOf(state.tasks)
  return {
    tasks: state.tasks,
    sessions: state.sessions.filter(({ taskId }) => state.tasks.some(({ id }) => id === taskId)),
    scheduled,
    waiting: state.tasks.filter((task) => task.start === null),
    now: state.now,
    fast,
    notice: state.notice,
    focus: focusTask === undefined ? null : { task: focusTask, running: !!state.focus?.running },
    /** Today's totals, in minutes. */
    totals: {
      planned: scheduled.reduce((total, task) => total + task.duration, 0),
      focused: Math.floor(scheduled.reduce((total, task) => total + task.focused, 0) / 60),
      done: scheduled.filter((task) => task.done).length,
      count: scheduled.length,
    },
    find: (id: string | null) => state.tasks.find((task) => task.id === id),
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    place: (id: string, minute: number) => dispatch({ type: "place", id, start: minute }),
    shelve: (id: string) => dispatch({ type: "shelve", id }),
    toggleDone: (id: string) => dispatch({ type: "toggleDone", id }),
    remove: (id: string) => {
      dispatch({ type: "remove", id })
      rescueFocus(neighbourOf(state.tasks, id))
    },
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    extend: () => dispatch({ type: "extend" }),
    undo: () => {
      dispatch({ type: "undo" })
      rescueFocus(undoneBy(state))
    },
    dismiss: () => dispatch({ type: "dismiss" }),
    say: (text: string) => dispatch({ type: "say", text }),
    setFast: (value: boolean) => dispatch({ type: "pace", fast: value }),
  }
}

export type Planner = ReturnType<typeof usePlanner>
