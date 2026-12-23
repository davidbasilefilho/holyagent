"use client"

import { useEffect, useReducer, useSyncExternalStore } from "react"

import { type CategoryId, DAY_END, OPENING_TIME, SLOT, type Task, TODAY_TASKS } from "./data"
import {
  clampStart,
  conflictOf,
  isScheduled,
  leftOf,
  lengthOf,
  nearestFree,
  nextFree,
  spanOf,
  timeOf,
} from "./time"

/** What a person fills in for a task. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

/** A task on its way to a place on the timeline, by the pointer or with the keyboard. */
export interface Placing {
  readonly id: string
  /** Where it would land, or null while it is held away from the timeline. */
  readonly start: number | null
  readonly by: "pointer" | "keys"
}

/** What just happened, in words: shown and read out by every vision. */
export interface Notice {
  readonly id: number
  readonly text: string
  readonly problem: boolean
  /** The task a "remove" can bring back. */
  readonly removed?: Task
}

export interface Session {
  readonly id: string
  readonly running: boolean
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  /** Seconds since midnight. */
  readonly now: number
  readonly session: Session | null
  readonly placing: Placing | null
  readonly notice: Notice | null
  readonly nextId: number
  /** What this vision calls the place where unscheduled tasks wait, as in "back in the inbox". */
  readonly pool: string
  /** Whether a held task slides to the nearest free time, or is refused where it would overlap. */
  readonly snaps: boolean
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore" }
  | { readonly type: "complete"; readonly id: string; readonly done: boolean }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "shelve"; readonly id: string }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "pickUp"; readonly id: string; readonly by: Placing["by"] }
  | { readonly type: "aim"; readonly start: number | null }
  | { readonly type: "nudge"; readonly minutes: number }
  | { readonly type: "land" }
  | { readonly type: "letGo" }
  | { readonly type: "dismiss"; readonly id: number }
  | { readonly type: "say"; readonly text: string; readonly problem: boolean }

const say = (state: State, text: string, problem = false, removed?: Task): State => ({
  ...state,
  notice: {
    id: (state.notice?.id ?? 0) + 1,
    text,
    problem,
    ...(removed === undefined ? {} : { removed }),
  },
})

const patch = (state: State, id: string, change: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

const moveTo = (state: State, task: Task, start: number): State => {
  const conflict = conflictOf(state.tasks, task.id, start, task.minutes)
  if (conflict !== undefined && conflict.start !== null)
    return say(
      state,
      `${task.title} would overlap ${conflict.title}, ${spanOf(conflict.start, conflict.minutes)}. Pick another time.`,
      true,
    )
  return say(
    { ...patch(state, task.id, { start }), placing: null },
    `${task.title} is at ${spanOf(start, task.minutes)}.`,
  )
}

const tick = (state: State, seconds: number): State => {
  const now = Math.min(DAY_END * 60, state.now + seconds)
  const active = state.session?.running === true ? state.session : null
  const task = state.tasks.find(({ id }) => id === active?.id)
  if (active === null || task === undefined) return { ...state, now }
  const focused = Math.min(task.minutes * 60, task.focused + seconds)
  const next = { ...patch(state, task.id, { focused }), now }
  return focused < task.minutes * 60
    ? next
    : say(
        { ...next, session: { ...active, running: false } },
        `Time is up on ${task.title}. Mark it done or add 15 minutes.`,
      )
}

const startFocus = (state: State, task: Task): State => {
  const session: Session = { id: task.id, running: true }
  if (leftOf(task) === 0)
    return say(state, `${task.title} has no time left. Add 15 minutes to go on.`, true)
  const ready = patch(state, task.id, { done: false })
  if (isScheduled(task))
    return say(
      { ...ready, session, placing: null },
      `Focusing on ${task.title}, ${lengthOf(Math.ceil(leftOf(task) / 60))} left.`,
    )
  const from = Math.floor(state.now / 60 / SLOT) * SLOT
  const start =
    nextFree(state.tasks, task.id, from, task.minutes) ??
    nearestFree(state.tasks, task.id, from, task.minutes)
  if (start === null) return say(state, `The day has no room left for ${task.title}.`, true)
  return say(
    { ...patch(ready, task.id, { start }), session, placing: null },
    `Focusing on ${task.title}. It takes the next free time, ${spanOf(start, task.minutes)}.`,
  )
}

const reduce = (state: State, action: Action): State => {
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "add": {
      const added: Task = { ...action.draft, id: `n${state.nextId}`, focused: 0, done: false }
      const where =
        added.start === null ? `is in ${state.pool}` : `is at ${spanOf(added.start, added.minutes)}`
      return say(
        { ...state, nextId: state.nextId + 1, tasks: [...state.tasks, added] },
        `${added.title} ${where}.`,
      )
    }
    case "edit": {
      return say(patch(state, action.id, action.draft), `Saved ${action.draft.title}.`)
    }
    case "remove": {
      const removed = find(action.id)
      if (removed === undefined) return state
      return say(
        {
          ...state,
          tasks: state.tasks.filter(({ id }) => id !== action.id),
          session: state.session?.id === action.id ? null : state.session,
          placing: state.placing?.id === action.id ? null : state.placing,
        },
        `Removed ${removed.title}.`,
        false,
        removed,
      )
    }
    case "restore": {
      const removed = state.notice?.removed
      if (removed === undefined) return state
      const taken =
        removed.start !== null &&
        conflictOf(state.tasks, removed.id, removed.start, removed.minutes) !== undefined
      const back = taken ? { ...removed, start: null } : removed
      return say(
        { ...state, tasks: [...state.tasks, back] },
        taken
          ? `${removed.title} is back in ${state.pool}: its time was taken.`
          : `${removed.title} is back.`,
      )
    }
    case "complete": {
      const task = find(action.id)
      if (task === undefined) return state
      const next = patch(state, action.id, { done: action.done })
      return say(
        { ...next, session: state.session?.id === action.id ? null : state.session },
        action.done ? `Done: ${task.title}.` : `${task.title} is open again.`,
      )
    }
    case "schedule": {
      const task = find(action.id)
      return task === undefined
        ? state
        : moveTo(state, task, clampStart(action.start, task.minutes))
    }
    case "shelve": {
      const task = find(action.id)
      if (task === undefined) return state
      const next = { ...patch(state, action.id, { start: null }), placing: null }
      return task.start === null
        ? next
        : say(
            { ...next, session: state.session?.id === action.id ? null : state.session },
            `${task.title} is back in ${state.pool}.`,
          )
    }
    case "extend": {
      const task = find(action.id)
      if (task === undefined) return state
      const conflict =
        task.start === null
          ? undefined
          : conflictOf(state.tasks, task.id, task.start, task.minutes + SLOT)
      if (conflict !== undefined)
        return say(state, `No room to add 15 minutes: ${conflict.title} comes next.`, true)
      if (task.start !== null && task.start + task.minutes + SLOT > DAY_END)
        return say(state, "No room to add 15 minutes: the day ends here.", true)
      return say(
        patch(state, task.id, { minutes: task.minutes + SLOT }),
        `Added 15 minutes to ${task.title}.`,
      )
    }
    case "start": {
      const task = find(action.id)
      return task === undefined ? state : startFocus(state, task)
    }
    case "pause":
      return state.session === null
        ? state
        : say({ ...state, session: { ...state.session, running: false } }, "Paused.")
    case "stop": {
      const task = find(state.session?.id ?? "")
      return say(
        { ...state, session: null },
        task === undefined
          ? "Stopped."
          : `Stopped. ${lengthOf(Math.floor(task.focused / 60))} focused on ${task.title}.`,
      )
    }
    case "pickUp": {
      const task = find(action.id)
      if (task === undefined) return state
      if (action.by === "pointer")
        return { ...state, placing: { id: task.id, start: task.start, by: "pointer" } }
      const from = task.start ?? Math.ceil(state.now / 60 / SLOT) * SLOT
      const start =
        nextFree(state.tasks, task.id, from, task.minutes) ??
        nearestFree(state.tasks, task.id, from, task.minutes)
      return start === null
        ? say(state, `The day has no room left for ${task.title}.`, true)
        : { ...state, placing: { id: task.id, start, by: "keys" } }
    }
    case "aim": {
      const task = find(state.placing?.id ?? "")
      if (task === undefined || state.placing === null) return state
      const start =
        action.start === null
          ? null
          : state.snaps
            ? nearestFree(state.tasks, task.id, action.start, task.minutes)
            : clampStart(action.start, task.minutes)
      return start === state.placing.start
        ? state
        : { ...state, placing: { ...state.placing, start } }
    }
    case "nudge": {
      const task = find(state.placing?.id ?? "")
      const from = state.placing?.start ?? null
      if (task === undefined || state.placing === null || from === null) return state
      const target = clampStart(from + action.minutes, task.minutes)
      const start = state.snaps
        ? (nextFree(state.tasks, task.id, target, task.minutes, action.minutes > 0 ? 1 : -1) ??
          from)
        : target
      return { ...state, placing: { ...state.placing, start } }
    }
    case "land": {
      const task = find(state.placing?.id ?? "")
      const start = state.placing?.start ?? null
      if (task === undefined || state.placing === null || start === null)
        return { ...state, placing: null }
      const next = moveTo(state, task, start)
      // Dropped where it does not fit, a dragged task goes back; one moved by keys stays in hand.
      return state.placing.by === "pointer" ? { ...next, placing: null } : next
    }
    case "letGo":
      return { ...state, placing: null }
    case "dismiss":
      return state.notice?.id === action.id ? { ...state, notice: null } : state
    case "say":
      return say(state, action.text, action.problem)
  }
}

/** Puts the keyboard on a task's own control once the page has drawn it. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-task="${id}"]`)?.focus({ preventScroll: false })
  })
}

/** Puts the keyboard on "Undo" after a task was removed, since its own controls are gone. */
const focusUndo = () => {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>("[data-undo]")?.focus({ preventScroll: true })
  })
}

/**
 * Where the keyboard goes when a small popup closes: to the task being placed or the dialog it
 * opened, or else back to where it was.
 */
export const afterPopup = () =>
  document.querySelector<HTMLElement>("[data-ghost]") ??
  document.querySelector<HTMLElement>("[data-editor] input") ??
  true

/** How many example seconds pass in a second when the day is sped up: a minute each second. */
export const FAST = 60

const NOTICE_MS = 9000
/** A notice that offers to undo waits longer. */
const UNDO_MS = 20_000

/** One vision's own copy of the example day, its clock and everything that can be done to it. */
export function useTide(options: { readonly pool: string; readonly snaps?: boolean }) {
  const [state, dispatch] = useReducer(reduce, {
    tasks: TODAY_TASKS,
    now: OPENING_TIME,
    session: null,
    placing: null,
    notice: null,
    nextId: 1,
    pool: options.pool,
    snaps: options.snaps ?? true,
  })
  const [fast, setFast] = useReducer((_: boolean, next: boolean) => next, false)

  // The clock counts whole seconds of real time, however late the browser calls back.
  useEffect(() => {
    let last = performance.now()
    let owed = 0
    const timer = setInterval(
      () => {
        const at = performance.now()
        owed += ((at - last) / 1000) * (fast ? FAST : 1)
        last = at
        const seconds = Math.floor(owed)
        if (seconds === 0) return
        owed -= seconds
        dispatch({ type: "tick", seconds })
      },
      fast ? 250 : 200,
    )
    return () => clearInterval(timer)
  }, [fast])

  const noticeId = state.notice?.id
  const undoable = state.notice?.removed !== undefined
  useEffect(() => {
    if (noticeId === undefined) return
    const timer = setTimeout(
      () => dispatch({ type: "dismiss", id: noticeId }),
      undoable ? UNDO_MS : NOTICE_MS,
    )
    return () => clearTimeout(timer)
  }, [noticeId, undoable])

  const placingId = state.placing?.id
  const placingTask = state.tasks.find(({ id }) => id === placingId)
  const sessionTask = state.tasks.find(({ id }) => id === state.session?.id)

  return {
    tasks: state.tasks,
    /** Seconds since midnight. */
    now: state.now,
    session: state.session,
    /** The task the timer is on. */
    sessionTask,
    placing: state.placing,
    placingTask,
    /** The task a held task would overlap where it is. */
    placingConflict:
      placingTask === undefined || state.placing === null || state.placing.start === null
        ? undefined
        : conflictOf(state.tasks, placingTask.id, state.placing.start, placingTask.minutes),
    notice: state.notice,
    fast,
    setFast,
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    remove: (id: string) => {
      dispatch({ type: "remove", id })
      focusUndo()
    },
    restore: () => {
      const id = state.notice?.removed?.id
      dispatch({ type: "restore" })
      if (id !== undefined) focusTask(id)
    },
    complete: (id: string, done: boolean) => dispatch({ type: "complete", id, done }),
    schedule: (id: string, start: number) => dispatch({ type: "schedule", id, start }),
    shelve: (id: string) => {
      dispatch({ type: "shelve", id })
      focusTask(id)
    },
    extend: (id: string) => dispatch({ type: "extend", id }),
    start: (id: string) => {
      dispatch({ type: "start", id })
      // A waiting task leaves the list it was started from.
      if (state.tasks.find((task) => task.id === id)?.start === null) focusTask(id)
    },
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    pickUp: (id: string, by: Placing["by"]) => dispatch({ type: "pickUp", id, by }),
    aim: (start: number | null) => dispatch({ type: "aim", start }),
    nudge: (minutes: number) => dispatch({ type: "nudge", minutes }),
    /** Puts the held task down; the keyboard follows it. */
    land: () => {
      const { placing } = state
      dispatch({ type: "land" })
      if (placing?.by === "keys") focusTask(placing.id)
    },
    letGo: () => {
      const { placing } = state
      dispatch({ type: "letGo" })
      if (placing?.by === "keys") focusTask(placing.id)
    },
    dismiss: () => {
      if (noticeId !== undefined) dispatch({ type: "dismiss", id: noticeId })
    },
    say: (text: string, problem = false) => dispatch({ type: "say", text, problem }),
  }
}

export type Tide = ReturnType<typeof useTide>

/**
 * The props of the control that holds a task while the keyboard moves it: a slider whose value is
 * the start time, so a screen reader reads each step and hands the arrow keys to it.
 */
export const placingSlider = (tide: Tide, orientation: "horizontal" | "vertical", up = -SLOT) => {
  const { placing, placingTask, placingConflict } = tide
  const start = placing?.start ?? 0
  const minutes = placingTask?.minutes ?? 0
  const steps: Readonly<Record<string, number>> = {
    ArrowRight: SLOT,
    ArrowLeft: -SLOT,
    ArrowDown: -up,
    ArrowUp: up,
    PageDown: 60,
    PageUp: -60,
  }
  return {
    "data-ghost": "",
    role: "slider",
    tabIndex: 0,
    "aria-label": `Start time of ${placingTask?.title ?? "the task"}. Arrow keys move it, Enter puts it down, Escape cancels.`,
    "aria-orientation": orientation,
    "aria-valuemin": 6 * 60,
    "aria-valuemax": DAY_END,
    "aria-valuenow": start,
    "aria-valuetext":
      placingConflict === undefined
        ? spanOf(start, minutes)
        : `${timeOf(start)}, overlaps ${placingConflict.title}`,
    onKeyDown: (event: {
      readonly key: string
      readonly preventDefault: () => void
      readonly stopPropagation: () => void
    }) => {
      const step = steps[event.key]
      if (step !== undefined) tide.nudge(step)
      else if (event.key === "Home") tide.aim(6 * 60)
      else if (event.key === "End") tide.aim(DAY_END)
      else if (event.key === "Enter" || event.key === " ") tide.land()
      else if (event.key === "Escape") tide.letGo()
      else return
      event.preventDefault()
      event.stopPropagation()
    },
  } as const
}

const subscribeNever = () => () => undefined

const todayIso = () => {
  const today = new Date()
  const two = (value: number) => String(value).padStart(2, "0")
  return `${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}`
}

/** Today's date as `YYYY-MM-DD`: the day of the build in the exported page, then the real one. */
export const useToday = (builtOn: string) =>
  useSyncExternalStore(subscribeNever, todayIso, () => builtOn)

const subscribeMotion = (onChange: () => void) => {
  const query = matchMedia("(prefers-reduced-motion: reduce)")
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Whether the person asked for less motion. */
export const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches

export const useStill = () => useSyncExternalStore(subscribeMotion, prefersStill, () => false)
