"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState } from "react"

import type { Clock } from "./clock"
import { type CategoryId, seedTasks, type Task } from "./data"
import { agenda, clashAt, clockSpan, countdown, timeLeft } from "./time"

/** What the add and edit form gives: a task without its identity and its progress. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

interface Timer {
  readonly taskId: string
  readonly running: boolean
  /** When focus was last counted, in milliseconds. */
  readonly counted: number
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  readonly selectedId: string | null
}

type Action =
  | { readonly type: "add"; readonly task: Task; readonly at?: number }
  | { readonly type: "change"; readonly id: string; readonly change: Partial<Omit<Task, "id">> }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "start"; readonly id: string; readonly time: number }
  | { readonly type: "pause" | "stop" | "tick"; readonly time: number }
  | { readonly type: "select"; readonly id: string | null }

/** Adds the whole seconds since the last count to the running task. */
const count = (state: State, time: number): State => {
  const { timer } = state
  if (timer === null || !timer.running) return state
  const seconds = Math.floor((time - timer.counted) / 1000)
  if (seconds <= 0) return state
  return {
    ...state,
    timer: { ...timer, counted: timer.counted + seconds * 1000 },
    tasks: state.tasks.map((task) =>
      task.id === timer.taskId ? { ...task, focused: task.focused + seconds } : task,
    ),
  }
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "add": {
      const at = action.at ?? state.tasks.length
      return {
        ...state,
        tasks: [...state.tasks.slice(0, at), action.task, ...state.tasks.slice(at)],
        selectedId: action.task.id,
      }
    }
    case "change": {
      const ends = action.change.done === true && state.timer?.taskId === action.id
      return {
        ...state,
        timer: ends ? null : state.timer,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, ...action.change } : task,
        ),
      }
    }
    case "remove":
      return {
        tasks: state.tasks.filter((task) => task.id !== action.id),
        timer: state.timer?.taskId === action.id ? null : state.timer,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case "start": {
      const counted = count(state, action.time)
      return {
        ...counted,
        timer: { taskId: action.id, running: true, counted: action.time },
        selectedId: action.id,
        tasks: counted.tasks.map((task) =>
          task.id === action.id && task.done ? { ...task, done: false } : task,
        ),
      }
    }
    case "pause": {
      const counted = count(state, action.time)
      return counted.timer === null
        ? counted
        : { ...counted, timer: { ...counted.timer, running: false } }
    }
    case "stop":
      return { ...count(state, action.time), timer: null }
    case "tick":
      return count(state, action.time)
    case "select":
      return { ...state, selectedId: action.id }
  }
}

let created = 0

const open = (clock: Clock): State => {
  const tasks = seedTasks(clock.now)
  const order = agenda(tasks)
  const next = order.find((task) => task.start + task.minutes > clock.now) ?? order.at(-1)
  return { tasks, timer: null, selectedId: next?.id ?? null }
}

/** Today's plan and its focus timer: the state every vision draws, and all that can be done to it. */
export const usePlanner = (clock: Clock) => {
  const [state, dispatch] = useReducer(reduce, clock, open)
  const [spoken, setSpoken] = useState("")
  const toasts = Toast.useToastManager()

  const { tasks, timer, selectedId } = state
  const running = timer?.running ?? false
  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const timed = find(timer?.taskId)
  const selected = find(selectedId)

  useEffect(() => {
    if (!running) return undefined
    const interval = window.setInterval(() => dispatch({ type: "tick", time: Date.now() }), 200)
    return () => window.clearInterval(interval)
  }, [running])

  const isUp = timed !== undefined && running && timeLeft(timed).seconds <= 0
  const upTitle = isUp ? timed.title : null
  const { add: addToast } = toasts
  useEffect(() => {
    if (upTitle !== null)
      addToast({
        title: "The planned time is up",
        description: `${upTitle}. The timer keeps counting until you stop it.`,
      })
  }, [upTitle, addToast])

  const place = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const clash = clashAt(tasks, id, start, task.minutes)
    if (clash !== undefined) return false
    dispatch({ type: "change", id, change: { start } })
    dispatch({ type: "select", id })
    setSpoken(`${task.title} is planned for ${clockSpan(start, task.minutes)}`)
    return true
  }

  return {
    tasks,
    timer,
    running,
    /** The task the timer is on, running or paused. */
    timed,
    selected,
    spoken,
    find,
    say: setSpoken,
    toast: (title: string, description?: string) => {
      toasts.add({ title, ...(description === undefined ? {} : { description }) })
    },
    place,
    unplace: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "change", id, change: { start: null } })
      setSpoken(`${task.title} is waiting again`)
    },
    add: (draft: Draft) => {
      created += 1
      const id = `new-${created}`
      dispatch({ type: "add", task: { ...draft, id, done: false, focused: 0 } })
      setSpoken(`Added ${draft.title}`)
      return id
    },
    edit: (id: string, draft: Draft) => {
      dispatch({ type: "change", id, change: draft })
      setSpoken(`Saved ${draft.title}`)
    },
    toggleDone: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "change", id, change: { done: !task.done } })
      setSpoken(task.done ? `${task.title} is open again` : `${task.title} is done`)
    },
    remove: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const at = tasks.indexOf(task)
      dispatch({ type: "remove", id })
      const toast = toasts.add({
        title: `Removed “${task.title}”`,
        actionProps: {
          children: "Undo",
          onClick: () => {
            dispatch({ type: "add", task, at })
            toasts.close(toast)
            setSpoken(`${task.title} is back`)
          },
        },
      })
    },
    start: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "start", id, time: Date.now() })
      setSpoken(`Focus started on ${task.title}, ${countdown(timeLeft(task).seconds)} left`)
    },
    pause: () => {
      dispatch({ type: "pause", time: Date.now() })
      setSpoken("Focus paused")
    },
    stop: () => {
      dispatch({ type: "stop", time: Date.now() })
      setSpoken("Focus stopped, the time is kept on the task")
    },
    select: (id: string | null) => dispatch({ type: "select", id }),
  }
}

export type Planner = ReturnType<typeof usePlanner>
