"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer } from "react"

import { type Category, CLOCK_START, DAY_END, STEP, type Task, TASKS } from "./data"
import { clock, nextFree, quarterOf, reasonAgainst, remaining, scheduledOf } from "./plan"

export interface Timer {
  readonly taskId: string
  /** `over` is a timer that has used up the task's plan. */
  readonly status: "running" | "paused" | "over"
}

export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  /** The example clock, in seconds since midnight. */
  readonly now: number
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly fast: boolean
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "tasks"; readonly change: (tasks: ReadonlyArray<Task>) => ReadonlyArray<Task> }
  | { readonly type: "timer"; readonly timer: Timer | null }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "fast"; readonly fast: boolean }

const tick = (state: State, seconds: number): State => {
  const now = Math.min(DAY_END * 60 - 1, state.now + seconds)
  const { timer } = state
  if (timer?.status !== "running") return { ...state, now }
  const tasks = state.tasks.map((task) =>
    task.id === timer.taskId
      ? { ...task, focused: task.focused + Math.min(seconds, remaining(task)) }
      : task,
  )
  const task = tasks.find((candidate) => candidate.id === timer.taskId)
  const over = task === undefined || remaining(task) === 0
  return { ...state, now, tasks, timer: over ? { ...timer, status: "over" } : timer }
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "tasks":
      return { ...state, tasks: action.change(state.tasks) }
    case "timer":
      return { ...state, timer: action.timer }
    case "select":
      return { ...state, selectedId: action.id }
    case "fast":
      return { ...state, fast: action.fast }
  }
}

const INITIAL: State = {
  tasks: TASKS,
  now: CLOCK_START,
  timer: null,
  selectedId: null,
  fast: false,
}

/** How much faster than real time the clock runs while the timer is sped up. */
export const FAST_RATE = 60

let made = 0

/** The planner behind every vision: the day's tasks, its clock, the focus timer, and what can be done to them. */
export function useTide(initiallySelected: string | null = null) {
  const { add: addToast, close: closeToasts } = Toast.useToastManager()
  const [state, dispatch] = useReducer(reduce, { ...INITIAL, selectedId: initiallySelected })
  const { tasks, now, timer, selectedId, fast } = state

  const running = timer?.status === "running"
  const rate = fast && running ? FAST_RATE : 1
  useEffect(() => {
    let last = performance.now()
    const interval = setInterval(
      () => {
        const seconds = Math.floor(((performance.now() - last) * rate) / 1000 + 0.05)
        if (seconds < 1) return
        last += (seconds * 1000) / rate
        dispatch({ type: "tick", seconds })
      },
      rate === 1 ? 1000 : 250,
    )
    return () => clearInterval(interval)
    // Starting the timer restarts the interval, so its first second is a whole one.
  }, [rate, running])

  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const patch = (id: string, change: Partial<Task>) =>
    dispatch({
      type: "tasks",
      change: (all) => all.map((task) => (task.id === id ? { ...task, ...change } : task)),
    })

  /** Says something in the notice, with an optional way back. */
  const say = (title: string, undo?: () => void) => {
    closeToasts()
    addToast({
      title,
      timeout: undo === undefined ? 4000 : 8000,
      ...(undo === undefined
        ? {}
        : {
            actionProps: {
              children: "Undo",
              onClick: () => {
                undo()
                closeToasts()
              },
            },
          }),
    })
  }

  const select = (id: string | null) => dispatch({ type: "select", id })

  /** Puts a task at a time, or says why it cannot go there. Gives whether it landed. */
  const place = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const reason = reasonAgainst(tasks, id, start, task.minutes)
    if (reason !== null) {
      say(reason)
      return false
    }
    patch(id, { start })
    return true
  }

  const unschedule = (id: string) => {
    if (timer?.taskId === id) dispatch({ type: "timer", timer: null })
    patch(id, { start: null })
  }

  const add = (draft: Draft) => {
    made += 1
    const id = `new-${made}`
    const task: Task = { ...draft, id, done: false, focused: 0 }
    dispatch({ type: "tasks", change: (all) => [...all, task] })
    return id
  }

  const edit = (id: string, draft: Draft) => patch(id, draft)

  const remove = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    if (timer?.taskId === id) dispatch({ type: "timer", timer: null })
    if (selectedId === id) select(null)
    const index = tasks.indexOf(task)
    dispatch({ type: "tasks", change: (all) => all.filter((other) => other.id !== id) })
    say(`Removed ${task.title}`, () =>
      dispatch({
        type: "tasks",
        change: (all) => {
          const blocked =
            task.start !== null && reasonAgainst(all, id, task.start, task.minutes) !== null
          return all.toSpliced(index, 0, blocked ? { ...task, start: null } : task)
        },
      }),
    )
  }

  const toggleDone = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    if (!task.done && timer?.taskId === id) dispatch({ type: "timer", timer: null })
    patch(id, { done: !task.done })
  }

  /** Runs the timer on a task. One that is still waiting is put in the next free slot first. */
  const start = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    let changed: Partial<Task> = task.done ? { done: false } : {}
    if (task.start === null) {
      const slot = nextFree(tasks, task, quarterOf(now))
      if (slot !== null) {
        changed = { ...changed, start: slot }
        say(`Scheduled ${task.title} at ${clock(slot)} and started the timer`)
      }
    }
    patch(id, changed)
    select(id)
    dispatch({
      type: "timer",
      timer: { taskId: id, status: remaining(task) === 0 ? "over" : "running" },
    })
  }

  const pause = () => {
    if (timer?.status === "running")
      dispatch({ type: "timer", timer: { ...timer, status: "paused" } })
  }
  const resume = () => {
    if (timer?.status === "paused")
      dispatch({ type: "timer", timer: { ...timer, status: "running" } })
  }
  /** Ends the session. The time focused so far stays on the task. */
  const stop = () => dispatch({ type: "timer", timer: null })

  /** Gives a task one more step of time and goes on, when the slot after it is free. */
  const extend = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    const minutes = task.minutes + STEP
    if (task.start !== null) {
      const reason = reasonAgainst(tasks, id, task.start, minutes)
      if (reason !== null) {
        say(`No room for ${STEP} more minutes. ${reason}`)
        return
      }
    }
    patch(id, { minutes })
    dispatch({ type: "timer", timer: { taskId: id, status: "running" } })
  }

  const setFast = (next: boolean) => dispatch({ type: "fast", fast: next })

  const nowMinute = now / 60
  const day = scheduledOf(tasks)
  /** What the timer runs on, or would run on: the selected task, else what the plan says is next. */
  const subject =
    find(timer?.taskId) ??
    find(selectedId) ??
    day.find((task) => !task.done && task.start + task.minutes > nowMinute) ??
    null

  return {
    tasks,
    now,
    nowMinute,
    timer,
    running,
    fast,
    selected: find(selectedId) ?? null,
    subject,
    find,
    say,
    select,
    place,
    unschedule,
    add,
    edit,
    remove,
    toggleDone,
    start,
    pause,
    resume,
    stop,
    extend,
    setFast,
  }
}

export type Tide = ReturnType<typeof useTide>
