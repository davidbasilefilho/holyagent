"use client"

import { useEffect, useReducer } from "react"

import {
  type CategoryId,
  DAY_END,
  EXAMPLE_TASKS,
  type Minute,
  OPENING_TIME,
  PAST_DAYS,
  type PastDay,
  SLOT,
  type Task,
  TODAY,
} from "./data"
import { blocker, clampToDay, clock, nearestFree, nextFree, snap, span, stepFree } from "./time"

/** What the form gives for a new or an edited task. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly duration: number
  readonly start: Minute | null
}

/** A task on its way to a place on the timeline, dragged or moved with the keyboard. */
export interface Placing {
  readonly taskId: string
  /** Where it would land now, or null while the pointer is off the timeline. */
  readonly start: Minute | null
  /** The title of the task in the way; only a strict planner lets a preview overlap. */
  readonly blockedBy: string | null
  /** Whether a pointer holds it. */
  readonly held: boolean
}

export interface Notice {
  readonly id: number
  readonly text: string
  readonly tone: "info" | "problem"
  readonly undoable: boolean
}

export interface Session {
  readonly taskId: string
  readonly running: boolean
}

interface PlannerState {
  readonly tasks: ReadonlyArray<Task>
  /** Seconds since midnight. */
  readonly now: number
  readonly session: Session | null
  /** Whether the clock runs sixty times faster, to watch a session pass. */
  readonly fast: boolean
  readonly selectedId: string | null
  readonly placing: Placing | null
  readonly notice: Notice | null
  /** The tasks before the last change that can be undone. */
  readonly before: ReadonlyArray<Task> | null
  readonly added: number
  readonly notices: number
  /** Whether a task that would overlap is refused instead of moved to the nearest free place. */
  readonly strict: boolean
}

type Action =
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "update"; readonly id: string; readonly draft: Draft }
  | {
      readonly type: "remove" | "toggleDone" | "unschedule" | "start" | "extend"
      readonly id: string
    }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "schedule"; readonly id: string; readonly start: Minute }
  | { readonly type: "pause" | "resume" | "stop" | "undo" | "toggleFast" | "cancel" | "commit" }
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "begin"; readonly id: string; readonly held: boolean }
  | { readonly type: "aim"; readonly wanted: Minute | null }
  | { readonly type: "nudge"; readonly delta: number }
  | { readonly type: "say"; readonly text: string; readonly tone: Notice["tone"] }
  | { readonly type: "clearNotice"; readonly id: number }

const say = (
  state: PlannerState,
  text: string,
  { undoable = false, tone = "info" as Notice["tone"] } = {},
): PlannerState => ({
  ...state,
  notices: state.notices + 1,
  notice: { id: state.notices + 1, text, tone, undoable },
})

/** Changes one task and keeps the tasks as they were, so the change can be undone. */
const change = (state: PlannerState, id: string, patch: Partial<Task>): PlannerState => ({
  ...state,
  before: state.tasks,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)),
})

const sessionWithout = (state: PlannerState, id: string) =>
  state.session?.taskId === id ? null : state.session

/** The quarter of an hour the present moment falls in. */
const presentSlot = (state: PlannerState) => Math.floor(state.now / 60 / SLOT) * SLOT

const place = (state: PlannerState, task: Task, start: Minute): PlannerState => {
  const inTheWay = blocker(state.tasks, task.id, start, task.duration)
  if (inTheWay !== undefined)
    return say(state, `${task.title} does not fit there: it overlaps ${inTheWay.title}.`, {
      tone: "problem",
    })
  if (task.start === start) return { ...state, placing: null, selectedId: task.id }
  return say(
    { ...change(state, task.id, { start }), placing: null, selectedId: task.id },
    `${task.title} is set for ${span(start, task.duration)}.`,
    { undoable: true },
  )
}

const tick = (state: PlannerState, seconds: number): PlannerState => {
  const now = Math.min(DAY_END * 60 - 1, state.now + seconds)
  const { session } = state
  if (session === null || !session.running) return { ...state, now }
  const task = state.tasks.find(({ id }) => id === session.taskId)
  if (task === undefined) return { ...state, now, session: null }
  const goal = task.duration * 60
  const focused = Math.min(goal, task.focused + seconds)
  const next = {
    ...state,
    now,
    tasks: state.tasks.map((other) => (other === task ? { ...task, focused } : other)),
  }
  return focused < goal
    ? next
    : say(
        { ...next, session: null, fast: false, selectedId: task.id },
        `The time planned for ${task.title} is up. Mark it done or add 15 minutes.`,
      )
}

const reduce = (state: PlannerState, action: Action): PlannerState => {
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "add": {
      const id = `new-${state.added + 1}`
      return say(
        {
          ...state,
          added: state.added + 1,
          before: state.tasks,
          tasks: [...state.tasks, { ...action.draft, id, focused: 0, done: false }],
          selectedId: id,
        },
        action.draft.start === null
          ? `${action.draft.title} is added to the waiting tasks.`
          : `${action.draft.title} is added at ${span(action.draft.start, action.draft.duration)}.`,
        { undoable: true },
      )
    }
    case "update":
      return say(change(state, action.id, action.draft), `${action.draft.title} is saved.`, {
        undoable: true,
      })
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      return say(
        {
          ...state,
          before: state.tasks,
          tasks: state.tasks.filter((other) => other !== task),
          session: sessionWithout(state, task.id),
          selectedId: state.selectedId === task.id ? null : state.selectedId,
          placing: state.placing?.taskId === task.id ? null : state.placing,
        },
        `${task.title} is removed.`,
        { undoable: true },
      )
    }
    case "toggleDone": {
      const task = find(action.id)
      if (task === undefined) return state
      return say(
        {
          ...change(state, task.id, { done: !task.done }),
          session: sessionWithout(state, task.id),
          placing: state.placing?.taskId === task.id ? null : state.placing,
        },
        task.done ? `${task.title} is open again.` : `${task.title} is done.`,
        { undoable: true },
      )
    }
    case "unschedule": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return { ...state, placing: null }
      return say(
        {
          ...change(state, task.id, { start: null }),
          session: sessionWithout(state, task.id),
          placing: null,
        },
        `${task.title} is back with the waiting tasks.`,
        { undoable: true },
      )
    }
    case "schedule": {
      const task = find(action.id)
      return task === undefined ? state : place(state, task, action.start)
    }
    case "undo": {
      if (state.before === null) return state
      // Focus gained since the change stays: undoing a move must not take minutes away.
      const tasks = state.before.map((task) => ({
        ...task,
        focused: find(task.id)?.focused ?? task.focused,
      }))
      const has = (id: string | null | undefined) => tasks.some((task) => task.id === id)
      return say(
        {
          ...state,
          tasks,
          before: null,
          placing: null,
          session: has(state.session?.taskId) ? state.session : null,
          selectedId: has(state.selectedId) ? state.selectedId : null,
        },
        "The last change is undone.",
      )
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "start": {
      const task = find(action.id)
      if (task === undefined || task.done) return state
      if (task.focused >= task.duration * 60)
        return say(state, `The time planned for ${task.title} is used. Add 15 minutes to go on.`, {
          tone: "problem",
        })
      const focusing = {
        ...state,
        session: { taskId: task.id, running: true },
        selectedId: task.id,
        placing: null,
      }
      const start =
        task.start === null
          ? nextFree(state.tasks, task.id, presentSlot(state), task.duration)
          : task.start
      if (task.start !== null || start === null) return say(focusing, `Focusing on ${task.title}.`)
      return say(
        { ...focusing, before: state.tasks, tasks: change(state, task.id, { start }).tasks },
        `Focusing on ${task.title}, set for ${span(start, task.duration)}.`,
      )
    }
    case "extend": {
      const task = find(action.id)
      if (task === undefined) return state
      const duration = task.duration + SLOT
      const inTheWay =
        task.start === null ? undefined : blocker(state.tasks, task.id, task.start, duration)
      if (inTheWay !== undefined || (task.start !== null && task.start + duration > DAY_END))
        return say(state, `There is no room after ${task.title} for 15 more minutes.`, {
          tone: "problem",
        })
      return say(change(state, task.id, { duration }), `${task.title} has 15 more minutes.`, {
        undoable: true,
      })
    }
    case "pause":
      return state.session === null
        ? state
        : say({ ...state, session: { ...state.session, running: false } }, "The timer is paused.")
    case "resume":
      return state.session === null
        ? state
        : say({ ...state, session: { ...state.session, running: true } }, "The timer runs again.")
    case "stop": {
      if (state.session === null) return state
      const task = find(state.session.taskId)
      return say(
        { ...state, session: null, fast: false, selectedId: state.session.taskId },
        `The timer is stopped. ${Math.round((task?.focused ?? 0) / 60)} of ${task?.duration ?? 0} minutes are focused.`,
      )
    }
    case "toggleFast":
      return { ...state, fast: !state.fast }
    case "begin": {
      const task = find(action.id)
      if (task === undefined) return state
      const start = task.start ?? nextFree(state.tasks, task.id, presentSlot(state), task.duration)
      if (start === null && !action.held)
        return say(state, `The day has no room left for ${task.title}.`, { tone: "problem" })
      return {
        ...state,
        placing: {
          taskId: task.id,
          start: action.held ? null : start,
          blockedBy: null,
          held: action.held,
        },
      }
    }
    case "aim": {
      const { placing } = state
      const task = placing === null ? undefined : find(placing.taskId)
      if (placing === null || task === undefined) return state
      const { wanted } = action
      const start =
        wanted === null
          ? null
          : state.strict
            ? clampToDay(snap(wanted), task.duration)
            : nearestFree(state.tasks, task.id, wanted, task.duration)
      if (start === placing.start) return state
      const blockedBy =
        start === null ? null : (blocker(state.tasks, task.id, start, task.duration)?.title ?? null)
      return { ...state, placing: { ...placing, start, blockedBy } }
    }
    case "nudge": {
      const { placing } = state
      const task = placing === null ? undefined : find(placing.taskId)
      if (placing === null || placing.start === null || task === undefined) return state
      const start = state.strict
        ? clampToDay(placing.start + action.delta, task.duration)
        : stepFree(state.tasks, task.id, placing.start, task.duration, action.delta)
      const blockedBy = blocker(state.tasks, task.id, start, task.duration)?.title ?? null
      return { ...state, placing: { ...placing, start, blockedBy } }
    }
    case "commit": {
      const { placing } = state
      const task = placing === null ? undefined : find(placing.taskId)
      if (placing === null || task === undefined) return state
      if (placing.start === null) return { ...state, placing: null }
      const placed = place(state, task, placing.start)
      return placing.held ? { ...placed, placing: null } : placed
    }
    case "cancel":
      return { ...state, placing: null }
    case "say":
      return say(state, action.text, { tone: action.tone })
    case "clearNotice":
      return state.notice?.id === action.id ? { ...state, notice: null } : state
  }
}

/** One day of the weekly review, with its sums in minutes. */
export interface DaySummary extends PastDay {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly total: number
  readonly today: boolean
}

const summary = (day: PastDay, today: boolean): DaySummary => ({
  ...day,
  planned: day.tasks.reduce((sum, task) => sum + task.duration, 0),
  focused: day.tasks.reduce((sum, task) => sum + task.focused, 0) / 60,
  done: day.tasks.filter((task) => task.done).length,
  total: day.tasks.length,
  today,
})

const byStart = (one: Task, other: Task) => (one.start ?? 0) - (other.start ?? 0)

const PAST = PAST_DAYS.map((day) => summary(day, false))

const NOTICE_MS = 10_000

export interface PlannerOptions {
  readonly strict?: boolean
  readonly selectedId?: string | null
}

/** The state of one Tide: the day, the timer that runs against it and the week it adds up to. */
export const usePlanner = ({ strict = false, selectedId = null }: PlannerOptions = {}) => {
  const [state, dispatch] = useReducer(reduce, {
    tasks: EXAMPLE_TASKS,
    now: OPENING_TIME,
    session: null,
    fast: false,
    selectedId,
    placing: null,
    notice: null,
    before: null,
    added: 0,
    notices: 0,
    strict,
  })
  const { tasks, session, notice } = state
  const running = session?.running === true
  const speed = running && state.fast ? 60 : 1

  useEffect(() => {
    let last = performance.now()
    const timer = setInterval(
      () => {
        const time = performance.now()
        dispatch({ type: "tick", seconds: ((time - last) / 1000) * speed })
        last = time
      },
      speed === 1 ? 1000 : 100,
    )
    return () => clearInterval(timer)
  }, [running, speed])

  const noticeId = notice?.id
  useEffect(() => {
    if (noticeId === undefined) return undefined
    const timer = setTimeout(() => dispatch({ type: "clearNotice", id: noticeId }), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [noticeId])

  const scheduled = tasks.filter((task) => task.start !== null).toSorted(byStart)
  const waiting = tasks
    .filter((task) => task.start === null)
    .toSorted((one, other) => Number(one.done) - Number(other.done))
  const minute = state.now / 60
  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const open = scheduled.filter((task) => !task.done)
  const focusTask =
    find(session?.taskId) ??
    find(state.selectedId) ??
    open.find((task) => (task.start ?? 0) + task.duration > minute) ??
    open[0] ??
    waiting.find((task) => !task.done)
  const today = summary(
    { id: "sun", name: TODAY.weekday, short: TODAY.short, date: TODAY.date, tasks: scheduled },
    true,
  )
  return {
    ...state,
    minute,
    running,
    scheduled,
    waiting,
    /** The task the timer runs on, or would run on: the selected one, else what is due now. */
    focusTask,
    selected: find(state.selectedId),
    placingTask: find(state.placing?.taskId),
    /** What comes after the task in focus. */
    upNext: open.filter(
      (task) => task.id !== focusTask?.id && (task.start ?? 0) + task.duration > minute,
    ),
    today,
    week: [...PAST, today],
    dispatch,
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** The sums of the week, in minutes and tasks. */
export const weekTotals = (week: ReadonlyArray<DaySummary>) => ({
  planned: week.reduce((sum, day) => sum + day.planned, 0),
  focused: week.reduce((sum, day) => sum + day.focused, 0),
  done: week.reduce((sum, day) => sum + day.done, 0),
  total: week.reduce((sum, day) => sum + day.total, 0),
})

/** Minutes of focus per category, the longest first. */
export const focusByCategory = (week: ReadonlyArray<DaySummary>) => {
  const sums = new Map<CategoryId, number>()
  for (const task of week.flatMap((day) => day.tasks))
    sums.set(task.category, (sums.get(task.category) ?? 0) + task.focused / 60)
  return [...sums]
    .map(([category, minutes]) => ({ category, minutes }))
    .toSorted((one, other) => other.minutes - one.minutes)
}

/** Says where a preview would land, for a screen reader and for the readouts. */
export const describePlacing = ({ placing, placingTask }: Planner) => {
  if (placing === null || placingTask === undefined || placing.start === null) return ""
  const where = `${clock(placing.start)} to ${clock(placing.start + placingTask.duration)}`
  return placing.blockedBy === null ? where : `${where}, overlaps ${placing.blockedBy}`
}
