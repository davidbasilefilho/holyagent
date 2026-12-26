import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useRef } from "react"

import { DAY_END, DAY_START, MAX_DURATION, seedTasks, STEP, type Task } from "./data"
import { clock, length, minutesOf, span } from "./time"

interface Timer {
  readonly id: string
  /** `up` once the planned time is used and the person has yet to say what comes next. */
  readonly status: "running" | "paused" | "up"
}

interface Placing {
  readonly id: string
  readonly start: number
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  readonly selected: string | null
  readonly placing: Placing | null
  /** Whether the timer runs sixty times as fast, to preview a session without waiting for it. */
  readonly fast: boolean
}

type Action =
  | { readonly type: "add"; readonly task: Task; readonly index?: number }
  | { readonly type: "patch"; readonly id: string; readonly patch: Partial<Omit<Task, "id">> }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "timer"; readonly timer: Timer | null }
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "place"; readonly placing: Placing | null }
  | { readonly type: "fast"; readonly fast: boolean }

const without = <Held extends { readonly id: string }>(held: Held | null, id: string) =>
  held?.id === id ? null : held

const tick = (state: State, seconds: number): State => {
  const { timer } = state
  const task = state.tasks.find(({ id }) => id === timer?.id)
  if (timer?.status !== "running" || task === undefined) return state
  const limit = task.duration * 60
  const focused = Math.min(limit, task.focused + seconds)
  return {
    ...state,
    timer: focused >= limit ? { id: task.id, status: "up" } : timer,
    tasks: state.tasks.map((item) => (item.id === task.id ? { ...item, focused } : item)),
  }
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "add":
      return {
        ...state,
        tasks: state.tasks.toSpliced(action.index ?? state.tasks.length, 0, action.task),
      }
    case "patch":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? { ...task, ...action.patch } : task,
        ),
      }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter(({ id }) => id !== action.id),
        timer: without(state.timer, action.id),
        placing: without(state.placing, action.id),
        selected: state.selected === action.id ? null : state.selected,
      }
    case "timer":
      return { ...state, timer: action.timer }
    case "tick":
      return tick(state, action.seconds)
    case "select":
      return { ...state, selected: action.id }
    case "place":
      return { ...state, placing: action.placing }
    case "fast":
      return { ...state, fast: action.fast }
  }
}

type Tasks = ReadonlyArray<Task>

/** The task that already holds part of the time from `start`, leaving out the task being placed. */
export const conflictAt = (tasks: Tasks, id: string, start: number, duration: number) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + duration &&
      start < task.start + task.duration,
  )

const fits = (tasks: Tasks, id: string, start: number, duration: number) =>
  start >= DAY_START &&
  start + duration <= DAY_END &&
  conflictAt(tasks, id, start, duration) === undefined

/** Every start in the day where a task of this length fits, earliest first. */
export const freeStarts = (tasks: Tasks, id: string, duration: number) =>
  Array.from(
    { length: (DAY_END - DAY_START) / STEP },
    (_, index) => DAY_START + index * STEP,
  ).filter((start) => fits(tasks, id, start, duration))

/** The free start closest to `start`, or null when the day has no gap long enough. */
export const nearestFree = (tasks: Tasks, id: string, duration: number, start: number) =>
  freeStarts(tasks, id, duration).reduce<number | null>(
    (best, free) =>
      best === null || Math.abs(free - start) < Math.abs(best - start) ? free : best,
    null,
  )

/** The quarter hour closest to `start` that keeps the whole task inside the day. */
export const snap = (start: number, duration: number) =>
  Math.min(DAY_END - duration, Math.max(DAY_START, Math.round(start / STEP) * STEP))

/** The control of a task that is on the screen now. */
export const controlOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-focus="${id}"]`)].find((target) =>
    target.checkVisibility({ visibilityProperty: true }),
  )

/** Puts the keyboard on the control of a task, once the change that moved it has rendered. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() => requestAnimationFrame(() => controlOf(id)?.focus()))
}

const isWaiting = (task: Task) => task.start === null

const byStart = (one: Task, other: Task) => (one.start ?? 0) - (other.start ?? 0)

/** The data a person gives for a task; everything else follows from use. */
export type TaskDraft = Pick<Task, "title" | "category" | "duration" | "start">

const initial = (now: number): State => ({
  tasks: seedTasks(now),
  timer: null,
  selected: null,
  placing: null,
  fast: false,
})

/**
 * The day's state and everything a person can do with it. Each vision draws it in its own way, and
 * all of them share these rules: tasks never overlap, a waiting task is given a slot when its focus
 * starts, and the timer adds to the focused time of its task.
 */
export const usePlanner = (today: Date) => {
  const now = minutesOf(today)
  const [state, dispatch] = useReducer(reduce, now, initial)
  const toasts = Toast.useToastManager()
  const numbers = useRef(state.tasks.length)

  const { tasks, timer, placing, fast } = state
  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const running = timer?.status === "running"
  const active = find(timer?.id)

  useEffect(() => {
    if (!running) return
    let last = performance.now()
    const interval = setInterval(() => {
      const time = performance.now()
      dispatch({ type: "tick", seconds: ((time - last) / 1000) * (fast ? 60 : 1) })
      last = time
    }, 250)
    return () => clearInterval(interval)
  }, [running, fast])

  const { add: addToast, close: closeToast } = toasts
  const finished = timer?.status === "up" ? active?.title : undefined
  useEffect(() => {
    if (finished !== undefined) addToast({ title: `Time is up for “${finished}”`, timeout: 6000 })
  }, [finished, addToast])

  const notify = (title: string, undo?: () => void) => {
    const undoOnce = () => {
      closeToast(id)
      undo?.()
    }
    const id = addToast({
      title,
      timeout: 6000,
      ...(undo === undefined ? {} : { actionProps: { children: "Undo", onClick: undoOnce } }),
    })
  }

  const patch = (id: string, change: Partial<Omit<Task, "id">>) =>
    dispatch({ type: "patch", id, patch: change })
  const setTimer = (next: Timer | null) => dispatch({ type: "timer", timer: next })
  const setPlacing = (next: Placing | null) => dispatch({ type: "place", placing: next })
  const select = (id: string | null) => dispatch({ type: "select", id })
  /** Ends the choice of a slot for a task that has just been dealt with another way. */
  const endPlacing = (id: string) => {
    if (placing?.id === id) setPlacing(null)
  }

  /** Puts a task at `start` and says whether it fitted; when it does not, a message says why. */
  const schedule = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const blocker = conflictAt(tasks, id, start, task.duration)
    if (blocker !== undefined) {
      notify(`“${task.title}” would overlap “${blocker.title}”`)
      return false
    }
    patch(id, { start })
    endPlacing(id)
    select(id)
    return true
  }

  const noRoom = (task: Task) =>
    notify(`No free gap of ${length(task.duration)} is left today. Move or remove a task first.`)

  /** Gives a task another quarter of an hour, unless the next task starts right after it. */
  const extend = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const duration = task.duration + STEP
    if (duration > MAX_DURATION) {
      notify(`A task can be ${length(MAX_DURATION)} at most`)
      return false
    }
    if (task.start !== null && !fits(tasks, id, task.start, duration)) {
      const blocker = conflictAt(tasks, id, task.start, duration)
      notify(
        blocker === undefined
          ? `“${task.title}” already runs to the end of the day`
          : `“${blocker.title}” starts right after. Move it to add time.`,
      )
      return false
    }
    patch(id, { duration })
    if (timer?.id === id) setTimer({ id, status: "running" })
    return true
  }

  const start = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const from = snap(Math.floor(now / STEP) * STEP, task.duration)
    const free = freeStarts(tasks, id, task.duration)
    const slot = task.start ?? free.find((time) => time >= from) ?? free.at(-1)
    if (slot === undefined) {
      noRoom(task)
      return false
    }
    if (task.focused >= task.duration * 60 && !extend(id)) return false
    patch(id, { start: slot, done: false })
    endPlacing(id)
    select(id)
    setTimer({ id, status: "running" })
    return true
  }

  const beginPlacing = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const from = task.start ?? Math.ceil(Math.max(DAY_START, now) / STEP) * STEP
    const free = freeStarts(tasks, id, task.duration)
    const slot = free.find((time) => time >= from) ?? free.at(-1)
    if (slot === undefined) {
      noRoom(task)
      return false
    }
    setPlacing({ id, start: slot })
    return true
  }

  /** Moves the slot being chosen to the next free start at least `minutes` away in that direction. */
  const nudge = (minutes: number) => {
    const task = find(placing?.id)
    if (placing === null || task === undefined) return
    const free = freeStarts(tasks, task.id, task.duration)
    const goal = placing.start + minutes
    const next =
      minutes > 0
        ? (free.find((time) => time >= goal) ?? free.at(-1))
        : (free.findLast((time) => time <= goal) ?? free[0])
    if (next !== undefined) setPlacing({ id: task.id, start: next })
  }

  /** Moves the slot being chosen to the free start closest to a point the person pressed. */
  const placeNear = (time: number) => {
    const task = find(placing?.id)
    if (task === undefined) return
    const free = nearestFree(tasks, task.id, task.duration, time)
    if (free !== null) setPlacing({ id: task.id, start: free })
  }

  const confirmPlacing = () => {
    if (placing !== null && schedule(placing.id, placing.start)) focusTask(placing.id)
  }

  const cancelPlacing = () => {
    if (placing === null) return
    focusTask(placing.id)
    setPlacing(null)
  }

  const add = (draft: TaskDraft): Task => {
    numbers.current += 1
    const number = numbers.current
    const task = { ...draft, id: `t${number}`, number, focused: 0, done: false }
    dispatch({ type: "add", task })
    return task
  }

  const update = (id: string, draft: TaskDraft) => {
    const task = find(id)
    if (task === undefined) return
    const spent = task.focused >= draft.duration * 60
    if (timer?.id === id && (draft.start === null || spent)) setTimer(null)
    patch(id, { ...draft, focused: Math.min(task.focused, draft.duration * 60) })
    endPlacing(id)
  }

  const remove = (id: string) => {
    const index = tasks.findIndex((task) => task.id === id)
    const task = tasks[index]
    if (task === undefined) return
    const list = tasks.filter((item) => isWaiting(item) === isWaiting(task))
    const place = list.indexOf(task)
    const neighbour = list[place + 1] ?? list[place - 1]
    dispatch({ type: "remove", id })
    notify(`Removed “${task.title}”`, () => {
      dispatch({ type: "add", task, index })
      focusTask(id)
    })
    focusTask(neighbour?.id ?? "home")
  }

  const toggleDone = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    if (timer?.id === id) setTimer(null)
    endPlacing(id)
    patch(id, { done: !task.done })
  }

  const unschedule = (id: string) => {
    if (timer?.id === id) setTimer(null)
    endPlacing(id)
    patch(id, { start: null })
    focusTask(id)
  }

  const scheduled = tasks.filter((task) => !isWaiting(task)).toSorted(byStart)
  const open = scheduled.filter((task) => !task.done)
  const placed = find(placing?.id)

  return {
    today,
    now,
    tasks,
    scheduled,
    waiting: tasks.filter(isWaiting),
    timer,
    running,
    active,
    selected: find(state.selected),
    /** The task under way or, failing that, the next one still open. */
    next:
      open.find((task) => (task.start ?? 0) + task.duration > now) ??
      open.at(-1) ??
      scheduled.at(-1),
    placing:
      placing === null || placed === undefined ? null : { task: placed, start: placing.start },
    fast,
    stats: {
      planned: scheduled.reduce((sum, task) => sum + task.duration, 0),
      focused: scheduled.reduce((sum, task) => sum + task.focused, 0) / 60,
      done: scheduled.filter((task) => task.done).length,
      total: scheduled.length,
    },
    notify,
    select,
    schedule,
    unschedule,
    start,
    pause: () => setTimer(timer && { ...timer, status: "paused" }),
    resume: () => setTimer(timer && { ...timer, status: "running" }),
    stop: () => setTimer(null),
    extend,
    setFast: (next: boolean) => dispatch({ type: "fast", fast: next }),
    beginPlacing,
    nudge,
    placeNear,
    confirmPlacing,
    cancelPlacing,
    add,
    update,
    remove,
    toggleDone,
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** What a screen reader hears while a slot is being chosen. */
export const placingWords = ({ placing }: Planner) =>
  placing === null
    ? ""
    : `${placing.task.title}: ${span(placing.start, placing.task.duration)}. Arrow keys move it, Enter places it, Escape cancels.`

/** Seconds of focus left in a task's plan. */
export const remaining = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

/** The share of a task's plan that has been focused, 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.duration * 60))

/** A task as a screen reader hears it: title, place in the day, length and state. */
export const describe = (task: Task) =>
  [
    task.title,
    ...(task.start === null ? [] : [clock(task.start)]),
    length(task.duration),
    ...(task.done ? ["done"] : []),
  ].join(", ")
