import { DAY_END, DAY_START, seedDay, type Session, STEP, type Task } from "./data"
import { withinDay } from "./time"

// The planner itself, without React: one state and one pure function that changes it.

/** What the editor hands over: a task without what only the planner decides. */
export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

export interface Timer {
  readonly taskId: string
  /** `up` is the moment the planned time has run out. */
  readonly status: "running" | "paused" | "up"
}

/** Where a task would land if it were put down now. */
export interface Preview {
  readonly id: string
  readonly start: number
  readonly via: "pointer" | "keys"
  /** The title of the task already there, when the planner refuses instead of making room. */
  readonly clash: string | null
}

export interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
  readonly preview: Preview | null
  readonly selected: string | null
  /** The planner's clock, in milliseconds. It runs ahead of the real one after a time-lapse. */
  readonly now: number
  /** The real time of the last tick. */
  readonly real: number
  /** How many times faster than the real clock the planner's clock goes. */
  readonly speed: number
  /** Whether a taken slot is refused (true) or swapped for the nearest free one (false). */
  readonly strict: boolean
}

export const TIME_LAPSE = 60

/** The minute of the day a time falls on, with seconds as a fraction. */
export const minuteOfDay = (time: number) => {
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

export const createState = (now: number, strict: boolean): State => {
  const seed = seedDay(minuteOfDay(now))
  const open = seed.tasks.find((task) => task.start !== null && !task.done && task.focused > 0)
  const next = seed.tasks.find((task) => task.start !== null && !task.done)
  return {
    ...seed,
    timer: null,
    preview: null,
    selected: (open ?? next)?.id ?? null,
    now,
    real: now,
    speed: 1,
    strict,
  }
}

type Tasks = ReadonlyArray<Task>

/** The scheduled task a slot would run into, if any. */
export const clashAt = (tasks: Tasks, id: string | null, start: number, minutes: number) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

const snap = (minute: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(minute / STEP) * STEP))

const isFree = (tasks: Tasks, id: string | null, start: number, minutes: number) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  clashAt(tasks, id, start, minutes) === undefined

/** The first free start from `from` on, stepping one way; null when that way is full. */
export const freeFrom = (
  tasks: Tasks,
  id: string | null,
  minutes: number,
  from: number,
  direction: 1 | -1,
) => {
  for (
    let start = from;
    start >= DAY_START && start + minutes <= DAY_END;
    start += STEP * direction
  )
    if (isFree(tasks, id, start, minutes)) return start
  return null
}

/** The free start nearest to `wanted`, or null when the day has no such gap left. */
export const nearestFree = (tasks: Tasks, id: string | null, minutes: number, wanted: number) => {
  const target = snap(wanted, minutes)
  const later = freeFrom(tasks, id, minutes, target, 1)
  const earlier = freeFrom(tasks, id, minutes, target, -1)
  if (later === null || earlier === null) return later ?? earlier
  return later - target <= target - earlier ? later : earlier
}

/** The first free start that is not over yet, or any free one when the evening is full. */
export const nextFree = (tasks: Tasks, id: string | null, minutes: number, now: number) => {
  const from = snap(Math.ceil(now / STEP) * STEP, minutes)
  return freeFrom(tasks, id, minutes, from, 1) ?? nearestFree(tasks, id, minutes, from)
}

export type Action =
  | { readonly type: "tick"; readonly real: number }
  | { readonly type: "speed"; readonly speed: number }
  | { readonly type: "add"; readonly id: string; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Partial<Draft> }
  | { readonly type: "toggle"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "place"; readonly id: string }
  | { readonly type: "hover"; readonly id: string; readonly minute: number | null }
  | { readonly type: "nudge"; readonly steps: number }
  | { readonly type: "drop" }
  | { readonly type: "cancel" }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }

const patch = (tasks: Tasks, id: string, change: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...change } : task))

/** The preview of putting a task down at a minute, by the planner's rule for taken slots. */
const previewAt = (
  state: State,
  task: Task,
  wanted: number,
  via: Preview["via"],
): Preview | null => {
  if (state.strict) {
    const start = snap(wanted, task.minutes)
    const clash = clashAt(state.tasks, task.id, start, task.minutes)
    return { id: task.id, start, via, clash: clash?.title ?? null }
  }
  const start = nearestFree(state.tasks, task.id, task.minutes, wanted)
  return start === null ? null : { id: task.id, start, via, clash: null }
}

/** Moves the clock on and, while a timer runs, credits the time to its task and its session. */
const tick = (state: State, real: number): State => {
  const passed = Math.max(0, real - state.real) * state.speed
  const now = state.now + passed
  const moved = { ...state, now, real }
  const timer = state.timer
  const task = state.tasks.find(({ id }) => id === timer?.taskId)
  if (timer?.status !== "running" || task === undefined) return moved
  const left = task.minutes * 60 - task.focused
  const spent = Math.min(left, passed / 1000)
  const last = state.sessions.at(-1)
  return {
    ...moved,
    tasks: patch(state.tasks, task.id, { focused: task.focused + spent }),
    sessions:
      last === undefined
        ? state.sessions
        : [...state.sessions.slice(0, -1), { ...last, end: withinDay(minuteOfDay(now)) }],
    timer: spent < left ? timer : { ...timer, status: "up" },
  }
}

const withoutTimer = (state: State, id: string) => (state.timer?.taskId === id ? null : state.timer)

export const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.real)
    case "speed":
      return { ...state, speed: action.speed }
    case "add":
      return {
        ...state,
        tasks: [...state.tasks, { ...action.draft, id: action.id, done: false, focused: 0 }],
        selected: action.id,
      }
    case "edit":
      return {
        ...state,
        tasks: patch(state.tasks, action.id, action.draft),
        timer:
          state.timer?.taskId === action.id && state.timer.status === "up"
            ? { ...state.timer, status: "paused" }
            : state.timer,
      }
    case "toggle": {
      const task = state.tasks.find(({ id }) => id === action.id)
      if (task === undefined) return state
      return {
        ...state,
        tasks: patch(state.tasks, task.id, { done: !task.done }),
        timer: withoutTimer(state, task.id),
        preview: null,
      }
    }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter(({ id }) => id !== action.id),
        sessions: state.sessions.filter(({ taskId }) => taskId !== action.id),
        timer: withoutTimer(state, action.id),
        selected: state.selected === action.id ? null : state.selected,
        preview: null,
      }
    case "restore": {
      const { task } = action
      const taken =
        task.start !== null && clashAt(state.tasks, task.id, task.start, task.minutes) !== undefined
      return { ...state, tasks: [...state.tasks, taken ? { ...task, start: null } : task] }
    }
    case "select":
      return { ...state, selected: action.id }
    case "place": {
      const task = state.tasks.find(({ id }) => id === action.id)
      if (task === undefined) return state
      const start =
        task.start ?? nextFree(state.tasks, task.id, task.minutes, minuteOfDay(state.now))
      return start === null
        ? state
        : { ...state, preview: { id: task.id, start, via: "keys", clash: null } }
    }
    case "hover": {
      const task = state.tasks.find(({ id }) => id === action.id)
      if (task === undefined || action.minute === null) return { ...state, preview: null }
      const via = state.preview?.via ?? "pointer"
      return { ...state, preview: previewAt(state, task, action.minute, via) }
    }
    case "nudge": {
      const { preview } = state
      const task = state.tasks.find(({ id }) => id === preview?.id)
      if (preview === null || task === undefined) return state
      const wanted = snap(preview.start + action.steps * STEP, task.minutes)
      if (state.strict) return { ...state, preview: previewAt(state, task, wanted, "keys") }
      const direction = action.steps > 0 ? 1 : -1
      const start = freeFrom(state.tasks, task.id, task.minutes, wanted, direction)
      return start === null ? state : { ...state, preview: { ...preview, start } }
    }
    case "drop": {
      const { preview } = state
      if (preview === null) return state
      if (preview.clash !== null)
        return preview.via === "keys" ? state : { ...state, preview: null }
      return {
        ...state,
        tasks: patch(state.tasks, preview.id, { start: preview.start }),
        selected: preview.id,
        preview: null,
      }
    }
    case "cancel":
      return { ...state, preview: null }
    case "start": {
      const now = withinDay(minuteOfDay(state.now))
      const resumed = state.timer?.taskId === action.id && state.timer.status === "paused"
      return {
        ...state,
        timer: { taskId: action.id, status: "running" },
        selected: action.id,
        preview: null,
        sessions: [...state.sessions, { taskId: action.id, start: now, end: now }],
        tasks: resumed ? state.tasks : patch(state.tasks, action.id, { done: false }),
      }
    }
    case "pause":
      return state.timer === null
        ? state
        : { ...state, timer: { ...state.timer, status: "paused" } }
    case "stop":
      return { ...state, timer: null }
  }
}
