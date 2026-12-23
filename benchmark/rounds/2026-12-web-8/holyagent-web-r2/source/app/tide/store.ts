import { useEffect, useReducer } from "react"

import {
  type Category,
  DAY_END,
  DAY_START,
  EXAMPLE_SESSIONS,
  EXAMPLE_TASKS,
  OPENING_TIME,
  type Session,
  SLOT,
  type Task,
} from "./data"
import { clampStart, clock, length } from "./time"

/** The focus timer. `finished` means the planned time ran out; the task is still attached. */
export interface Timer {
  readonly taskId: string | null
  readonly status: "idle" | "running" | "paused" | "finished"
  /** What the task had logged when this run of the timer began. */
  readonly from: number
}

export interface Notice {
  readonly id: number
  readonly text: string
  readonly tone: "info" | "error"
  /** The task as it was, when the change can be undone. */
  readonly undo?: { readonly task: Task; readonly index: number }
  /** Whether it was dismissed: it fades out with its words still in it. */
  readonly closed?: boolean
}

export interface TideState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer
  readonly now: number
  readonly speed: 1 | 60
  readonly selectedId: string | null
  readonly notice: Notice | null
  /** What this vision calls the place where unscheduled tasks wait. */
  readonly tray: string
}

export interface Draft {
  readonly title: string
  readonly category: Category
  readonly duration: number
}

type Action =
  | { readonly type: "tick"; readonly minutes: number }
  | { readonly type: "speed" }
  | { readonly type: "select"; readonly id: string | null }
  | {
      readonly type: "add"
      readonly id: string
      readonly draft: Draft
      readonly start: number | null
    }
  | { readonly type: "update"; readonly id: string; readonly draft: Draft }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "unplace"; readonly id: string }
  | { readonly type: "toggle"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "undo" }
  | { readonly type: "say"; readonly text: string; readonly tone: Notice["tone"] }
  | { readonly type: "dismiss"; readonly id: number }

const IDLE: Timer = { taskId: null, status: "idle", from: 0 }

/** The task that already sits where this one would go, if any. */
export const conflictOf = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  duration: number,
) =>
  tasks.find(
    (other) =>
      other.id !== id &&
      other.start !== null &&
      start < other.start + other.duration &&
      other.start < start + duration,
  )

/** The first free start for a task from `from` on, then from the morning; null on a full day. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  duration: number,
  from: number,
) => {
  const first = Math.max(DAY_START, Math.ceil(from / SLOT) * SLOT)
  const starts = [
    ...range(first, DAY_END - duration),
    ...range(DAY_START, Math.min(first - SLOT, DAY_END - duration)),
  ]
  return starts.find((start) => conflictOf(tasks, id, start, duration) === undefined) ?? null
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, Math.floor((to - from) / SLOT) + 1) }, (_, i) => from + i * SLOT)

const say = (
  state: TideState,
  text: string,
  options: Partial<Pick<Notice, "tone" | "undo">> = {},
): TideState => ({
  ...state,
  notice: { id: (state.notice?.id ?? 0) + 1, text, tone: "info", ...options },
})

const patch = (state: TideState, id: string, change: Partial<Task>): TideState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

const undoOf = (state: TideState, task: Task) => ({
  undo: { task, index: state.tasks.indexOf(task) },
})

const start = (state: TideState, id: string): TideState => {
  const task = state.tasks.find((candidate) => candidate.id === id)
  if (task === undefined) return state
  if (state.timer.taskId === id && state.timer.status === "running") return state
  if (task.done)
    return say(state, `${task.title} is done. Reopen it to focus on it.`, { tone: "error" })
  if (task.duration - task.focused <= 0)
    return say(state, `${task.title} has no time left. Add 15 minutes to keep going.`, {
      tone: "error",
    })
  const resuming = state.timer.taskId === id && state.timer.status === "paused"
  const slot = Math.floor(state.now / SLOT) * SLOT
  const place =
    task.start ??
    (conflictOf(state.tasks, id, slot, task.duration) === undefined &&
    slot + task.duration <= DAY_END
      ? slot
      : firstFree(state.tasks, id, task.duration, state.now))
  const placed = task.start === null && place !== null ? `, placed at ${clock(place)}` : ""
  return say(
    {
      ...patch(state, id, { start: place }),
      selectedId: id,
      timer: { taskId: id, status: "running", from: resuming ? state.timer.from : task.focused },
      sessions: [
        ...state.sessions,
        { id: state.sessions.length + 1, taskId: id, start: state.now, end: state.now },
      ],
    },
    `${resuming ? "Resumed" : "Focus started on"} ${task.title}${placed}`,
  )
}

const stop = (state: TideState): TideState => {
  const task = state.tasks.find((candidate) => candidate.id === state.timer.taskId)
  if (task === undefined) return { ...state, timer: IDLE }
  const logged = task.focused - state.timer.from
  return say(
    { ...state, timer: IDLE, selectedId: task.id },
    `Stopped. ${logged < 1 ? "Less than a minute" : length(Math.floor(logged))} logged on ${task.title}`,
  )
}

const tick = (state: TideState, minutes: number): TideState => {
  const now = Math.min(DAY_END, state.now + minutes)
  const task =
    state.timer.status === "running"
      ? state.tasks.find((candidate) => candidate.id === state.timer.taskId)
      : undefined
  if (task === undefined) return now === state.now ? state : { ...state, now }
  const elapsed = Math.min(now - state.now, task.duration - task.focused)
  const last = state.sessions.length - 1
  const next: TideState = {
    ...patch(state, task.id, { focused: task.focused + elapsed }),
    now,
    sessions: state.sessions.map((session, index) =>
      index === last ? { ...session, end: state.now + elapsed } : session,
    ),
  }
  if (task.focused + elapsed >= task.duration - 1e-6)
    return say(
      {
        ...patch(next, task.id, { focused: task.duration }),
        timer: { ...state.timer, status: "finished" },
      },
      `Time is up on ${task.title}`,
    )
  return now >= DAY_END ? { ...next, timer: { ...state.timer, status: "paused" } } : next
}

const reducer = (state: TideState, action: Action): TideState => {
  const task =
    "id" in action && typeof action.id === "string"
      ? state.tasks.find((candidate) => candidate.id === action.id)
      : undefined
  switch (action.type) {
    case "tick":
      return tick(state, action.minutes)
    case "speed":
      return { ...state, speed: state.speed === 1 ? 60 : 1 }
    case "select":
      return { ...state, selectedId: action.id }
    case "add": {
      const added: Task = {
        ...action.draft,
        id: action.id,
        start: action.start,
        done: false,
        focused: 0,
      }
      return say(
        { ...state, tasks: [...state.tasks, added], selectedId: added.id },
        action.start === null
          ? `Added ${added.title} to the ${state.tray}`
          : `Added ${added.title} at ${clock(action.start)}`,
      )
    }
    case "update":
      return task === undefined
        ? state
        : say(patch(state, action.id, action.draft), `Saved ${action.draft.title}`)
    case "place": {
      if (task === undefined) return state
      const place = clampStart(action.start, task.duration)
      const conflict = conflictOf(state.tasks, task.id, place, task.duration)
      if (conflict !== undefined)
        return say(state, `${task.title} does not fit there: it overlaps ${conflict.title}`, {
          tone: "error",
        })
      if (task.start === place) return state
      return say(
        { ...patch(state, task.id, { start: place }), selectedId: task.id },
        `${task.title} is set for ${clock(place)} to ${clock(place + task.duration)}`,
        undoOf(state, task),
      )
    }
    case "unplace":
      return task === undefined || task.start === null
        ? state
        : say(
            { ...patch(state, task.id, { start: null }), selectedId: task.id },
            `${task.title} is back in the ${state.tray}`,
            undoOf(state, task),
          )
    case "toggle": {
      if (task === undefined) return state
      const settled = state.timer.taskId === task.id ? { ...state, timer: IDLE } : state
      return say(
        patch(settled, task.id, { done: !task.done }),
        task.done ? `Reopened ${task.title}` : `${task.title} is done`,
        undoOf(state, task),
      )
    }
    case "remove": {
      if (task === undefined) return state
      return say(
        {
          ...state,
          tasks: state.tasks.filter((other) => other !== task),
          selectedId: state.selectedId === task.id ? null : state.selectedId,
          timer: state.timer.taskId === task.id ? IDLE : state.timer,
        },
        `Removed ${task.title}`,
        undoOf(state, task),
      )
    }
    case "extend": {
      if (task === undefined) return state
      const duration = task.duration + SLOT
      const conflict =
        task.start === null ? undefined : conflictOf(state.tasks, task.id, task.start, duration)
      if (conflict !== undefined || (task.start !== null && task.start + duration > DAY_END))
        return say(
          state,
          `No room for 15 more minutes: ${conflict === undefined ? "the day ends" : `${conflict.title} comes next`}. Move ${task.title} first.`,
          { tone: "error" },
        )
      const timer: Timer =
        state.timer.taskId === task.id && state.timer.status === "finished"
          ? { ...state.timer, status: "paused" }
          : state.timer
      return say(
        { ...patch(state, task.id, { duration }), timer },
        `${task.title} is now ${length(duration)}`,
      )
    }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.timer.status === "running"
        ? say({ ...state, timer: { ...state.timer, status: "paused" } }, "Paused")
        : state
    case "stop":
      return stop(state)
    case "undo": {
      const undo = state.notice?.undo
      if (undo === undefined) return state
      const current = state.tasks.find((candidate) => candidate.id === undo.task.id)
      const taken =
        undo.task.start !== null &&
        conflictOf(state.tasks, undo.task.id, undo.task.start, undo.task.duration) !== undefined
      const restored: Task = {
        ...undo.task,
        start: taken ? null : undo.task.start,
        focused: Math.max(undo.task.focused, current?.focused ?? 0),
      }
      const tasks =
        current === undefined
          ? state.tasks.toSpliced(undo.index, 0, restored)
          : state.tasks.map((candidate) => (candidate === current ? restored : candidate))
      return say({ ...state, tasks, selectedId: restored.id }, `Undone: ${restored.title}`)
    }
    case "say":
      return say(state, action.text, { tone: action.tone })
    case "dismiss":
      return state.notice?.id === action.id
        ? { ...state, notice: { ...state.notice, closed: true } }
        : state
  }
}

const TICK_MS = 250

/** The planner behind every vision: the example day, its clock, the focus timer and the changes. */
export const useTide = (tray: string) => {
  const [state, dispatch] = useReducer(reducer, {
    tasks: EXAMPLE_TASKS,
    sessions: EXAMPLE_SESSIONS,
    timer: IDLE,
    now: OPENING_TIME,
    speed: 1,
    selectedId: "notes",
    notice: null,
    tray,
  })

  const { speed } = state
  const running = state.timer.status === "running"
  const every = running || speed !== 1 ? TICK_MS : 1000
  useEffect(() => {
    let last = performance.now()
    const interval = setInterval(() => {
      const time = performance.now()
      dispatch({ type: "tick", minutes: ((time - last) / 60_000) * speed })
      last = time
    }, every)
    return () => clearInterval(interval)
  }, [speed, every])

  const scheduled = state.tasks
    .filter((task): task is Scheduled => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const waiting = state.tasks.filter((task) => task.start === null)
  const selected = state.tasks.find((task) => task.id === state.selectedId) ?? null
  const active = state.tasks.find((task) => task.id === state.timer.taskId) ?? null

  return {
    ...state,
    scheduled,
    waiting,
    selected,
    /** The task the timer is attached to. */
    active,
    /** The task the focus panel is about: the timer's, else the selected one. */
    focus: active ?? selected,
    running,
    totals: {
      planned: scheduled.reduce((total, task) => total + task.duration, 0),
      focused: state.tasks.reduce((total, task) => total + task.focused, 0),
      done: state.tasks.filter((task) => task.done).length,
      count: state.tasks.length,
    },
    toggleSpeed: () => dispatch({ type: "speed" }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    add: (draft: Draft, at: number | null = null) => {
      const id = `task-${crypto.randomUUID().slice(0, 8)}`
      dispatch({ type: "add", id, draft, start: at })
      return id
    },
    update: (id: string, draft: Draft) => dispatch({ type: "update", id, draft }),
    place: (id: string, at: number) => dispatch({ type: "place", id, start: at }),
    unplace: (id: string) => dispatch({ type: "unplace", id }),
    toggleDone: (id: string) => dispatch({ type: "toggle", id }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    extend: (id: string) => dispatch({ type: "extend", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    undo: () => dispatch({ type: "undo" }),
    say: (text: string, tone: Notice["tone"] = "info") => dispatch({ type: "say", text, tone }),
    dismiss: (id: number) => dispatch({ type: "dismiss", id }),
  }
}

export type Tide = ReturnType<typeof useTide>
export type Scheduled = Task & { readonly start: number }

export const remaining = (task: Task) => Math.max(0, task.duration - task.focused)
export const share = (task: Task) => Math.min(1, task.focused / task.duration)
export const span = (task: Task) =>
  task.start === null ? null : `${clock(task.start)} to ${clock(task.start + task.duration)}`
