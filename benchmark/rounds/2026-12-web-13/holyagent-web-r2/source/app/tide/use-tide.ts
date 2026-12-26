"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState } from "react"

import {
  type CategoryId,
  DAY_END,
  EXAMPLE_TASKS,
  FIRST_SELECTED,
  STEP,
  type Task,
  TODAY,
} from "./data"
import { clashAt, clockTime, duration, nextFree, remaining } from "./time"

/** The focus timer: the task it is on, and whether it runs or waits. */
export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

export type Speed = 1 | 60

interface State {
  readonly tasks: ReadonlyArray<Task>
  /** Seconds since midnight. */
  readonly clock: number
  readonly timer: Timer | null
  readonly selectedId: string | null
  /** The task whose planned time has just run out. */
  readonly finishedId: string | null
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "tasks"; readonly change: (tasks: ReadonlyArray<Task>) => ReadonlyArray<Task> }
  | { readonly type: "timer"; readonly timer: Timer | null }
  | { readonly type: "select"; readonly id: string | null }

const tick = (state: State, seconds: number): State => {
  const clock = Math.min(DAY_END * 60, state.clock + seconds)
  const { timer } = state
  if (timer === null || !timer.running) return { ...state, clock }
  const task = state.tasks.find(({ id }) => id === timer.taskId)
  if (task === undefined) return { ...state, clock, timer: null }
  const focused = Math.min(task.minutes * 60, task.focused + seconds)
  const over = focused >= task.minutes * 60
  return {
    ...state,
    clock,
    tasks: state.tasks.map((entry) => (entry.id === task.id ? { ...entry, focused } : entry)),
    timer: over ? null : timer,
    finishedId: over ? task.id : state.finishedId,
  }
}

const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "tasks": {
      const tasks = action.change(state.tasks)
      const timed = tasks.find(({ id }) => id === state.timer?.taskId)
      return {
        ...state,
        tasks,
        timer: timed === undefined || timed.done || timed.start === null ? null : state.timer,
        selectedId: tasks.some(({ id }) => id === state.selectedId) ? state.selectedId : null,
        finishedId: tasks.some(({ id, done }) => id === state.finishedId && !done)
          ? state.finishedId
          : null,
      }
    }
    case "timer":
      return { ...state, timer: action.timer, finishedId: null }
    case "select":
      return { ...state, selectedId: action.id }
  }
}

const INITIAL: State = {
  tasks: EXAMPLE_TASKS,
  clock: TODAY.clockStart,
  timer: null,
  selectedId: FIRST_SELECTED,
  finishedId: null,
}

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

/** Something Tide has to say, and how to take it back when it can be. */
export interface Message {
  readonly key: number
  readonly text: string
  readonly undo?: () => void
}

const TICK_MS = { idle: 1000, running: 250, fast: 100 } as const

let created = 0

/**
 * The day of one vision: its tasks, its clock and its focus timer, and everything a person can do
 * with them. It says what happened in a toast, or only in `message` when `toasts` is false and the
 * vision shows messages in a place of its own.
 */
export function useTide({ toasts = true }: { readonly toasts?: boolean } = {}) {
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const [speed, setSpeed] = useState<Speed>(1)
  const [message, setMessage] = useState<Message | null>(null)
  const { add: addToast, close: closeToast } = Toast.useToastManager()
  const { tasks, clock, timer, selectedId, finishedId } = state

  const running = timer?.running === true
  const pace = running ? speed : 1
  useEffect(() => {
    let last = performance.now()
    const every = pace > 1 ? TICK_MS.fast : running ? TICK_MS.running : TICK_MS.idle
    const interval = setInterval(() => {
      const now = performance.now()
      dispatch({ type: "tick", seconds: ((now - last) / 1000) * pace })
      last = now
    }, every)
    return () => clearInterval(interval)
  }, [running, pace])

  const say = (text: string, undo?: () => void) => {
    setMessage((previous) => ({
      key: (previous?.key ?? 0) + 1,
      text,
      ...(undo === undefined ? {} : { undo }),
    }))
    if (!toasts) return
    closeToast()
    const id = addToast({
      title: text,
      timeout: undo === undefined ? 4000 : 8000,
      ...(undo === undefined
        ? {}
        : {
            actionProps: {
              children: "Undo",
              onClick: () => {
                undo()
                closeToast(id)
              },
            },
          }),
    })
  }

  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const nowMinutes = clock / 60
  const change = (id: string, patch: Partial<Task>) =>
    dispatch({
      type: "tasks",
      change: (current) => current.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    })
  const select = (id: string | null) => dispatch({ type: "select", id })

  /** Puts a task on the day, unless another one is there, and says which one is. */
  const place = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const clash = clashAt(tasks, start, task.minutes, id)
    if (clash !== undefined) {
      say(`${task.title} does not fit at ${clockTime(start)}: ${clash.title} is there`)
      return false
    }
    change(id, { start })
    select(id)
    if (task.start !== start) {
      const before = task.start
      say(`${task.title} is now at ${clockTime(start)}`, () => change(id, { start: before }))
    }
    return true
  }

  const unschedule = (id: string) => {
    const task = find(id)
    if (task === undefined || task.start === null) return
    const before = task.start
    change(id, { start: null })
    say(`${task.title} is waiting again`, () => change(id, { start: before }))
  }

  /** Adds a task and gives its id. */
  const add = (draft: Draft) => {
    created += 1
    const id = `new-${created}`
    dispatch({
      type: "tasks",
      change: (current) => [...current, { ...draft, id, focused: 0, done: false }],
    })
    select(id)
    say(
      draft.start === null
        ? `${draft.title} added to the waiting tasks`
        : `${draft.title} added at ${clockTime(draft.start)}`,
    )
    return id
  }

  const update = (id: string, draft: Draft) => {
    change(id, draft)
    say(`${draft.title} saved`)
  }

  const remove = (id: string) => {
    const index = tasks.findIndex((task) => task.id === id)
    const task = tasks[index]
    if (task === undefined) return
    dispatch({ type: "tasks", change: (current) => current.filter((entry) => entry.id !== id) })
    say(`${task.title} removed`, () =>
      dispatch({ type: "tasks", change: (current) => current.toSpliced(index, 0, task) }),
    )
  }

  const toggleDone = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    change(id, { done: !task.done })
    say(task.done ? `${task.title} is open again` : `${task.title} done`)
  }

  /** Starts the timer on a task; a waiting task first takes the next free place from now on. */
  const start = (id: string) => {
    const task = find(id)
    if (task === undefined || task.done) return false
    if (remaining(task) <= 0) {
      say(`${task.title} has used its ${duration(task.minutes)}. Add time to go on`)
      return false
    }
    if (task.start === null) {
      const free = nextFree(tasks, Math.floor(nowMinutes / STEP) * STEP, task.minutes)
      if (free === null) {
        say(`The day has no room left for ${task.title}`)
        return false
      }
      change(id, { start: free })
      say(`${task.title} started, and placed at ${clockTime(free)}`)
    }
    select(id)
    dispatch({ type: "timer", timer: { taskId: id, running: true } })
    return true
  }

  const pause = () => {
    if (timer !== null) dispatch({ type: "timer", timer: { ...timer, running: false } })
  }
  const resume = () => {
    if (timer !== null) dispatch({ type: "timer", timer: { ...timer, running: true } })
  }
  /** Ends the session. The time focused so far stays with the task. */
  const stop = () => {
    const task = find(timer?.taskId)
    dispatch({ type: "timer", timer: null })
    if (task !== undefined)
      say(`Stopped. ${task.title} has ${duration(task.focused / 60)} of focus`)
  }

  /** Gives a task another quarter of an hour, when the day has the room behind it. */
  const extend = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const minutes = task.minutes + STEP
    const clash = task.start === null ? undefined : clashAt(tasks, task.start, minutes, id)
    if (clash !== undefined || (task.start !== null && task.start + minutes > DAY_END)) {
      say(`No room for 15 more minutes: ${clash?.title ?? "the end of the day"} comes next`)
      return false
    }
    change(id, { minutes })
    dispatch({ type: "timer", timer: { taskId: id, running: true } })
    return true
  }

  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const waiting = tasks.filter((task) => task.start === null)
  const planned = scheduled.reduce((total, task) => total + task.minutes, 0)
  const focused = scheduled.reduce((total, task) => total + task.focused, 0) / 60

  return {
    tasks,
    scheduled,
    waiting,
    clock,
    now: nowMinutes,
    timer,
    running,
    speed,
    setSpeed,
    message,
    say,
    selected: find(selectedId),
    /** The task the timer shows: the one it is on, else the selected one. */
    timed: find(timer?.taskId) ?? find(selectedId),
    finished: find(finishedId),
    totals: {
      planned,
      focused,
      done: scheduled.filter((task) => task.done).length,
      tasks: scheduled.length,
    },
    find,
    select,
    place,
    unschedule,
    add,
    update,
    remove,
    toggleDone,
    start,
    pause,
    resume,
    stop,
    extend,
  }
}

export type Tide = ReturnType<typeof useTide>
