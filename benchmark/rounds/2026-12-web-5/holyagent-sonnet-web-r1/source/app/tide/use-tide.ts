"use client"

import { useEffect, useReducer } from "react"

import { EXAMPLE_SESSIONS, EXAMPLE_TASKS, OPENING_CLOCK } from "./example"
import {
  clampStart,
  clockText,
  conflictAt,
  DAY_END,
  isScheduled,
  lengthText,
  nearestStart,
  nextStart,
  remainingSeconds,
  type Session,
  SLOT,
  snap,
  spanText,
  type Task,
  type TaskDraft,
} from "./model"

/** How a drop onto a taken slot is answered: moved to the nearest free slot, or refused. */
export type FitPolicy = "nearest" | "strict"

export interface Timer {
  readonly taskId: number
  readonly status: "running" | "paused" | "finished"
}

export interface Notice {
  readonly id: number
  readonly text: string
  readonly tone: "info" | "error"
  /** A quiet notice is announced to a screen reader and not shown. */
  readonly quiet: boolean
  /** The task as it was before the change, when the change can be undone. */
  readonly undo?: { readonly task: Task; readonly index: number }
}

export interface Placing {
  readonly taskId: number
  readonly start: number
}

interface State {
  readonly policy: FitPolicy
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** Seconds since midnight. */
  readonly clock: number
  readonly fast: boolean
  readonly timer: Timer | null
  readonly selectedId: number | null
  /** The task being placed with the keyboard, and where it would land. */
  readonly placing: Placing | null
  readonly notice: Notice | null
  readonly nextId: number
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "add"; readonly draft: TaskDraft }
  | { readonly type: "edit"; readonly id: number; readonly draft: TaskDraft }
  | { readonly type: "toggleDone"; readonly id: number }
  | { readonly type: "remove"; readonly id: number }
  | { readonly type: "undo" }
  | { readonly type: "schedule"; readonly id: number; readonly start: number }
  | { readonly type: "unschedule"; readonly id: number }
  | { readonly type: "start"; readonly id: number }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "extend" }
  | { readonly type: "select"; readonly id: number | null }
  | { readonly type: "placeBegin"; readonly id: number }
  | { readonly type: "placeNudge"; readonly steps: number }
  | { readonly type: "placeConfirm" }
  | { readonly type: "placeCancel" }
  | { readonly type: "setFast"; readonly fast: boolean }
  | { readonly type: "say"; readonly text: string; readonly tone: Notice["tone"] }
  | { readonly type: "dismiss" }

const say = (
  state: State,
  text: string,
  options: { tone?: Notice["tone"]; quiet?: boolean; undo?: Notice["undo"] } = {},
): State => ({
  ...state,
  notice: {
    id: (state.notice?.id ?? 0) + 1,
    text,
    tone: options.tone ?? "info",
    quiet: options.quiet ?? false,
    ...(options.undo === undefined ? {} : { undo: options.undo }),
  },
})

const replace = (state: State, task: Task): State => ({
  ...state,
  tasks: state.tasks.map((other) => (other.id === task.id ? task : other)),
})

const undoOf = (state: State, task: Task) => ({
  task,
  index: state.tasks.findIndex((other) => other.id === task.id),
})

const FULL = "There is no gap left that is long enough for it today."

const schedule = (state: State, task: Task, wanted: number): State => {
  const target = clampStart(snap(wanted), task.minutes)
  const blocker = conflictAt(state.tasks, task.id, target, task.minutes)
  if (blocker !== undefined && state.policy === "strict")
    return say(
      state,
      `${clockText(target)} is taken by ${blocker.title}. ${task.title} ${task.start === null ? "keeps waiting" : `stays at ${clockText(task.start)}`}.`,
      { tone: "error" },
    )
  const start = nearestStart(state.tasks, task.id, task.minutes, wanted)
  if (start === null) return say(state, FULL, { tone: "error" })
  if (start === task.start) return { ...state, selectedId: task.id }
  return say(
    { ...replace(state, { ...task, start }), selectedId: task.id },
    `${task.title} is set for ${spanText(start, task.minutes)}.`,
    { undo: undoOf(state, task) },
  )
}

/** Opens a session of focus at the present moment. */
const run = (state: State, task: Task): State => ({
  ...state,
  timer: { taskId: task.id, status: "running" },
  selectedId: task.id,
  sessions: [...state.sessions, { taskId: task.id, start: state.clock, end: state.clock }],
})

const start = (state: State, task: Task): State => {
  if (remainingSeconds(task) === 0)
    return say(state, `${task.title} has no time left. Add 15 minutes to go on.`, { tone: "error" })
  const open = task.done ? { ...task, done: false } : task
  if (isScheduled(open))
    return say(run(replace(state, open), open), `Focus started on ${open.title}.`, { quiet: true })
  const now = state.clock / 60
  const slot = nextStart(state.tasks, open.id, open.minutes, now)
  if (slot === null)
    return say(run(state, open), `Focus started on ${open.title}, off the timeline: today is full.`)
  return say(
    run(replace(state, { ...open, start: slot }), open),
    `Focus started. ${open.title} is set for ${spanText(slot, open.minutes)}, the next free gap.`,
  )
}

const tick = (state: State, seconds: number): State => {
  const elapsed = Math.min(seconds, DAY_END * 60 - state.clock)
  if (elapsed <= 0) return state
  const next = { ...state, clock: state.clock + elapsed }
  if (state.timer?.status !== "running") return next
  const { taskId } = state.timer
  const task = state.tasks.find((other) => other.id === taskId)
  if (task === undefined) return { ...next, timer: null }
  const spent = Math.min(elapsed, remainingSeconds(task))
  const focused = replace(
    {
      ...next,
      sessions: state.sessions.map((session, index) =>
        index === state.sessions.length - 1 ? { ...session, end: session.end + spent } : session,
      ),
    },
    { ...task, focused: task.focused + spent },
  )
  if (spent < elapsed || remainingSeconds(task) === spent)
    return say(
      { ...focused, timer: { taskId, status: "finished" } },
      `Time is up for ${task.title}.`,
    )
  return focused
}

const edit = (state: State, task: Task, draft: TaskDraft): State => {
  const wanted = { ...task, ...draft }
  const clash =
    wanted.start !== null &&
    (conflictAt(state.tasks, task.id, wanted.start, wanted.minutes) !== undefined ||
      wanted.start + wanted.minutes > DAY_END)
  const placed =
    clash && wanted.start !== null
      ? { ...wanted, start: nearestStart(state.tasks, task.id, wanted.minutes, wanted.start) }
      : wanted
  const moved = !clash
    ? ""
    : placed.start === null
      ? " It no longer fits today, so it waits with the others."
      : ` It moved to ${clockText(placed.start)} to fit.`
  const timer =
    state.timer?.taskId === task.id && remainingSeconds(placed) === 0
      ? { taskId: task.id, status: "finished" as const }
      : state.timer
  return say({ ...replace(state, placed), timer }, `${placed.title} is saved.${moved}`, {
    undo: undoOf(state, task),
  })
}

const nudge = (state: State, placing: Placing, steps: number): State => {
  const task = state.tasks.find((other) => other.id === placing.taskId)
  if (task === undefined) return state
  const direction = Math.sign(steps) * SLOT
  let target = clampStart(placing.start + steps * SLOT, task.minutes)
  if (state.policy === "nearest") {
    while (
      conflictAt(state.tasks, task.id, target, task.minutes) !== undefined &&
      clampStart(target + direction, task.minutes) !== target
    )
      target = clampStart(target + direction, task.minutes)
    if (conflictAt(state.tasks, task.id, target, task.minutes) !== undefined) return state
  }
  return { ...state, placing: { ...placing, start: target } }
}

const undo = (state: State): State => {
  const before = state.notice?.undo
  if (before === undefined) return state
  const current = state.tasks.find((task) => task.id === before.task.id)
  const taken =
    before.task.start !== null &&
    conflictAt(state.tasks, before.task.id, before.task.start, before.task.minutes) !== undefined
  const restored: Task = {
    ...before.task,
    start: taken ? null : before.task.start,
    focused: current?.focused ?? before.task.focused,
  }
  const tasks =
    current === undefined
      ? state.tasks.toSpliced(before.index, 0, restored)
      : state.tasks.map((task) => (task.id === restored.id ? restored : task))
  return say({ ...state, tasks, selectedId: restored.id }, `Undone: ${restored.title}.`)
}

const withoutTimer = (state: State, id: number) =>
  state.timer?.taskId === id ? { ...state, timer: null } : state

const onTask = (state: State, action: Action & { readonly id: number }, task: Task): State => {
  switch (action.type) {
    case "edit":
      return edit(state, task, action.draft)
    case "toggleDone": {
      const done = !task.done
      return say(
        withoutTimer(replace(state, { ...task, done }), done ? task.id : -1),
        done ? `${task.title} is done.` : `${task.title} is open again.`,
        { undo: undoOf(state, task) },
      )
    }
    case "remove":
      return say(
        {
          ...withoutTimer(state, task.id),
          tasks: state.tasks.filter((other) => other.id !== task.id),
          selectedId: state.selectedId === task.id ? null : state.selectedId,
        },
        `${task.title} is removed.`,
        { undo: undoOf(state, task) },
      )
    case "schedule":
      return schedule({ ...state, placing: null }, task, action.start)
    case "unschedule":
      return task.start === null
        ? state
        : say(
            {
              ...withoutTimer(replace(state, { ...task, start: null }), task.id),
              selectedId: task.id,
            },
            `${task.title} is off the timeline and waits with the others.`,
            { undo: undoOf(state, task) },
          )
    case "start":
      return start(state, task)
    case "placeBegin": {
      const from =
        task.start ?? nextStart(state.tasks, task.id, task.minutes, state.clock / 60) ?? null
      const slot = from ?? nearestStart(state.tasks, task.id, task.minutes, state.clock / 60)
      return slot === null
        ? say(state, FULL, { tone: "error" })
        : {
            ...state,
            selectedId: task.id,
            placing: { taskId: task.id, start: slot },
            // The last message would lie over the controls that place the task.
            notice: null,
          }
    }
    default:
      return state
  }
}

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "add": {
      const task: Task = { ...action.draft, id: state.nextId, done: false, focused: 0 }
      const added = {
        ...state,
        nextId: state.nextId + 1,
        tasks: [...state.tasks, { ...task, start: null }],
        selectedId: task.id,
      }
      if (task.start === null) return say(added, `${task.title} is added to the waiting tasks.`)
      const placed = schedule(added, { ...task, start: null }, task.start)
      return placed.notice === null
        ? placed
        : say(placed, placed.notice.text, { tone: placed.notice.tone })
    }
    case "undo":
      return undo(state)
    case "pause":
      return state.timer?.status === "running"
        ? say({ ...state, timer: { ...state.timer, status: "paused" } }, "Focus paused.", {
            quiet: true,
          })
        : state
    case "stop":
      return state.timer === null
        ? state
        : say({ ...state, timer: null }, "Focus stopped. The time so far is kept.", { quiet: true })
    case "extend": {
      const task = state.tasks.find((other) => other.id === state.timer?.taskId)
      if (task === undefined) return state
      const minutes = task.minutes + SLOT
      const blocker =
        task.start === null ? undefined : conflictAt(state.tasks, task.id, task.start, minutes)
      if (blocker !== undefined)
        return say(state, `${blocker.title} starts right after. Move it to make room.`, {
          tone: "error",
        })
      if (task.start !== null && task.start + minutes > DAY_END)
        return say(state, "The day ends right after it.", { tone: "error" })
      const longer = { ...task, minutes }
      return say(
        run(replace(state, longer), longer),
        `${task.title} is now ${lengthText(minutes)} long.`,
      )
    }
    case "select":
      return { ...state, selectedId: action.id }
    case "placeNudge":
      return state.placing === null ? state : nudge(state, state.placing, action.steps)
    case "placeConfirm": {
      const { placing } = state
      const task = state.tasks.find((other) => other.id === placing?.taskId)
      if (placing === null || task === undefined) return { ...state, placing: null }
      const blocked =
        state.policy === "strict" &&
        conflictAt(state.tasks, task.id, placing.start, task.minutes) !== undefined
      const placed = schedule(state, task, placing.start)
      return blocked ? placed : { ...placed, placing: null }
    }
    case "placeCancel":
      return say({ ...state, placing: null }, "Move cancelled.", { quiet: true })
    case "setFast":
      return { ...state, fast: action.fast }
    case "say":
      return say(state, action.text, { tone: action.tone })
    case "dismiss":
      return { ...state, notice: null }
    default: {
      const task = state.tasks.find((other) => other.id === action.id)
      return task === undefined ? state : onTask(state, action, task)
    }
  }
}

const opening = (policy: FitPolicy): State => ({
  policy,
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  clock: OPENING_CLOCK,
  fast: false,
  timer: null,
  selectedId: null,
  placing: null,
  notice: null,
  nextId: EXAMPLE_TASKS.length + 1,
})

/** The clock moves four times a second when it is fast: a second of it is a minute of the day. */
const FAST_STEP = 15

/**
 * The planner of one vision, in memory: its tasks, the clock, the focus timer and the notices. The
 * clock opens on the example's morning and runs in real time, or a minute a second when `fast`.
 */
export const useTide = (policy: FitPolicy = "nearest") => {
  const [state, dispatch] = useReducer(reduce, policy, opening)
  const { fast, notice } = state

  useEffect(() => {
    const step = fast ? 250 : 1000
    let last = Date.now()
    const timer = window.setInterval(() => {
      const steps = Math.floor((Date.now() - last) / step)
      if (steps < 1) return
      last += steps * step
      dispatch({ type: "tick", seconds: fast ? Math.min(steps, 8) * FAST_STEP : steps })
    }, step / 5)
    return () => window.clearInterval(timer)
  }, [fast])

  const noticeId = notice?.id
  const lasting = notice?.undo !== undefined
  useEffect(() => {
    if (noticeId === undefined) return undefined
    const timer = window.setTimeout(() => dispatch({ type: "dismiss" }), lasting ? 12_000 : 7000)
    return () => window.clearTimeout(timer)
  }, [noticeId, lasting])

  const task = (id: number | null | undefined) =>
    id === null || id === undefined ? undefined : state.tasks.find((other) => other.id === id)
  const now = state.clock / 60
  const current = state.tasks.find(
    (other) =>
      isScheduled(other) && !other.done && other.start <= now && now < other.start + other.minutes,
  )
  const upcoming = state.tasks
    .filter(isScheduled)
    .filter((other) => !other.done && other.start > now)
    .toSorted((a, b) => a.start - b.start)[0]
  const selected = task(state.selectedId)
  const timed = task(state.timer?.taskId)

  return {
    ...state,
    /** The present moment in minutes since midnight. */
    now,
    selected,
    /** The task the timer is on, running or paused. */
    timed,
    /** The task the focus panel is about: the timed one, else the selected, current or next one. */
    focusTask: timed ?? selected ?? current ?? upcoming,
    current,
    upcoming,
    placingTask: task(state.placing?.taskId),
    running: state.timer?.status === "running",
    add: (draft: TaskDraft) => dispatch({ type: "add", draft }),
    edit: (id: number, draft: TaskDraft) => dispatch({ type: "edit", id, draft }),
    toggleDone: (id: number) => dispatch({ type: "toggleDone", id }),
    remove: (id: number) => dispatch({ type: "remove", id }),
    undo: () => dispatch({ type: "undo" }),
    schedule: (id: number, at: number) => dispatch({ type: "schedule", id, start: at }),
    unschedule: (id: number) => dispatch({ type: "unschedule", id }),
    /** Starts focus on a task, or goes on with it when it was paused. */
    start: (id: number) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    extend: () => dispatch({ type: "extend" }),
    select: (id: number | null) => dispatch({ type: "select", id }),
    placeBegin: (id: number) => dispatch({ type: "placeBegin", id }),
    placeNudge: (steps: number) => dispatch({ type: "placeNudge", steps }),
    placeConfirm: () => dispatch({ type: "placeConfirm" }),
    placeCancel: () => dispatch({ type: "placeCancel" }),
    setFast: (value: boolean) => dispatch({ type: "setFast", fast: value }),
    say: (text: string, tone: Notice["tone"] = "info") => dispatch({ type: "say", text, tone }),
    dismiss: () => dispatch({ type: "dismiss" }),
  }
}

export type Tide = ReturnType<typeof useTide>
