import { type CategoryId, DAY_END, DAY_START, OPENED_AT, SLOT, type Task, TASKS } from "./data"

/** The rules of the plan, free of React: what fits where, and what each action does to the day. */

export type TimerStatus = "running" | "paused" | "finished"

export interface Timer {
  readonly taskId: string
  readonly status: TimerStatus
}

export interface PlanState {
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  readonly selectedId: string | null
  /** The time of day in seconds after midnight. */
  readonly now: number
  /** Whether a running timer goes sixty times faster, to see a session pass in a minute. */
  readonly fast: boolean
}

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly duration: number
  readonly start: number | null
}

export const INITIAL: PlanState = {
  tasks: TASKS,
  timer: null,
  selectedId: "guide",
  now: OPENED_AT,
  fast: false,
}

type Tasks = ReadonlyArray<Task>

/** The task already lying where another would go, if there is one. */
export const blockerAt = (tasks: Tasks, id: string | null, start: number, duration: number) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + duration &&
      start < task.start + task.duration,
  )

const inDay = (start: number, duration: number) => start >= DAY_START && start + duration <= DAY_END

export const fits = (tasks: Tasks, id: string | null, start: number, duration: number) =>
  inDay(start, duration) && blockerAt(tasks, id, start, duration) === undefined

/** Every start in the day, as a list. */
export const STARTS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / SLOT },
  (_, index) => DAY_START + index * SLOT,
)

/** The free start closest to `target`, or null when the day has no room of that length. */
export const nearestFree = (tasks: Tasks, id: string | null, target: number, duration: number) =>
  STARTS.filter((start) => fits(tasks, id, start, duration)).reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - target) < Math.abs(best - target) ? start : best,
    null,
  )

/** The first free start before or after `from`, or null at the end of the day. */
export const freeFrom = (
  tasks: Tasks,
  id: string | null,
  from: number,
  duration: number,
  direction: 1 | -1,
) => {
  for (let start = from; inDay(start, duration); start += direction * SLOT)
    if (fits(tasks, id, start, duration)) return start
  return null
}

export const clampStart = (start: number, duration: number) =>
  Math.min(DAY_END - duration, Math.max(DAY_START, start))

export type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly task: Task }
  | { readonly type: "change"; readonly id: string; readonly change: Partial<Task> }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "focus"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "stop" }
  | { readonly type: "fast"; readonly on: boolean }

const changed = (tasks: Tasks, id: string, change: (task: Task) => Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...change(task) } : task))

const isFull = (task: Task) => task.focused >= task.duration * 60

export const reduce = (state: PlanState, action: Action): PlanState => {
  switch (action.type) {
    case "tick": {
      const now = Math.min(state.now + action.seconds, DAY_END * 60)
      if (state.timer?.status !== "running") return { ...state, now }
      const { taskId } = state.timer
      const tasks = changed(state.tasks, taskId, (task) => ({
        focused: Math.min(task.focused + action.seconds, task.duration * 60),
      }))
      const over = tasks.some((task) => task.id === taskId && isFull(task))
      return { ...state, now, tasks, timer: over ? { taskId, status: "finished" } : state.timer }
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "add":
      return { ...state, tasks: [...state.tasks, action.task], selectedId: action.task.id }
    case "change": {
      const tasks = changed(state.tasks, action.id, () => action.change)
      const task = tasks.find(({ id }) => id === action.id)
      if (state.timer?.taskId !== action.id || task === undefined) return { ...state, tasks }
      if (task.done) return { ...state, tasks, timer: null }
      // A longer plan gives a finished timer time again; a shorter one can use it up.
      const status = isFull(task)
        ? "finished"
        : state.timer.status === "finished"
          ? "paused"
          : state.timer.status
      return { ...state, tasks, timer: { taskId: action.id, status } }
    }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
        timer: state.timer?.taskId === action.id ? null : state.timer,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case "restore": {
      const { task } = action
      const start =
        task.start !== null && fits(state.tasks, task.id, task.start, task.duration)
          ? task.start
          : null
      const rest = state.tasks.filter(({ id }) => id !== task.id)
      return { ...state, tasks: [...rest, { ...task, start }], selectedId: task.id }
    }
    case "focus": {
      const task = state.tasks.find(({ id }) => id === action.id)
      if (task === undefined) return state
      // A waiting task that is started takes the slot of the present moment, or the next free one.
      const slot = Math.floor(state.now / 60 / SLOT) * SLOT
      const start = task.start ?? freeFrom(state.tasks, task.id, slot, task.duration, 1)
      return {
        ...state,
        tasks: changed(state.tasks, task.id, () => ({ start, done: false })),
        selectedId: task.id,
        timer: { taskId: task.id, status: isFull(task) ? "finished" : "running" },
      }
    }
    case "pause":
      return state.timer === null
        ? state
        : { ...state, timer: { ...state.timer, status: "paused" } }
    case "resume":
      return state.timer === null
        ? state
        : { ...state, timer: { ...state.timer, status: "running" } }
    case "stop":
      return { ...state, timer: null }
    case "fast":
      return { ...state, fast: action.on }
  }
}

/** The scheduled tasks in order of time. */
export const agendaOf = (tasks: Tasks) =>
  tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)

export type ScheduledTask = ReturnType<typeof agendaOf>[number]

/** The tasks with no place in the day, the ones still to do first. */
export const waitingOf = (tasks: Tasks) =>
  tasks.filter((task) => task.start === null).toSorted((a, b) => Number(a.done) - Number(b.done))
