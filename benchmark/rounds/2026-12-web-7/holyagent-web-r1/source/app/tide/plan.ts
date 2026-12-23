import {
  CATEGORIES,
  type Category,
  DAY_END,
  DAY_START,
  type DayRecord,
  type DayTask,
  FIRST_NOW_SEC,
  FIRST_SESSIONS,
  FIRST_TASKS,
  PAST_DAYS,
  type Session,
  STEP,
  type Task,
  TODAY,
} from "./data"
import { clock } from "./time"

/** The rules of the plan, free of React: where a task fits, what the timer does and how a week adds up. */

export interface PlanState {
  readonly tasks: ReadonlyArray<Task>
  /** The clock of the example day, in seconds after midnight. */
  readonly nowSec: number
  readonly active: { readonly taskId: string; readonly running: boolean } | null
  readonly sessions: ReadonlyArray<Session>
  /** How many seconds of the day pass in one real second while the timer runs. */
  readonly pace: number
}

export interface TaskDraft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

export type PlanAction =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "add"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "edit"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "schedule"; readonly id: string; readonly start: number | null }
  | { readonly type: "complete"; readonly id: string; readonly done: boolean }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "pace"; readonly pace: number }

export const FIRST_STATE: PlanState = {
  tasks: FIRST_TASKS,
  nowSec: FIRST_NOW_SEC,
  active: null,
  sessions: FIRST_SESSIONS,
  pace: 1,
}

export const snap = (minute: number) => Math.round(minute / STEP) * STEP

const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

/** Moves a start so the whole task stays inside the day. */
export const clampStart = (start: number, minutes: number) =>
  within(start, DAY_START, DAY_END - minutes)

/** The scheduled task that a slot would overlap, if there is one. */
export const findConflict = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

const isFree = (tasks: ReadonlyArray<Task>, id: string | null, start: number, minutes: number) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  findConflict(tasks, id, start, minutes) === undefined

/** The free slot closest to `target`, at most `reach` minutes away, or null when there is none. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  target: number,
  reach = DAY_END - DAY_START,
) => {
  const first = clampStart(snap(target), minutes)
  for (let offset = 0; offset <= reach; offset += STEP) {
    if (isFree(tasks, id, first + offset, minutes)) return first + offset
    if (isFree(tasks, id, first - offset, minutes)) return first - offset
  }
  return null
}

/** The first free slot at or after `from` (or before it, going backwards). */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  from: number,
  direction: 1 | -1 = 1,
) => {
  for (
    let start = from;
    start >= DAY_START && start + minutes <= DAY_END;
    start += STEP * direction
  )
    if (isFree(tasks, id, start, minutes)) return start
  return null
}

/** Why a slot cannot be taken, in one short sentence. */
export const conflictMessage = (task: Task) =>
  `Overlaps ${task.title} at ${clock(task.start ?? 0)}. Pick a free slot.`

/** A start that is still free, or null: an undo can come after another task took the slot. */
const freeOrWaiting = (tasks: ReadonlyArray<Task>, task: Task, start: number | null) =>
  start !== null && isFree(tasks, task.id, start, task.minutes) ? start : null

const change = (state: PlanState, id: string, update: (task: Task) => Task): PlanState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? update(task) : task)),
})

const tick = (state: PlanState, seconds: number): PlanState => {
  const nowSec = Math.min(state.nowSec + seconds, DAY_END * 60)
  const passed = nowSec - state.nowSec
  const { active } = state
  if (!active?.running) return { ...state, nowSec }
  const last = state.sessions.at(-1)
  return {
    ...change(state, active.taskId, (task) => ({ ...task, focusedSec: task.focusedSec + passed })),
    nowSec,
    active: nowSec >= DAY_END * 60 ? null : active,
    sessions: last ? [...state.sessions.slice(0, -1), { ...last, to: nowSec }] : state.sessions,
  }
}

const start = (state: PlanState, id: string): PlanState => {
  const task = state.tasks.find((candidate) => candidate.id === id)
  if (!task || (state.active?.taskId === id && state.active.running)) return state
  const nowMinute = Math.floor(state.nowSec / 60 / STEP) * STEP
  const slot = task.start ?? nextFree(state.tasks, id, task.minutes, nowMinute)
  return {
    ...change(state, id, (current) => ({ ...current, start: slot, done: false })),
    active: { taskId: id, running: true },
    sessions: [...state.sessions, { taskId: id, from: state.nowSec, to: state.nowSec }],
  }
}

export const reducePlan = (state: PlanState, action: PlanAction): PlanState => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "add":
      return {
        ...state,
        tasks: [...state.tasks, { id: action.id, ...action.draft, done: false, focusedSec: 0 }],
      }
    case "edit":
      return change(state, action.id, (task) => ({ ...task, ...action.draft }))
    case "schedule":
      return change(state, action.id, (task) => ({
        ...task,
        start: freeOrWaiting(state.tasks, task, action.start),
      }))
    case "complete":
      return {
        ...change(state, action.id, (task) => ({ ...task, done: action.done })),
        active: action.done && state.active?.taskId === action.id ? null : state.active,
      }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
        active: state.active?.taskId === action.id ? null : state.active,
      }
    case "restore":
      return {
        ...state,
        tasks: state.tasks.toSpliced(action.index, 0, {
          ...action.task,
          start: freeOrWaiting(state.tasks, action.task, action.task.start),
        }),
      }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.active ? { ...state, active: { ...state.active, running: false } } : state
    case "stop":
      return { ...state, active: null }
    case "pace":
      return { ...state, pace: action.pace }
  }
}

export const isScheduled = (task: Task): task is Task & { readonly start: number } =>
  task.start !== null

export type ScheduledTask = Task & { readonly start: number }

export const scheduledOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => !isScheduled(task))

/** The task the focus panel is about: the running one, the selected one, or what is due next. */
export const focusTaskOf = (state: PlanState, selectedId: string | null) => {
  const wanted = state.active?.taskId ?? selectedId
  const found = state.tasks.find((task) => task.id === wanted)
  if (found) return found
  const now = state.nowSec / 60
  const open = scheduledOf(state.tasks).filter((task) => !task.done)
  return open.find((task) => task.start + task.minutes > now) ?? open.at(-1) ?? null
}

export const remainingSec = (task: Task) => Math.max(0, task.minutes * 60 - task.focusedSec)

/** The focused share of a task's plan, from 0 to 1. */
export const shareOf = (task: Task) => Math.min(1, task.focusedSec / (task.minutes * 60))

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

export const totalsOf = (tasks: ReadonlyArray<DayTask>): Totals => ({
  planned: tasks.reduce((sum, task) => sum + task.minutes, 0),
  focused: tasks.reduce((sum, task) => sum + task.focused, 0),
  done: tasks.filter((task) => task.done).length,
  count: tasks.length,
})

export interface DaySummary extends DayRecord, Totals {
  readonly today: boolean
  /** The focused share of the day's plan, from 0 to 1. */
  readonly share: number
}

const summarize = (day: DayRecord, today: boolean): DaySummary => {
  const totals = totalsOf(day.tasks)
  return {
    ...day,
    ...totals,
    today,
    share: totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned),
  }
}

/** Today as a day of the week view: what is on the timeline, with the focus so far. */
export const todayRecord = (tasks: ReadonlyArray<Task>): DaySummary =>
  summarize(
    {
      id: "thu",
      weekday: TODAY.weekday,
      date: TODAY.date,
      tasks: scheduledOf(tasks).map(
        ({ title, category, start: from, minutes, focusedSec, done }) => ({
          title,
          category,
          start: from,
          minutes,
          focused: Math.floor(focusedSec / 60),
          done,
        }),
      ),
    },
    true,
  )

const PAST_SUMMARIES = PAST_DAYS.map((day) => summarize(day, false))

/** The past seven days, today included and counted as it goes. */
export const weekOf = (tasks: ReadonlyArray<Task>) => {
  const days = [...PAST_SUMMARIES, todayRecord(tasks)]
  const all = days.flatMap((day) => day.tasks)
  const totals = totalsOf(all)
  const categories = CATEGORIES.map((category) => ({
    category,
    focused: totalsOf(all.filter((task) => task.category === category)).focused,
  })).toSorted((a, b) => b.focused - a.focused)
  const best = days.reduce((top, day) => (day.focused > top.focused ? day : top))
  return { days, totals, categories, best }
}

export type Week = ReturnType<typeof weekOf>
