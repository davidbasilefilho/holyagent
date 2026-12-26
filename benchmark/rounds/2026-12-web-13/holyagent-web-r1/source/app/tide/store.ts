"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState } from "react"

import { type Category, exampleDay, type Session, type Task } from "./data"
import { clamp, clock, DAY_END, DAY_START, STEP } from "./time"

export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
}

/** Where the timer stands: nothing loaded, counting, held, or out of planned time. */
export type Phase = "idle" | "running" | "paused" | "finished"

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: {
    readonly taskId: string | null
    readonly phase: Phase
    /** When the current stretch began, in epoch milliseconds, while the timer runs. */
    readonly since: number
  }
}

type Action =
  | { readonly type: "add"; readonly task: Task }
  | { readonly type: "patch"; readonly id: string; readonly patch: Partial<Task> }
  | { readonly type: "remove"; readonly id: string; readonly now: number; readonly minute: number }
  | { readonly type: "insert"; readonly task: Task; readonly index: number }
  | { readonly type: "start"; readonly id: string; readonly now: number; readonly minute: number }
  | {
      readonly type: "halt"
      readonly phase: "idle" | "paused" | "finished"
      readonly now: number
      readonly minute: number
    }

const NO_TIMER = { taskId: null, phase: "idle", since: 0 } as const

/** The task that would share time with a slot, if there is one. */
export const clashAt = (
  tasks: ReadonlyArray<Task>,
  id: string,
  start: number,
  minutes: number,
): Task | null =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  ) ?? null

/** The free start closest to `start` for a task of this length, or null when the day is full. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string,
  start: number,
  minutes: number,
  dayStart: number,
): number | null => {
  const last = DAY_END - minutes
  const from = clamp(Math.round(start / STEP) * STEP, dayStart, last)
  for (let distance = 0; distance <= DAY_END; distance += STEP)
    for (const candidate of [from + distance, from - distance])
      if (candidate >= dayStart && candidate <= last && !clashAt(tasks, id, candidate, minutes))
        return candidate
  return null
}

/** The first free start at or after `start`, else the closest one before it. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string,
  start: number,
  minutes: number,
  dayStart: number,
): number | null => {
  for (let at = Math.max(start, dayStart); at <= DAY_END - minutes; at += STEP)
    if (!clashAt(tasks, id, at, minutes)) return at
  return nearestFree(tasks, id, start, minutes, dayStart)
}

/** Adds the stretch that is running, if any, to its task and to the sessions of the day. */
const settle = (state: State, now: number, minute: number): State => {
  const { taskId, phase, since } = state.timer
  if (phase !== "running" || taskId === null) return state
  const seconds = Math.max(0, Math.round((now - since) / 1000))
  return {
    ...state,
    tasks: state.tasks.map((task) =>
      task.id === taskId
        ? { ...task, focused: Math.min(task.focused + seconds, task.minutes * 60) }
        : task,
    ),
    sessions: [...state.sessions, { taskId, from: minute - seconds / 60, to: minute }],
  }
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "add":
      return { ...state, tasks: [...state.tasks, action.task] }
    case "patch":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, ...action.patch } : task,
        ),
      }
    case "remove": {
      const settled =
        state.timer.taskId === action.id ? settle(state, action.now, action.minute) : state
      return {
        ...settled,
        timer: state.timer.taskId === action.id ? NO_TIMER : state.timer,
        tasks: settled.tasks.filter((task) => task.id !== action.id),
      }
    }
    case "insert": {
      const { task } = action
      // Its place in the day may have been taken since it was removed; then it waits again.
      const taken = task.start !== null && clashAt(state.tasks, task.id, task.start, task.minutes)
      const restored = taken ? { ...task, start: null } : task
      return { ...state, tasks: state.tasks.toSpliced(action.index, 0, restored) }
    }
    case "start":
      return {
        ...settle(state, action.now, action.minute),
        timer: { taskId: action.id, phase: "running", since: action.now },
      }
    case "halt":
      return {
        ...settle(state, action.now, action.minute),
        timer:
          action.phase === "idle"
            ? NO_TIMER
            : { taskId: state.timer.taskId, phase: action.phase, since: 0 },
      }
  }
}

const midnightOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

const minuteOf = (now: number, midnight: number) => Math.min((now - midnight) / 60_000, DAY_END)

/** The day someone sees when the page opens: today's date and the example as it stands now. */
const openDay = () => {
  const now = Date.now()
  const date = new Date(now)
  const minute = minuteOf(now, midnightOf(date))
  // Someone who opens the planner before six gets a day that starts at the hour they are in.
  const dayStart = Math.min(DAY_START, Math.floor(minute / 60) * 60)
  return { now, date, dayStart, example: exampleDay(minute, dayStart) }
}

let made = 0

/**
 * Everything a vision needs to run a day: the tasks, the focus timer and what can be done to
 * them. Must be called under a Base UI toast provider, which shows what happened and offers undo.
 */
export const useTide = () => {
  const [opened] = useState(openDay)
  const [state, dispatch] = useReducer(reduce, {
    tasks: opened.example.tasks,
    sessions: opened.example.sessions,
    timer: NO_TIMER,
  })
  const [now, setNow] = useState(opened.now)
  const [selectedId, select] = useState<string | null>(null)
  const { add: notify } = Toast.useToastManager()

  const midnight = midnightOf(opened.date)
  const { dayStart } = opened
  const { taskId, phase, since } = state.timer
  const loaded = state.tasks.find((task) => task.id === taskId) ?? null
  const running = phase === "running"

  // The remaining seconds of the stretch that runs, or null: the clock stops the timer at zero.
  const budget = running && loaded ? loaded.minutes * 60 - loaded.focused : null

  // One clock for the page. It restarts with a stretch, so its ticks fall on whole seconds of it.
  useEffect(() => {
    const tick = () => {
      const time = Date.now()
      setNow(time)
      if (budget !== null && time - since >= budget * 1000)
        dispatch({
          type: "halt",
          phase: "finished",
          now: since + budget * 1000,
          minute: minuteOf(time, midnight),
        })
    }
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [budget, since, midnight])

  const title = loaded?.title
  useEffect(() => {
    if (phase === "finished" && title !== undefined)
      notify({ title: `Time is up for ${title}`, description: "Mark it done or add 15 minutes." })
  }, [phase, title, notify])

  const elapsed = running ? Math.max(0, Math.round((now - since) / 1000)) : 0
  const tasks = state.tasks.map((task) =>
    task.id === taskId && elapsed > 0
      ? { ...task, focused: Math.min(task.focused + elapsed, task.minutes * 60) }
      : task,
  )
  const minute = minuteOf(now, midnight)
  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const waiting = tasks.filter((task) => task.start === null)
  const sessions =
    running && taskId !== null
      ? [...state.sessions, { taskId, from: minute - elapsed / 60, to: minute }]
      : state.sessions

  const find = (id: string) => tasks.find((task) => task.id === id)
  const active = tasks.find((task) => task.id === taskId) ?? null
  const open = scheduled.filter((task) => !task.done)
  // What the focus panel offers: the task on the timer, else the selected one, else what is next.
  const focus =
    active ??
    tasks.find((task) => task.id === selectedId) ??
    open.find((task) => (task.start ?? 0) + task.minutes > minute) ??
    open[0] ??
    waiting.find((task) => !task.done) ??
    null

  // The task a panel of details is about: the one selected, even while another one runs.
  const picked = tasks.find((task) => task.id === selectedId) ?? focus

  const instant = () => {
    const time = Date.now()
    return { now: time, minute: minuteOf(time, midnight) }
  }

  const halt = (to: "idle" | "paused") => {
    dispatch({ type: "halt", phase: to, ...instant() })
    setNow(Date.now())
  }

  const start = (id: string): boolean => {
    const task = find(id)
    if (!task) return false
    if (task.focused >= task.minutes * 60) {
      notify({
        title: `${task.title} has had all its time`,
        description: "Give it more time first.",
      })
      return false
    }
    if (task.done) dispatch({ type: "patch", id, patch: { done: false } })
    if (task.start === null) {
      const slot = nextFree(tasks, id, Math.floor(minute / STEP) * STEP, task.minutes, dayStart)
      if (slot !== null) {
        dispatch({ type: "patch", id, patch: { start: slot } })
        notify({ title: `${task.title} scheduled at ${clock(slot)}` })
      }
    }
    const moment = instant()
    dispatch({ type: "start", id, ...moment })
    setNow(moment.now)
    select(id)
    return true
  }

  return {
    date: opened.date,
    dayStart,
    /** The present moment, in minutes since midnight, with its fraction. */
    minute,
    tasks,
    scheduled,
    waiting,
    sessions,
    selectedId,
    select,
    focus,
    picked,
    /** The task on the timer, running or not. */
    active,
    phase,
    find,
    start,
    pause: () => halt("paused"),
    resume: () => {
      if (taskId !== null) start(taskId)
    },
    stop: () => halt("idle"),
    /** Adds a task, scheduled when `startAt` is given. `quiet` leaves telling it to the caller. */
    add: (draft: Draft, startAt: number | null = null, quiet = false) => {
      made += 1
      const id = `task-${made}`
      dispatch({ type: "add", task: { ...draft, id, start: startAt, done: false, focused: 0 } })
      if (!quiet) notify({ title: `Added ${draft.title}` })
      return id
    },
    update: (id: string, draft: Draft) => {
      const task = find(id)
      if (!task) return
      const slot =
        task.start === null ? null : nearestFree(tasks, id, task.start, draft.minutes, dayStart)
      const moved = slot !== task.start
      // The stored focus leaves out the running stretch, which the reducer adds when it settles.
      const stored = state.tasks.find((entry) => entry.id === id)?.focused ?? 0
      dispatch({
        type: "patch",
        id,
        patch: { ...draft, start: slot, focused: Math.min(stored, draft.minutes * 60) },
      })
      if (phase === "finished" && taskId === id && draft.minutes * 60 > stored) halt("paused")
      notify({
        title: `Saved ${draft.title}`,
        ...(moved
          ? {
              description:
                slot === null
                  ? "It no longer fits the day, so it waits again."
                  : `It now starts at ${clock(slot)} to fit.`,
            }
          : {}),
      })
    },
    /** Gives a task another quarter of an hour; it moves when the next task is in the way. */
    extend: (id: string) => {
      const task = find(id)
      if (!task) return
      const minutes = task.minutes + STEP
      const slot =
        task.start === null ? null : nearestFree(tasks, id, task.start, minutes, dayStart)
      dispatch({ type: "patch", id, patch: { minutes, start: slot } })
      if (taskId === id && phase === "finished") halt("paused")
    },
    toggleDone: (id: string) => {
      const task = find(id)
      if (!task) return
      if (taskId === id) halt("idle")
      dispatch({ type: "patch", id, patch: { done: !task.done } })
    },
    remove: (id: string) => {
      const task = find(id)
      if (!task) return
      const index = tasks.indexOf(task)
      dispatch({ type: "remove", id, ...instant() })
      if (selectedId === id) select(null)
      notify({
        title: `Removed ${task.title}`,
        actionProps: {
          children: "Undo",
          onClick: () => dispatch({ type: "insert", task, index }),
        },
      })
    },
    schedule: (id: string, startAt: number) => {
      dispatch({ type: "patch", id, patch: { start: startAt } })
    },
    unschedule: (id: string) => {
      const task = find(id)
      if (!task || task.start === null) return
      if (taskId === id) halt("idle")
      dispatch({ type: "patch", id, patch: { start: null } })
    },
    notify,
  }
}

export type Tide = ReturnType<typeof useTide>

/** The share of a task's time that has had focus, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

/** Seconds of planned time a task has left. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** The day's plan in minutes and what became of it. */
export const dayTotals = (scheduled: ReadonlyArray<Task>) => ({
  planned: scheduled.reduce((sum, task) => sum + task.minutes, 0),
  focused: Math.floor(scheduled.reduce((sum, task) => sum + task.focused, 0) / 60),
  done: scheduled.filter((task) => task.done).length,
  tasks: scheduled.length,
})
