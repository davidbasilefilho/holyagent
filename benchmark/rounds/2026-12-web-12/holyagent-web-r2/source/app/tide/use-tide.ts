"use client"

import { useEffect, useReducer, useState, useSyncExternalStore } from "react"

import { type Draft, EXAMPLE_NOW, type Task, TODAY, weekOf } from "./data"
import {
  blockerOf,
  byStart,
  clock,
  isScheduled,
  length,
  nextFree,
  remaining,
  summarise,
} from "./plan"

/** The focus timer: the task it runs on, whether it counts, and the seconds of this session. */
export interface Timer {
  readonly id: string
  readonly running: boolean
  readonly session: number
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  /** Seconds since midnight. */
  readonly now: number
  /** The task whose planned time just ran out, until it was announced. */
  readonly finished: string | null
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "put"; readonly task: Task }
  | { readonly type: "patch"; readonly id: string; readonly patch: Partial<Task> }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "timer"; readonly timer: Timer | null }
  | { readonly type: "announced" }

const LAST_SECOND = 24 * 3600 - 1

/** Sends a task whose place was taken in the meantime (before an undo, say) back to waiting. */
const settled = (tasks: ReadonlyArray<Task>, task: Task): Task =>
  task.start !== null && blockerOf(tasks, task.id, task.start, task.minutes) !== undefined
    ? { ...task, start: null }
    : task

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick": {
      const now = Math.min(LAST_SECOND, state.now + action.seconds)
      const { timer } = state
      const task = timer?.running ? state.tasks.find(({ id }) => id === timer.id) : undefined
      if (timer === null || task === undefined) return { ...state, now }
      const spent = Math.min(action.seconds, remaining(task))
      const over = remaining(task) - spent <= 0
      return {
        now,
        tasks: state.tasks.map((other) =>
          other.id === task.id ? { ...task, focused: task.focused + spent } : other,
        ),
        timer: over ? null : { ...timer, session: timer.session + spent },
        finished: over ? task.id : state.finished,
      }
    }
    case "put":
      return { ...state, tasks: [...state.tasks, settled(state.tasks, action.task)] }
    case "patch":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.id ? settled(state.tasks, { ...task, ...action.patch }) : task,
        ),
      }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
        timer: state.timer?.id === action.id ? null : state.timer,
      }
    case "timer":
      return { ...state, timer: action.timer }
    case "announced":
      return { ...state, finished: null }
  }
}

/** A short message to the person, with a way back when there is one. */
export interface Notice {
  readonly text: string
  readonly undo?: (() => void) | undefined
}

/** How many times faster than real time the preview clock runs when it is sped up. */
export const FAST = 60

/** Moves the keyboard to a task, or to the fallback, when the control that was used has gone. */
export const refocus = (id: string | null) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      // After a removal the same buttons may already belong to another task, so it always moves.
      const active = document.activeElement
      if (id !== null && active !== null && active !== document.body) return
      const seen = (selector: string) =>
        [...document.querySelectorAll<HTMLElement>(selector)].find(
          (element) => element.offsetParent !== null,
        )
      const target =
        (id === null ? undefined : seen(`[data-focus="${CSS.escape(id)}"]`)) ??
        seen("[data-focus-fallback]") ??
        seen("nav [aria-current]")
      target?.focus({ preventScroll: true })
    }),
  )
}

let created = 0

/**
 * The day in memory: the tasks, the clock and the focus timer, with everything a person can do to
 * them. `notify` is told what happened in words, so each vision can show it its own way.
 */
export const useTide = (notify: (notice: Notice) => void) => {
  const [state, dispatch] = useReducer(reduce, {
    tasks: TODAY,
    timer: null,
    now: EXAMPLE_NOW,
    finished: null,
  })
  const [selectedId, select] = useState<string | null>("budget")
  const [fast, setFast] = useState(false)
  const { tasks, timer, finished } = state
  const tick = fast ? 250 : 1000

  useEffect(() => {
    let last = performance.now()
    const interval = setInterval(() => {
      const time = performance.now()
      const seconds = ((time - last) / 1000) * (fast ? FAST : 1)
      last = time
      dispatch({ type: "tick", seconds })
    }, tick)
    return () => clearInterval(interval)
  }, [fast, tick])

  const find = (id: string) => tasks.find((task) => task.id === id)
  const finishedTitle = finished === null ? undefined : find(finished)?.title

  useEffect(() => {
    if (finished === null) return
    dispatch({ type: "announced" })
    if (finishedTitle !== undefined)
      notify({ text: `Time is up for ${finishedTitle}. Mark it done, or edit it to add time.` })
  }, [finished, finishedTitle, notify])

  const schedule = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const blocker = blockerOf(tasks, id, start, task.minutes)
    if (blocker !== undefined) {
      notify({ text: `${task.title} does not fit at ${clock(start)}: ${blocker.title} is there.` })
      return false
    }
    dispatch({ type: "patch", id, patch: { start } })
    select(id)
    if (task.start !== start)
      notify({
        text: `${task.title} is set for ${clock(start)}.`,
        undo: () => dispatch({ type: "patch", id, patch: { start: task.start } }),
      })
    refocus(id)
    return true
  }

  const stop = () => {
    if (timer === null) return
    dispatch({ type: "timer", timer: null })
    const task = find(timer.id)
    if (task !== undefined)
      notify({
        text:
          timer.session < 60
            ? `Stopped ${task.title}.`
            : `Stopped ${task.title} after ${length(timer.session / 60)}.`,
      })
  }

  const today = summarise(tasks)
  const scheduled = tasks.filter(isScheduled).toSorted(byStart)
  const selected = selectedId === null ? undefined : find(selectedId)
  const active = timer === null ? undefined : find(timer.id)

  return {
    tasks,
    scheduled,
    /** The task the focus panel is about: the one on the timer, else the chosen one, else the next. */
    current: active ?? selected ?? scheduled.find((task) => !task.done),
    waiting: tasks.filter((task) => task.start === null),
    today,
    timer,
    /** The task the timer is on, running or paused. */
    active,
    selected,
    select,
    /** Minutes since midnight, with the seconds as a fraction. */
    now: state.now / 60,
    fast,
    toggleFast: () => setFast(!fast),
    /** How long the clock takes from one update to the next, for transitions that glide with it. */
    tick,

    add: (draft: Draft) => {
      created += 1
      const id = `new-${created}`
      dispatch({ type: "put", task: { ...draft, id, focused: 0, done: false } })
      select(id)
      notify({
        text:
          draft.start === null
            ? `Added ${draft.title}.`
            : `Added ${draft.title} at ${clock(draft.start)}.`,
        undo: () => dispatch({ type: "remove", id }),
      })
      return id
    },
    update: (id: string, draft: Draft) => {
      dispatch({ type: "patch", id, patch: draft })
      notify({ text: `Saved ${draft.title}.` })
    },
    toggleDone: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      if (timer?.id === id) dispatch({ type: "timer", timer: null })
      dispatch({ type: "patch", id, patch: { done: !task.done } })
      notify({ text: task.done ? `${task.title} is open again.` : `Done: ${task.title}.` })
      refocus(id)
    },
    remove: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "remove", id })
      if (selectedId === id) select(null)
      notify({
        text: `Removed ${task.title}.`,
        undo: () => {
          dispatch({ type: "put", task })
          select(id)
        },
      })
      refocus(null)
    },
    schedule,
    unschedule: (id: string) => {
      const task = find(id)
      if (task === undefined || task.start === null) return
      dispatch({ type: "patch", id, patch: { start: null } })
      select(id)
      notify({
        text: `${task.title} is waiting again.`,
        undo: () => dispatch({ type: "patch", id, patch: { start: task.start } }),
      })
      refocus(id)
    },

    /** Starts the timer on a task; one that still waits takes the next free place first. */
    start: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      if (remaining(task) <= 0) {
        notify({ text: `${task.title} has no time left. Edit it to add some.` })
        return
      }
      if (task.start === null) {
        const place = nextFree(tasks, id, task.minutes, state.now / 60)
        if (place === undefined) {
          notify({ text: `No free place today for ${task.title}.` })
          return
        }
        dispatch({ type: "patch", id, patch: { start: place, done: false } })
        notify({ text: `${task.title} took the next free place, ${clock(place)}, and started.` })
      } else {
        if (task.done) dispatch({ type: "patch", id, patch: { done: false } })
        notify({ text: `Started ${task.title}.` })
      }
      select(id)
      dispatch({ type: "timer", timer: { id, running: true, session: 0 } })
      refocus(id)
    },
    pause: () => {
      if (timer !== null) dispatch({ type: "timer", timer: { ...timer, running: false } })
    },
    resume: () => {
      if (timer !== null) dispatch({ type: "timer", timer: { ...timer, running: true } })
    },
    stop,
  }
}

export type Tide = ReturnType<typeof useTide>

/**
 * What the timer's main control does for a task, with its name: every vision shows the same three
 * steps, start, pause and resume, in its own dress.
 */
export const mainAction = (tide: Tide, task: Task) => {
  if (tide.timer?.id !== task.id)
    return { state: "idle", label: "Start focus", run: () => tide.start(task.id) } as const
  return tide.timer.running
    ? ({ state: "running", label: "Pause", run: tide.pause } as const)
    : ({ state: "paused", label: "Resume", run: tide.resume } as const)
}

const never = () => () => undefined

/**
 * Today's date in the reader's time zone. The export is built on some earlier day, so the first
 * render uses that day and the reader's own replaces it at once.
 */
export const useToday = (builtOn: string) =>
  new Date(
    useSyncExternalStore(
      never,
      () => new Date().toDateString(),
      () => builtOn,
    ),
  )

/** The past week, today included as it stands. */
export const useWeek = (tide: Tide, today: Date) =>
  weekOf(today, tide.tasks).map((day) => ({ ...day, summary: summarise(day.tasks) }))

export type WeekDay = ReturnType<typeof useWeek>[number]

/** The week as one summary, with its longest day for scale and its strongest day by focus. */
export const totalsOf = (week: ReadonlyArray<WeekDay>) => ({
  ...summarise(week.flatMap((day) => day.tasks)),
  longest: Math.max(...week.map(({ summary }) => Math.max(summary.planned, summary.focused))),
  best: week.toSorted((a, b) => b.summary.focused - a.summary.focused)[0],
})

const onHash = (change: () => void) => {
  window.addEventListener("hashchange", change)
  return () => window.removeEventListener("hashchange", change)
}

/** The view named by the address, so a reload, a shared link and the back button all keep it. */
export const useView = <View extends string>(views: readonly [View, ...ReadonlyArray<View>]) => {
  const hash = useSyncExternalStore(
    onHash,
    () => window.location.hash.slice(1),
    () => "",
  )
  const view = views.find((name) => name === hash) ?? views[0]
  return [
    view,
    (next: View) => {
      if (next !== view) window.location.hash = next
    },
  ] as const
}
