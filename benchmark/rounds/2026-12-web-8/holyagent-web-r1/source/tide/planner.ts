"use client"

import { type KeyboardEvent, useEffect, useReducer } from "react"

import { type CategoryId, type Session, SESSIONS, type Task, TASKS, TODAY } from "./data"
import { clock, DAY_END, DAY_START, duration, LONGEST, SLOT, snap, spokenSpan } from "./time"

export type { Session, Task }

/** The task the focus timer is on. A finished timer has used up the task's planned time. */
export interface Timer {
  readonly taskId: string
  readonly status: "running" | "paused" | "finished"
}

/** Where a task would land if it were put down now, while it is dragged or placed with keys. */
export interface Preview {
  readonly id: string
  readonly start: number
  readonly via: "pointer" | "keys"
}

/** A message for the person: something that went wrong, ended, or can be undone. */
export interface Notice {
  readonly key: number
  readonly text: string
  readonly undo: boolean
}

/** The add or edit form. It keeps its content while it closes, so it can fade out whole. */
export interface Editor {
  readonly key: number
  readonly open: boolean
  readonly id: string | null
}

export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly now: number
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly preview: Preview | null
  readonly editor: Editor
  readonly notice: Notice | null
  /** What a screen reader is told about a change that sighted people see happen. */
  readonly said: string
  readonly fast: boolean
  readonly removed: Pick<State, "tasks" | "sessions"> | null
  readonly serial: number
}

type Action =
  | { readonly type: "tick"; readonly minutes: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "preview"; readonly preview: Preview | null }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "toggleDone"; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "edit"; readonly id: string | null }
  | { readonly type: "closeEditor" }
  | { readonly type: "save"; readonly id: string | null; readonly draft: Draft }
  | { readonly type: "fast"; readonly fast: boolean }

/** The task that is in the way of `minutes` from `start`, if any. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

/** Every quarter hour at which `minutes` fit between the other tasks. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string | null, minutes: number) =>
  Array.from(
    { length: (DAY_END - DAY_START - minutes) / SLOT + 1 },
    (_, index) => DAY_START + index * SLOT,
  ).filter((start) => conflictAt(tasks, id, start, minutes) === undefined)

/** The first free place from the current quarter hour on, else the first of the day. */
const nextFree = (state: State, task: Task) => {
  const starts = freeStarts(state.tasks, task.id, task.minutes)
  const quarter = Math.floor(state.now / SLOT) * SLOT
  return starts.find((start) => start >= quarter) ?? starts[0]
}

const patch = (state: State, id: string, change: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

const find = (state: State, id: string) => state.tasks.find((task) => task.id === id)

const notify = (state: State, text: string, undo = false): State => ({
  ...state,
  serial: state.serial + 1,
  notice: { key: state.serial + 1, text, undo },
})

const say = (state: State, said: string): State => ({ ...state, said })

const withoutTimer = (state: State, id: string): State =>
  state.timer?.taskId === id ? { ...state, timer: null } : state

const withoutPreview = (state: State, id: string): State =>
  state.preview?.id === id ? { ...state, preview: null } : state

const tick = (state: State, minutes: number): State => {
  const now = Math.min(DAY_END - 0.01, state.now + minutes)
  if (state.timer?.status !== "running") return { ...state, now }
  const { taskId } = state.timer
  const task = find(state, taskId)
  if (task === undefined) return { ...state, now, timer: null }
  const focused = Math.min(task.minutes, task.focused + (now - state.now))
  const moved: State = {
    ...patch(state, taskId, { focused }),
    now,
    sessions: state.sessions.map((session, index) =>
      index === state.sessions.length - 1 ? { ...session, to: now } : session,
    ),
  }
  if (focused < task.minutes) return moved
  return notify(
    { ...moved, timer: { taskId, status: "finished" } },
    `Time is up for “${task.title}”. Mark it done or add 15 minutes.`,
  )
}

const place = (state: State, id: string, wanted: number): State => {
  const task = find(state, id)
  if (task === undefined) return { ...state, preview: null }
  const start = snap(wanted, task.minutes)
  const conflict = conflictAt(state.tasks, id, start, task.minutes)
  if (conflict?.start != null)
    return notify(
      { ...state, preview: state.preview?.via === "keys" ? state.preview : null },
      `“${task.title}” does not fit at ${clock(start)}: “${conflict.title}” is there from ${spokenSpan(conflict.start, conflict.minutes)}.`,
    )
  return say(
    { ...patch(state, id, { start }), preview: null, selectedId: id, notice: null },
    `${task.title} is scheduled from ${spokenSpan(start, task.minutes)}.`,
  )
}

const begin = (state: State, id: string): State => {
  const task = find(state, id)
  if (task === undefined || task.done) return state
  if (task.focused >= task.minutes)
    return { ...state, selectedId: id, timer: { taskId: id, status: "finished" } }
  const free = task.start ?? nextFree(state, task)
  if (free === undefined)
    return notify(
      state,
      `There is no room left today for “${task.title}”. Move another task first.`,
    )
  return say(
    {
      ...patch(state, id, { start: free }),
      preview: null,
      selectedId: id,
      timer: { taskId: id, status: "running" },
      sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
    },
    task.start === null
      ? `Focusing on ${task.title}, now scheduled at ${clock(free)}.`
      : `Focusing on ${task.title}.`,
  )
}

const extend = (state: State, id: string): State => {
  const task = find(state, id)
  if (task === undefined) return state
  if (task.minutes + SLOT > LONGEST)
    return notify(state, `“${task.title}” is already as long as a task can be.`)
  if (task.start !== null) {
    const conflict = conflictAt(state.tasks, id, task.start, task.minutes + SLOT)
    if (conflict?.start != null)
      return notify(
        state,
        `There is no room to extend “${task.title}”: “${conflict.title}” starts at ${clock(conflict.start)}.`,
      )
    if (task.start + task.minutes + SLOT > DAY_END)
      return notify(state, `“${task.title}” already runs to the end of the day.`)
  }
  const longer = patch(state, id, { minutes: task.minutes + SLOT })
  return state.timer?.taskId === id && state.timer.status === "finished"
    ? begin(longer, id)
    : say(longer, `${task.title} now takes ${duration(task.minutes + SLOT)}.`)
}

const save = (state: State, id: string | null, draft: Draft): State => {
  const editor = { ...state.editor, open: false }
  if (id === null) {
    const added: Task = { id: `task-${state.serial + 1}`, ...draft, done: false, focused: 0 }
    return say(
      {
        ...state,
        editor,
        serial: state.serial + 1,
        tasks: [...state.tasks, added],
        selectedId: added.id,
      },
      `${draft.title} is added.`,
    )
  }
  const task = find(state, id)
  const focused = Math.min(task?.focused ?? 0, draft.minutes)
  return say({ ...patch(state, id, { ...draft, focused }), editor }, `${draft.title} is saved.`)
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.minutes)
    case "select":
      return { ...state, selectedId: action.id }
    case "preview":
      return { ...state, preview: action.preview }
    case "place":
      return place(state, action.id, action.start)
    case "unschedule": {
      const task = find(state, action.id)
      if (task === undefined) return state
      const kept = withoutPreview(withoutTimer(state, action.id), action.id)
      return say(
        { ...patch(kept, action.id, { start: null }), preview: null },
        `${task.title} is back with the waiting tasks.`,
      )
    }
    case "toggleDone": {
      const task = find(state, action.id)
      if (task === undefined) return state
      const kept = withoutPreview(withoutTimer(state, action.id), action.id)
      return say(
        patch(kept, action.id, { done: !task.done }),
        task.done ? `${task.title} is open again.` : `${task.title} is done.`,
      )
    }
    case "remove": {
      const task = find(state, action.id)
      if (task === undefined) return state
      const kept = withoutPreview(withoutTimer(state, action.id), action.id)
      return notify(
        {
          ...kept,
          tasks: state.tasks.filter(({ id }) => id !== action.id),
          sessions: state.sessions.filter(({ taskId }) => taskId !== action.id),
          selectedId: state.selectedId === action.id ? null : state.selectedId,
          removed: { tasks: state.tasks, sessions: state.sessions },
        },
        `“${task.title}” is removed.`,
        true,
      )
    }
    case "undo": {
      if (state.removed === null) return state
      const present = new Map(state.tasks.map((task) => [task.id, task]))
      const back = state.removed.tasks.find(({ id }) => !present.has(id))
      if (back === undefined) return { ...state, removed: null }
      const taken =
        back.start !== null &&
        conflictAt(state.tasks, back.id, back.start, back.minutes) !== undefined
      return say(
        {
          ...state,
          tasks: [...state.tasks, taken ? { ...back, start: null } : back],
          sessions: [
            ...state.removed.sessions.filter(({ taskId }) => taskId === back.id),
            ...state.sessions,
          ],
          selectedId: back.id,
          removed: null,
          notice: null,
        },
        `${back.title} is back.`,
      )
    }
    case "extend":
      return extend(state, action.id)
    case "start":
      return begin(state, action.id)
    case "pause":
      return state.timer?.status === "running"
        ? say({ ...state, timer: { ...state.timer, status: "paused" } }, "The timer is paused.")
        : state
    case "stop":
      return state.timer === null
        ? state
        : say(
            { ...state, timer: null, selectedId: state.timer.taskId },
            "The timer is stopped. The focused time is kept.",
          )
    case "edit":
      return {
        ...state,
        preview: null,
        serial: state.serial + 1,
        editor: { key: state.serial + 1, open: true, id: action.id },
      }
    case "closeEditor":
      return { ...state, editor: { ...state.editor, open: false } }
    case "save":
      return save(state, action.id, action.draft)
    case "fast":
      return { ...state, fast: action.fast }
  }
}

const INITIAL: State = {
  tasks: TASKS,
  sessions: SESSIONS,
  now: TODAY.now,
  timer: null,
  selectedId: "proposal",
  preview: null,
  editor: { key: 0, open: false, id: null },
  notice: null,
  said: "",
  fast: false,
  removed: null,
  serial: 0,
}

/** How much faster the day runs while the fast clock is on: a minute passes each second. */
const FAST = 60

/** Moves the keyboard to a task once it is drawn in its new place, or to the page's main list. */
const focusTask = (id: string) => {
  requestAnimationFrame(() => {
    const shown = [
      ...document.querySelectorAll<HTMLElement>(`[data-task="${CSS.escape(id)}"], [data-fallback]`),
    ].filter((element) => element.getClientRects().length > 0)
    const target = shown.find((element) => element.dataset["task"] === id) ?? shown[0]
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: "nearest", inline: "nearest" })
  })
}

/** The state of a day in Tide and everything that can be done with it. */
export function usePlanner() {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const { fast, preview, tasks, timer, selectedId } = state

  /** How often the clock moves, so a drawing of it can glide for exactly as long. */
  const tickMs = fast ? 200 : 1000

  useEffect(() => {
    let last = performance.now()
    const interval = setInterval(() => {
      const next = performance.now()
      dispatch({ type: "tick", minutes: ((next - last) / 60_000) * (fast ? FAST : 1) })
      last = next
    }, tickMs)
    return () => clearInterval(interval)
  }, [fast, tickMs])

  const placedAt = preview?.via === "keys" ? preview.start : null
  useEffect(() => {
    if (placedAt === null) return
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [placedAt])

  const get = (id: string | null | undefined) =>
    id == null ? undefined : tasks.find((task) => task.id === id)
  const scheduled = tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((left, right) => left.start - right.start)
  const waiting = tasks.filter((task) => task.start === null)
  const timerTask = get(timer?.taskId)
  const selected = get(selectedId)
  const previewTask = get(preview?.id)

  const nudge = (by: number) => {
    if (preview === null || previewTask === undefined) return
    dispatch({
      type: "preview",
      preview: { ...preview, start: snap(preview.start + by, previewTask.minutes) },
    })
  }
  const place = (id: string, start: number) => {
    dispatch({ type: "place", id, start })
    const task = get(id)
    if (
      task !== undefined &&
      conflictAt(tasks, id, snap(start, task.minutes), task.minutes) === undefined
    )
      focusTask(id)
  }
  const cancel = () => {
    if (preview === null) return
    dispatch({ type: "preview", preview: null })
    focusTask(preview.id)
  }

  return {
    ...state,
    tickMs,
    get,
    scheduled,
    waiting,
    selected,
    /** The task the timer is on, whether it runs, is paused or is finished. */
    timerTask,
    /** The task the focus panel is about: the timer's, else the selected one. */
    focus: timerTask ?? selected,
    running: timer?.status === "running",
    totals: {
      planned: scheduled.reduce((sum, { minutes }) => sum + minutes, 0),
      focused: scheduled.reduce((sum, { focused }) => sum + focused, 0),
      done: scheduled.filter(({ done }) => done).length,
      tasks: scheduled.length,
    },
    previewTask,
    /** The task that is in the way of the preview, if any. */
    conflict:
      preview === null || previewTask === undefined
        ? undefined
        : conflictAt(tasks, preview.id, preview.start, previewTask.minutes),
    select: (id: string | null) => dispatch({ type: "select", id }),
    setPreview: (next: Preview | null) => dispatch({ type: "preview", preview: next }),
    /** Starts placing a task with keys or taps: its outline appears at the next free time. */
    beginPlacing: (id: string) => {
      const task = get(id)
      if (task === undefined) return
      const start = task.start ?? nextFree(state, task) ?? DAY_START
      dispatch({ type: "select", id })
      dispatch({ type: "preview", preview: { id, start, via: "keys" } })
    },
    nudge,
    place,
    confirm: () => {
      if (preview !== null) place(preview.id, preview.start)
    },
    cancel,
    unschedule: (id: string) => {
      dispatch({ type: "unschedule", id })
      focusTask(id)
    },
    toggleDone: (id: string) => dispatch({ type: "toggleDone", id }),
    remove: (id: string) => {
      dispatch({ type: "remove", id })
      focusTask("")
    },
    undo: () => dispatch({ type: "undo" }),
    extend: (id: string) => dispatch({ type: "extend", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    add: () => dispatch({ type: "edit", id: null }),
    edit: (id: string) => dispatch({ type: "edit", id }),
    closeEditor: () => dispatch({ type: "closeEditor" }),
    save: (id: string | null, draft: Draft) => dispatch({ type: "save", id, draft }),
    setFast: (next: boolean) => dispatch({ type: "fast", fast: next }),
  }
}

export type Planner = ReturnType<typeof usePlanner>

const STEPS: Readonly<Record<string, number>> = {
  ArrowUp: -SLOT,
  ArrowLeft: -SLOT,
  ArrowDown: SLOT,
  ArrowRight: SLOT,
  PageUp: -60,
  PageDown: 60,
  Home: -DAY_END,
  End: DAY_END,
}

const takeFocus = (element: HTMLElement | null) => element?.focus({ preventScroll: true })

/**
 * Makes the outline of a task that is being placed with keys a slider over the day: arrows move it
 * by a quarter of an hour, page keys by an hour, Enter puts it down and Escape gives up.
 */
export const placementProps = (planner: Planner) => {
  const { preview, previewTask, conflict } = planner
  if (preview === null || previewTask === undefined || preview.via === "pointer")
    return { "data-preview": "", "aria-hidden": true } as const
  return {
    "data-preview": "",
    ref: takeFocus,
    role: "slider",
    tabIndex: 0,
    "aria-label": `Start of ${previewTask.title}`,
    "aria-valuemin": DAY_START,
    "aria-valuemax": DAY_END - previewTask.minutes,
    "aria-valuenow": preview.start,
    "aria-valuetext": `${spokenSpan(preview.start, previewTask.minutes)}, ${conflict === undefined ? "free, press Enter to put it here" : `overlaps ${conflict.title}`}`,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = STEPS[event.key]
      if (step !== undefined) planner.nudge(step)
      else if (event.key === "Enter" || event.key === " ") planner.confirm()
      else if (event.key === "Escape") planner.cancel()
      else return
      event.preventDefault()
    },
  } as const
}
