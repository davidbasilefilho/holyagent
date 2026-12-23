"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState, useSyncExternalStore } from "react"

import { type CategoryId, DAY_END, DAY_START, seedDay, type Session, STEP, type Task } from "./data"
import { clockTime, logged } from "./time"

/** The focus timer: the task it is on, and since when it has been counting. */
export interface Timer {
  readonly taskId: string
  readonly running: boolean
  /** The minute of the day the current run began at. */
  readonly since: number
  /** Seconds counted in this sitting before the current run. */
  readonly counted: number
}

export interface DayState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
  readonly selectedId: string | null
}

/** What the task form fills in. */
export interface TaskFields {
  readonly title: string
  readonly category: CategoryId
  readonly duration: number
  readonly start: number | null
}

type Action =
  | { readonly type: "add"; readonly id: string; readonly fields: TaskFields }
  | { readonly type: "edit"; readonly id: string; readonly fields: TaskFields }
  | { readonly type: "place"; readonly id: string; readonly start: number | null }
  | { readonly type: "toggle"; readonly id: string; readonly now: number }
  | { readonly type: "remove"; readonly id: string; readonly now: number }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "start"; readonly id: string; readonly now: number }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }

const secondsBetween = (from: number, to: number) => Math.max(0, Math.round((to - from) * 60))

/** The scheduled task that `start` to `start + duration` would run into, if any. */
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
      task.start < start + duration &&
      start < task.start + task.duration,
  )

const inDay = (start: number, duration: number) => start >= DAY_START && start + duration <= DAY_END

/** The free start closest to `wanted` where the length fits, or null when the day is full. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  wanted: number,
  duration: number,
) => {
  const origin = Math.round(wanted / STEP) * STEP
  for (let distance = 0; distance <= DAY_END - DAY_START; distance += STEP)
    for (const start of [origin + distance, origin - distance])
      if (inDay(start, duration) && conflictAt(tasks, id, start, duration) === undefined)
        return start
  return null
}

/** Ends the current run: its time is logged on the task and on the day. */
const closeRun = (state: DayState, now: number): DayState => {
  const { timer } = state
  if (timer === null || !timer.running) return state
  const seconds = secondsBetween(timer.since, now)
  return {
    ...state,
    tasks: state.tasks.map((task) =>
      task.id === timer.taskId ? { ...task, focused: task.focused + seconds } : task,
    ),
    sessions:
      seconds === 0
        ? state.sessions
        : [...state.sessions, { taskId: timer.taskId, from: timer.since, to: now }],
    timer: { ...timer, running: false, counted: timer.counted + seconds },
  }
}

const change = (state: DayState, id: string, edit: (task: Task) => Task): DayState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? edit(task) : task)),
})

const reduce = (state: DayState, action: Action): DayState => {
  switch (action.type) {
    case "add":
      return {
        ...state,
        tasks: [...state.tasks, { ...action.fields, id: action.id, done: false, focused: 0 }],
        selectedId: action.id,
      }
    case "edit":
      return change(state, action.id, (task) => ({ ...task, ...action.fields }))
    case "place":
      return {
        ...change(state, action.id, (task) => ({ ...task, start: action.start })),
        selectedId: action.id,
      }
    case "toggle": {
      const onTimer = state.timer?.taskId === action.id
      const settled = onTimer ? { ...closeRun(state, action.now), timer: null } : state
      return change(settled, action.id, (task) => ({ ...task, done: !task.done }))
    }
    case "remove": {
      const settled =
        state.timer?.taskId === action.id ? { ...closeRun(state, action.now), timer: null } : state
      return {
        ...settled,
        tasks: settled.tasks.filter((task) => task.id !== action.id),
        selectedId: settled.selectedId === action.id ? null : settled.selectedId,
      }
    }
    case "restore": {
      const start =
        action.task.start === null ||
        conflictAt(state.tasks, action.task.id, action.task.start, action.task.duration)
          ? null
          : action.task.start
      return {
        ...state,
        tasks: state.tasks.toSpliced(action.index, 0, { ...action.task, start }),
        selectedId: action.task.id,
      }
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "start": {
      const resumes = state.timer?.taskId === action.id
      if (resumes && state.timer?.running === true) return state
      const settled = resumes ? state : closeRun(state, action.now)
      const quarter = Math.floor(action.now / STEP) * STEP
      return {
        ...change(settled, action.id, (task) => ({
          ...task,
          done: false,
          start: task.start ?? nearestFree(state.tasks, task.id, quarter, task.duration),
        })),
        timer: {
          taskId: action.id,
          running: true,
          since: action.now,
          counted: resumes ? (state.timer?.counted ?? 0) : 0,
        },
        selectedId: action.id,
      }
    }
    case "pause":
      return closeRun(state, action.now)
    case "stop":
      return { ...closeRun(state, action.now), timer: null }
  }
}

/** The task under way at `now`, else the next one, else any that waits: what to focus on first. */
const suggested = (tasks: ReadonlyArray<Task>, now: number) =>
  tasks
    .filter((task) => !task.done && task.start !== null && task.start + task.duration > now)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))[0] ?? tasks.find((task) => !task.done)

/**
 * The minute the example day opens at when the real time cannot show one: before the page is live,
 * and in the late evening or at night, when the planner's day is over or not yet begun.
 */
const EXAMPLE_NOW = 11 * 60 + 52
const EXAMPLE_DATE = new Date(2026, 0, 14)

interface Opening {
  readonly minute: number
  readonly at: number
  readonly speed: number
  readonly today: Date
}

const openDay = (live: boolean): Opening => {
  if (!live) return { minute: EXAMPLE_NOW, at: 0, speed: 1, today: EXAMPLE_DATE }
  const today = new Date()
  const real = today.getHours() * 60 + today.getMinutes() + today.getSeconds() / 60
  // `?speed=60` runs the clock sixty times faster, to watch an hour of focus in a minute.
  const speed = Number(new URLSearchParams(window.location.search).get("speed") ?? 1)
  return {
    minute: real >= 7 * 60 && real < 22 * 60 ? real : EXAMPLE_NOW,
    at: today.getTime(),
    speed: speed > 0 ? speed : 1,
    today,
  }
}

/** The minute of the day it is now, to the whole second. */
const readClock = (opening: Opening) =>
  opening.at === 0
    ? opening.minute
    : Math.min(
        DAY_END,
        Math.floor(opening.minute * 60 + ((Date.now() - opening.at) / 1000) * opening.speed) / 60,
      )

export interface DayTotals {
  /** Minutes on the timeline. */
  readonly planned: number
  /** Seconds focused. */
  readonly focused: number
  readonly done: number
  readonly count: number
}

let created = 0

/**
 * One planner day in memory: its tasks, the focus timer that runs against its clock, and the
 * messages it shows. `live` is false while the page is still the static export's markup.
 */
export const useTide = (live: boolean) => {
  const [opening] = useState(() => openDay(live))
  const [now, setNow] = useState(() => readClock(opening))
  const [toasts] = useState(() => Toast.createToastManager())
  const [announcement, setAnnouncement] = useState("")
  const [state, dispatch] = useReducer(reduce, now, (minute): DayState => {
    const day = seedDay(minute)
    return { ...day, timer: null, selectedId: suggested(day.tasks, minute)?.id ?? null }
  })

  useEffect(() => {
    if (!live) return
    const id = window.setInterval(
      () => setNow(readClock(opening)),
      Math.max(100, 1000 / opening.speed),
    )
    return () => window.clearInterval(id)
  }, [live, opening])

  const { tasks, timer } = state
  const byId = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  /** Seconds focused on a task so far, the run under way included. */
  const focusedOn = (task: Task) =>
    task.focused +
    (timer?.running === true && timer.taskId === task.id ? secondsBetween(timer.since, now) : 0)
  const remainingOf = (task: Task) => task.duration * 60 - focusedOn(task)
  const shareOf = (task: Task) => Math.min(1, focusedOn(task) / (task.duration * 60))

  const timed = byId(timer?.taskId)
  const isOver = timed !== undefined && timer?.running === true && remainingOf(timed) <= 0
  const overTitle = isOver ? timed.title : null
  useEffect(() => {
    if (overTitle !== null)
      toasts.add({ title: `The planned time for “${overTitle}” is up. The timer keeps counting.` })
  }, [overTitle, toasts])

  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const sessions =
    timer?.running === true
      ? [...state.sessions, { taskId: timer.taskId, from: timer.since, to: now }]
      : state.sessions
  const totals: DayTotals = {
    planned: scheduled.reduce((sum, task) => sum + task.duration, 0),
    focused: tasks.reduce((sum, task) => sum + focusedOn(task), 0),
    done: tasks.filter((task) => task.done).length,
    count: tasks.length,
  }

  const read = () => {
    const minute = readClock(opening)
    setNow(minute)
    return minute
  }

  return {
    now,
    today: opening.today,
    tasks,
    scheduled,
    waiting: tasks.filter((task) => task.start === null),
    sessions,
    totals,
    timer,
    /** The task on the timer, or undefined when nothing runs or is paused. */
    timed,
    selected: byId(state.selectedId),
    next: scheduled.find((task) => !task.done && (task.start ?? 0) > now),
    byId,
    focusedOn,
    remainingOf,
    shareOf,
    toasts,
    announcement,
    announce: setAnnouncement,
    add: (fields: TaskFields) => {
      created += 1
      const id = `new-${created}`
      dispatch({ type: "add", id, fields })
      setAnnouncement(`Added ${fields.title}`)
      return id
    },
    edit: (id: string, fields: TaskFields) => {
      dispatch({ type: "edit", id, fields })
      setAnnouncement(`Saved ${fields.title}`)
    },
    place: (task: Task, start: number | null) => {
      dispatch({ type: "place", id: task.id, start })
      setAnnouncement(
        start === null
          ? `${task.title} is unscheduled`
          : `${task.title} is scheduled at ${clockTime(start)}`,
      )
    },
    toggle: (task: Task) => {
      dispatch({ type: "toggle", id: task.id, now: read() })
      setAnnouncement(`${task.title} is ${task.done ? "open again" : "done"}`)
    },
    remove: (task: Task) => {
      const index = tasks.indexOf(task)
      const removed = { ...task, focused: focusedOn(task) }
      dispatch({ type: "remove", id: task.id, now: read() })
      const toast = toasts.add({
        title: `Removed “${task.title}”`,
        actionProps: {
          children: "Undo",
          onClick: () => {
            dispatch({ type: "restore", task: removed, index })
            setAnnouncement(`${task.title} is back`)
            toasts.close(toast)
          },
        },
      })
    },
    select: (id: string | null) => dispatch({ type: "select", id }),
    start: (task: Task) => {
      dispatch({ type: "start", id: task.id, now: read() })
      setAnnouncement(`Focusing on ${task.title}`)
    },
    pause: () => {
      dispatch({ type: "pause", now: read() })
      setAnnouncement("Focus paused")
    },
    stop: () => {
      if (timed === undefined || timer === null) return
      const minute = read()
      const seconds = timer.counted + (timer.running ? secondsBetween(timer.since, minute) : 0)
      dispatch({ type: "stop", now: minute })
      toasts.add({
        title: `Focus stopped. ${logged(seconds)} logged on “${timed.title}”`,
        timeout: 4500,
      })
    },
  }
}

export type Tide = ReturnType<typeof useTide>

const never = () => () => undefined

/** False while React takes over the static export's markup, true from then on. */
export const useLive = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )

/** Whether a media query holds; false in the static export's markup. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", notify)
      return () => list.removeEventListener("change", notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )

/** How a scripted scroll should move: at once when the reader asked for less motion. */
export const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
