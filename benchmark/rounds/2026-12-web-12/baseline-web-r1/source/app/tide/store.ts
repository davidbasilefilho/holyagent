import { useEffect, useReducer } from "react"

import { readClock, useClock } from "./clock"
import {
  CATEGORIES,
  DAY_END,
  DAY_START,
  PAST_DAYS,
  type PastTask,
  type Session,
  SESSIONS,
  STEP,
  type Task,
  TASKS,
  TODAY,
} from "./data"
import { length, share, span } from "./time"

export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

/** What the user can change about the day, kept together so a removal can be undone whole. */
interface Plan {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
}

export interface Notice {
  readonly key: number
  readonly text: string
  readonly undo: Plan | null
  /** Whether the screen shows this already, so it only needs to be read out. */
  readonly quiet: boolean
}

interface State extends Plan {
  readonly selectedId: string | null
  readonly notice: Notice | null
  readonly serial: number
}

export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

type Action =
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "toggle"; readonly id: string; readonly now: number }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "start"; readonly id: string; readonly now: number }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }
  | { readonly type: "finish"; readonly id: string }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "say"; readonly text: string }
  | { readonly type: "undo" }
  | { readonly type: "dismiss" }

// Questions about a plan

/** The scheduled task that a span would overlap, or undefined when the span is free. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) =>
  tasks.find(
    (task) =>
      task.id !== exceptId &&
      task.start !== null &&
      start < task.start + task.minutes &&
      task.start < start + minutes,
  )

const fits = (tasks: ReadonlyArray<Task>, start: number, minutes: number, exceptId?: string) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  conflictAt(tasks, start, minutes, exceptId) === undefined

/** The first free start at or after `from`, or null when the rest of the day is full. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  minutes: number,
  from: number,
  exceptId?: string,
) => {
  for (let start = Math.floor(from / STEP) * STEP; start + minutes <= DAY_END; start += STEP)
    if (fits(tasks, start, minutes, exceptId)) return start
  return null
}

/** The free start closest to `around`, or null when the task fits nowhere. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  minutes: number,
  around: number,
  exceptId?: string,
) => {
  const center = Math.round(around / STEP) * STEP
  for (let offset = 0; offset <= DAY_END - DAY_START; offset += STEP) {
    if (fits(tasks, center + offset, minutes, exceptId)) return center + offset
    if (fits(tasks, center - offset, minutes, exceptId)) return center - offset
  }
  return null
}

/** The next free start before (-1) or after (1) `from`, or null when there is none that way. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  minutes: number,
  from: number,
  direction: 1 | -1,
  exceptId?: string,
) => {
  for (
    let start = from + direction * STEP;
    start >= DAY_START && start + minutes <= DAY_END;
    start += direction * STEP
  )
    if (fits(tasks, start, minutes, exceptId)) return start
  return null
}

const focusedSeconds = (sessions: ReadonlyArray<Session>, taskId: string, now: number) =>
  sessions.reduce(
    (total, session) =>
      session.taskId === taskId ? total + Math.max(0, (session.to ?? now) - session.from) : total,
    0,
  )

// Changes to the plan

const closeSessions = (sessions: ReadonlyArray<Session>, now: number) =>
  sessions
    .map((session) => (session.to === null ? { ...session, to: now } : session))
    .filter((session) => (session.to ?? now) > session.from)

const patch = (tasks: ReadonlyArray<Task>, id: string, change: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...change } : task))

const reduce = (state: State, action: Action): State => {
  const serial = state.serial + 1
  const say = (text: string, undo: Plan | null = null, quiet = false): Notice => ({
    key: serial,
    text,
    undo,
    quiet,
  })
  const plan: Plan = { tasks: state.tasks, sessions: state.sessions, timer: state.timer }
  const find = (id: string) => state.tasks.find((task) => task.id === id)

  switch (action.type) {
    case "add": {
      const task: Task = { ...action.draft, id: `task-${serial}`, done: false }
      const where =
        task.start === null ? "to the waiting tasks" : `at ${span(task.start, task.minutes)}`
      return {
        ...state,
        serial,
        tasks: [...state.tasks, task],
        selectedId: task.id,
        notice: say(`Added “${task.title}” ${where}.`),
      }
    }
    case "edit":
      return {
        ...state,
        serial,
        tasks: patch(state.tasks, action.id, action.draft),
        notice: say(`Saved “${action.draft.title}”.`, plan),
      }
    case "place": {
      const task = find(action.id)
      if (task === undefined || task.start === action.start) return state
      const blocker = conflictAt(state.tasks, action.start, task.minutes, task.id)
      if (blocker !== undefined)
        return {
          ...state,
          serial,
          notice: say(`“${task.title}” overlaps “${blocker.title}” there. It was not moved.`),
        }
      return {
        ...state,
        serial,
        tasks: patch(state.tasks, task.id, { start: action.start }),
        selectedId: task.id,
        notice: say(
          `${task.start === null ? "Scheduled" : "Moved"} “${task.title}” ${task.start === null ? "at" : "to"} ${span(action.start, task.minutes)}.`,
          plan,
        ),
      }
    }
    case "unschedule": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return state
      return {
        ...state,
        serial,
        tasks: patch(state.tasks, task.id, { start: null }),
        notice: say(`“${task.title}” is waiting again.`, plan),
      }
    }
    case "toggle": {
      const task = find(action.id)
      if (task === undefined) return state
      const timed = state.timer?.taskId === task.id && !task.done
      return {
        ...state,
        serial,
        tasks: patch(state.tasks, task.id, { done: !task.done }),
        sessions: timed ? closeSessions(state.sessions, action.now) : state.sessions,
        timer: timed ? null : state.timer,
        notice: say(task.done ? `“${task.title}” is open again.` : `Done: “${task.title}”.`),
      }
    }
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      return {
        ...state,
        serial,
        tasks: state.tasks.filter((other) => other.id !== task.id),
        sessions: state.sessions.filter((session) => session.taskId !== task.id),
        timer: state.timer?.taskId === task.id ? null : state.timer,
        selectedId: state.selectedId === task.id ? null : state.selectedId,
        notice: say(`Removed “${task.title}”.`, plan),
      }
    }
    case "start": {
      const task = find(action.id)
      if (task === undefined) return state
      if (state.timer?.taskId === task.id && state.timer.running) return state
      const left = task.minutes * 60 - focusedSeconds(state.sessions, task.id, action.now)
      if (left <= 0)
        return {
          ...state,
          serial,
          selectedId: task.id,
          notice: say(`“${task.title}” has no planned time left. Make it longer to go on.`),
        }
      const start = task.start ?? firstFree(state.tasks, task.minutes, action.now / 60, task.id)
      return {
        ...state,
        serial,
        tasks: patch(state.tasks, task.id, { start, done: false }),
        sessions: [
          ...closeSessions(state.sessions, action.now),
          { taskId: task.id, from: action.now, to: null },
        ],
        timer: { taskId: task.id, running: true },
        selectedId: task.id,
        notice: say(
          task.start === null && start !== null
            ? `Focus started on “${task.title}”, scheduled at ${span(start, task.minutes)}.`
            : `Focus started on “${task.title}”.`,
          null,
          task.start !== null || start === null,
        ),
      }
    }
    case "pause": {
      if (state.timer === null || !state.timer.running) return state
      return {
        ...state,
        serial,
        sessions: closeSessions(state.sessions, action.now),
        timer: { ...state.timer, running: false },
        notice: say("Focus paused.", null, true),
      }
    }
    case "stop": {
      if (state.timer === null) return state
      const task = find(state.timer.taskId)
      const minutes = focusedSeconds(state.sessions, state.timer.taskId, action.now) / 60
      return {
        ...state,
        serial,
        sessions: closeSessions(state.sessions, action.now),
        timer: null,
        notice: say(
          `Focus stopped. ${length(Math.floor(minutes))} kept on “${task?.title ?? "the task"}”.`,
        ),
      }
    }
    case "finish": {
      const task = find(action.id)
      const running = state.sessions.find((session) => session.to === null)
      if (task === undefined || running === undefined) return state
      const before = focusedSeconds(
        state.sessions.filter((session) => session.to !== null),
        task.id,
        0,
      )
      // The session ends on the planned second, however late the tick that noticed it came.
      const to = running.from + Math.max(0, task.minutes * 60 - before)
      return {
        ...state,
        serial,
        sessions: closeSessions(state.sessions, to),
        timer: { taskId: task.id, running: false },
        notice: say(`The time planned for “${task.title}” is up.`),
      }
    }
    case "select":
      return state.selectedId === action.id ? state : { ...state, selectedId: action.id }
    case "say":
      return { ...state, serial, notice: say(action.text) }
    case "undo": {
      const saved = state.notice?.undo
      if (saved === null || saved === undefined) return state
      return { ...state, ...saved, serial, notice: say("Undone.") }
    }
    case "dismiss":
      return state.notice === null ? state : { ...state, notice: null }
  }
}

const INITIAL: State = {
  tasks: TASKS,
  sessions: SESSIONS,
  timer: null,
  selectedId: "draft",
  notice: null,
  serial: 0,
}

/** A day of the weekly review with its totals. */
export interface ReviewDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly today: boolean
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const reviewDay = (day: Omit<ReviewDay, "planned" | "focused" | "done">): ReviewDay => ({
  ...day,
  planned: day.tasks.reduce((total, task) => total + task.minutes, 0),
  focused: day.tasks.reduce((total, task) => total + task.focused, 0),
  done: day.tasks.filter((task) => task.done).length,
})

/** The day planner behind every vision: the tasks, the focus timer and the past week. */
export const useTide = () => {
  const now = useClock()
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { tasks, sessions, timer, notice } = state

  const focusedOf = (task: Task) =>
    Math.min(task.minutes * 60, focusedSeconds(sessions, task.id, now))
  const remainingOf = (task: Task) => task.minutes * 60 - focusedOf(task)

  const scheduled = tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const waiting = tasks.filter((task) => task.start === null)
  const selected = tasks.find((task) => task.id === state.selectedId)
  const timed = tasks.find((task) => task.id === timer?.taskId)
  const next =
    scheduled.find((task) => !task.done && (task.start + task.minutes) * 60 > now) ??
    tasks.find((task) => !task.done)

  // The timer stops by itself when the planned time of its task has run out.
  const overdueId =
    timer !== null && timer.running && timed !== undefined && remainingOf(timed) <= 0
      ? timed.id
      : null
  useEffect(() => {
    if (overdueId !== null) dispatch({ type: "finish", id: overdueId })
  }, [overdueId])

  const today = reviewDay({
    weekday: TODAY.weekday,
    short: TODAY.short,
    day: TODAY.day,
    today: true,
    tasks: scheduled.map((task) => ({
      title: task.title,
      category: task.category,
      start: task.start,
      minutes: task.minutes,
      focused: Math.floor(focusedOf(task) / 60),
      done: task.done,
    })),
  })
  const week = [...PAST_DAYS.map((day) => reviewDay({ ...day, today: false })), today]
  const total = (key: "planned" | "focused" | "done") =>
    week.reduce((sum, day) => sum + day[key], 0)
  const past = week.slice(0, -1)
  const best = past.reduce((top, day) => (day.focused > top.focused ? day : top))
  const byCategory = CATEGORIES.map((category) => ({
    ...category,
    focused: week
      .flatMap((day) => day.tasks)
      .filter((task) => task.category === category.id)
      .reduce((sum, task) => sum + task.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused)

  return {
    now,
    /** Minutes after midnight, with a fraction. */
    minute: now / 60,
    tasks,
    sessions,
    scheduled,
    waiting,
    selected,
    timer,
    /** The task on the timer, running or paused. */
    timed,
    running: timer?.running ?? false,
    /** The task the focus panel is about: the timed one, else the selected one, else what is next. */
    focus: timed ?? selected ?? next,
    notice,
    focusedOf,
    remainingOf,
    today,
    plannedShare: share(today.focused, today.planned),
    week: {
      days: week,
      best,
      byCategory,
      planned: total("planned"),
      focused: total("focused"),
      done: total("done"),
      tasks: week.reduce((sum, day) => sum + day.tasks.length, 0),
    },
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    place: (id: string, start: number) => dispatch({ type: "place", id, start }),
    unschedule: (id: string) => dispatch({ type: "unschedule", id }),
    toggle: (id: string) => dispatch({ type: "toggle", id, now: readClock() }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    start: (id: string) => dispatch({ type: "start", id, now: readClock() }),
    pause: () => dispatch({ type: "pause", now: readClock() }),
    stop: () => dispatch({ type: "stop", now: readClock() }),
    select: (id: string | null) => dispatch({ type: "select", id }),
    say: (text: string) => dispatch({ type: "say", text }),
    undo: () => dispatch({ type: "undo" }),
    dismiss: () => dispatch({ type: "dismiss" }),
  }
}

export type Tide = ReturnType<typeof useTide>

/** Makes a task a quarter of an hour longer, or says what is in the way. */
export const extend = (tide: Tide, task: Task) => {
  const { title, category, start } = task
  const minutes = task.minutes + STEP
  const blocker = start === null ? undefined : conflictAt(tide.tasks, start, minutes, task.id)
  if (blocker !== undefined)
    tide.say(`“${blocker.title}” comes right after. Move it to make “${title}” longer.`)
  else if (start !== null && start + minutes > DAY_END)
    tide.say(`“${title}” already runs to midnight.`)
  else tide.edit(task.id, { title, category, minutes, start })
}
