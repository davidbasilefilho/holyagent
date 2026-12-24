import {
  type CategoryId,
  DAY_END,
  DAY_START,
  OPENING,
  PAST,
  type PastTask,
  STEP,
  type Task,
  TASKS,
} from "./data"
import { clock } from "./time"

/** What the add and edit forms fill in. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

export interface TideState {
  readonly tasks: ReadonlyArray<Task>
  /** The time of day in seconds from midnight. */
  readonly now: number
  /** The task the timer is on, running or paused. */
  readonly activeId: string | null
  readonly running: boolean
  /** Seconds of the example day that pass in one real second. */
  readonly pace: number
  readonly nextNumber: number
}

export const INITIAL: TideState = {
  tasks: TASKS,
  now: OPENING,
  activeId: null,
  running: false,
  pace: 1,
  nextNumber: TASKS.length + 1,
}

export const FAST = 60

export type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "pace"; readonly pace: number }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | { readonly type: "place"; readonly id: string; readonly start: number | null }
  | { readonly type: "done"; readonly id: string; readonly done: boolean }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

/** A start inside the day, on a quarter of an hour, for a task of this length. */
export const fitToDay = (start: number, minutes: number) =>
  clamp(snap(start), DAY_START, DAY_END - minutes)

type Slot = Pick<Task, "minutes"> & { readonly id: string | null }

/** The task that already holds part of the slot, if there is one. */
export const clashAt = (tasks: ReadonlyArray<Task>, slot: Slot, start: number) =>
  tasks.find(
    (task) =>
      task.start !== null &&
      task.id !== slot.id &&
      start < task.start + task.minutes &&
      task.start < start + slot.minutes,
  )

/** Why a slot cannot be taken, in words. */
export const clashReason = (task: Task) =>
  `Overlaps ${task.title}, ${clock(task.start ?? 0)} to ${clock((task.start ?? 0) + task.minutes)}`

/** The first free start at or after `from`, or before it when `direction` is -1. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  slot: Slot,
  from: number,
  direction: 1 | -1 = 1,
) => {
  for (
    let start = fitToDay(from, slot.minutes);
    start >= DAY_START && start + slot.minutes <= DAY_END;
    start += STEP * direction
  )
    if (clashAt(tasks, slot, start) === undefined) return start
  return undefined
}

/** The free start closest to `wanted`, no further than an hour away. */
export const nearestFree = (tasks: ReadonlyArray<Task>, slot: Slot, wanted: number) => {
  const from = fitToDay(wanted, slot.minutes)
  const free = [nextFree(tasks, slot, from, 1), nextFree(tasks, slot, from, -1)]
    .filter((start) => start !== undefined)
    .toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]
  return free !== undefined && Math.abs(free - wanted) <= 60 ? free : undefined
}

/** The first free start from the present moment on, else anywhere in the day. */
export const firstFree = (state: TideState, slot: Slot) =>
  nextFree(state.tasks, slot, Math.ceil(state.now / 60 / STEP) * STEP) ??
  nextFree(state.tasks, slot, DAY_START)

const change = (state: TideState, id: string, patch: Partial<Task>): TideState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)),
})

const stopped = (state: TideState, id: string): TideState =>
  state.activeId === id ? { ...state, activeId: null, running: false } : state

export const reduce = (state: TideState, action: Action): TideState => {
  switch (action.type) {
    case "tick": {
      const now = Math.min(state.now + action.seconds, 24 * 3600 - 1)
      const passed = now - state.now
      const next = { ...state, now }
      if (!state.running || state.activeId === null) return next
      return {
        ...next,
        tasks: state.tasks.map((task) =>
          task.id === state.activeId ? { ...task, focused: task.focused + passed } : task,
        ),
      }
    }
    case "pace":
      return { ...state, pace: action.pace }
    case "add":
      return {
        ...state,
        nextNumber: state.nextNumber + 1,
        tasks: [
          ...state.tasks,
          {
            ...action.draft,
            id: `task-${state.nextNumber}`,
            number: state.nextNumber,
            focused: 0,
            done: false,
          },
        ],
      }
    case "edit": {
      const next = change(state, action.id, action.draft)
      return action.draft.start === null ? stopped(next, action.id) : next
    }
    case "remove":
      return stopped(
        { ...state, tasks: state.tasks.filter((task) => task.id !== action.id) },
        action.id,
      )
    case "restore": {
      if (state.tasks.some((task) => task.id === action.task.id)) return state
      const taken =
        action.task.start !== null &&
        clashAt(state.tasks, action.task, action.task.start) !== undefined
      return {
        ...state,
        tasks: state.tasks.toSpliced(
          action.index,
          0,
          taken ? { ...action.task, start: null } : action.task,
        ),
      }
    }
    case "place": {
      const next = change(state, action.id, { start: action.start })
      return action.start === null ? stopped(next, action.id) : next
    }
    case "done":
      return action.done
        ? stopped(change(state, action.id, { done: true }), action.id)
        : change(state, action.id, { done: false })
    case "start": {
      const task = state.tasks.find((candidate) => candidate.id === action.id)
      if (task === undefined) return state
      const start = task.start ?? firstFree(state, task) ?? null
      return {
        ...change(state, action.id, { start, done: false }),
        activeId: action.id,
        running: true,
      }
    }
    case "pause":
      return { ...state, running: false }
    case "stop":
      return { ...state, activeId: null, running: false }
  }
}

/** A task that has its place in the day. */
export type Scheduled = Task & { readonly start: number }

export const scheduled = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((task): task is Scheduled => task.start !== null)
    .toSorted((a, b) => a.start - b.start)

/** The tasks without a time, the finished ones last. */
export const waiting = (tasks: ReadonlyArray<Task>) =>
  tasks.filter((task) => task.start === null).toSorted((a, b) => Number(a.done) - Number(b.done))

/** Focus over plan, from 0 to 1. */
export const share = (task: Pick<Task, "focused" | "minutes">) =>
  Math.min(1, task.focused / 60 / task.minutes)

export const sum = (values: ReadonlyArray<number>) =>
  values.reduce((total, value) => total + value, 0)

/** The task the timer is on, else the one the person chose, else the one that is due. */
export const subject = (state: TideState, selectedId: string | null) => {
  const byId = (id: string | null) => state.tasks.find((task) => task.id === id)
  const open = scheduled(state.tasks).filter((task) => !task.done)
  return (
    byId(state.activeId) ??
    byId(selectedId) ??
    open.find((task) => task.start + task.minutes > state.now / 60) ??
    open[0] ??
    waiting(state.tasks).find((task) => !task.done)
  )
}

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

export interface Day extends Totals {
  readonly date: Date
  readonly today: boolean
  readonly items: ReadonlyArray<PastTask>
}

const totals = (items: ReadonlyArray<PastTask>): Totals => ({
  planned: sum(items.map((item) => item.minutes)),
  focused: sum(items.map((item) => item.focused)),
  done: items.filter((item) => item.done).length,
  count: items.length,
})

/** Today so far, in the shape of a past day: everything that has a place in the day. */
const todayItems = (tasks: ReadonlyArray<Task>): ReadonlyArray<PastTask> =>
  scheduled(tasks).map(({ title, category, start, minutes, focused, done }) => ({
    title,
    category,
    start,
    minutes,
    focused: focused / 60,
    done,
  }))

export const todayTotals = (tasks: ReadonlyArray<Task>) => totals(todayItems(tasks))

/** The past seven days, today last and live. */
export const weekOf = (tasks: ReadonlyArray<Task>, today: Date): ReadonlyArray<Day> =>
  Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - 6 + index)
    const isToday = index === 6
    const items = isToday ? todayItems(tasks) : (PAST[date.getDay()] ?? [])
    return { date, today: isToday, items, ...totals(items) }
  })

/** The seven days as one. */
export const weekTotals = (days: ReadonlyArray<Day>) => totals(days.flatMap((day) => day.items))

/** Minutes of focus in each category over the days, the largest first. */
export const focusByCategory = (days: ReadonlyArray<Day>) => {
  const items = days.flatMap((day) => day.items)
  return [...new Set(items.map((item) => item.category))]
    .map((category) => ({
      category,
      focused: sum(items.filter((item) => item.category === category).map((item) => item.focused)),
    }))
    .toSorted((a, b) => b.focused - a.focused)
}

/** What the timer does, said once at each change for people who cannot see it. */
export const timerWords = (state: TideState) => {
  const task = state.tasks.find(({ id }) => id === state.activeId)
  if (task === undefined) return ""
  if (task.focused >= task.minutes * 60) return `The planned time for ${task.title} is used up`
  return state.running ? `Focus is running on ${task.title}` : `Focus is paused on ${task.title}`
}

/** A timer reading: the seconds left, or how far past the plan it runs. */
export const reading = (task: Pick<Task, "focused" | "minutes">) => {
  const left = task.minutes * 60 - Math.floor(task.focused)
  return { left, over: left < 0 }
}

/** The day with the most focus. */
export const bestDay = (days: ReadonlyArray<Day>) =>
  days.toSorted((a, b) => b.focused - a.focused)[0]
