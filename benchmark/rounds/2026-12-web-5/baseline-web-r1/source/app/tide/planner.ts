import { useEffect, useReducer } from "react"

import {
  CATEGORIES,
  type Category,
  type Day,
  EXAMPLE_TASKS,
  OPENING_CLOCK,
  OPENING_TASK,
  PAST_DAYS,
  type Task,
  TODAY,
} from "./data"
import { clamp, clockText, DAY_END, DAY_START, spanText, STEP } from "./time"

/** What a person fills in for a task. */
export type Draft = Pick<Task, "title" | "category" | "duration" | "start">

/** The last thing the planner did or refused, in words, and a removed task that can come back. */
export interface Notice {
  readonly key: number
  readonly text: string
  readonly refused: boolean
  readonly taskId: string | null
  readonly removed: Task | null
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  /** The time of day in seconds since midnight. */
  readonly clock: number
  /** Whether the example clock runs sixty times faster than a real one. */
  readonly fast: boolean
  readonly focus: { readonly id: string; readonly running: boolean } | null
  readonly selected: string | null
  readonly notice: Notice
  readonly created: number
}

type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "edit"; readonly id: string; readonly draft: Draft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore" }
  | { readonly type: "place"; readonly id: string; readonly start: number }
  | { readonly type: "shelve"; readonly id: string }
  | { readonly type: "done"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "extend" }
  | { readonly type: "fast"; readonly on: boolean }
  | { readonly type: "say"; readonly text: string; readonly refused: boolean }

/** The first scheduled task that `start` and `duration` would overlap, leaving out task `id`. */
export const clashAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  duration: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      start < task.start + task.duration &&
      task.start < start + duration,
  ) ?? null

/** Whether a task of `duration` can lie at `start`: inside the day and over nothing else. */
export const fitsAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  duration: number,
) =>
  start >= DAY_START && start + duration <= DAY_END && clashAt(tasks, id, start, duration) === null

/** Every quarter hour at which a task of `duration` can lie. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string | null, duration: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + duration <= DAY_END; start += STEP)
    if (fitsAt(tasks, id, start, duration)) starts.push(start)
  return starts
}

/** The first free start at or after the present quarter hour, else the last free one before it. */
export const nextFreeStart = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  duration: number,
  clock: number,
) => {
  const quarter = Math.floor(clock / 60 / STEP) * STEP
  const starts = freeStarts(tasks, id, duration)
  return starts.find((start) => start >= quarter) ?? starts.at(-1) ?? null
}

/** The seconds of a task's plan that are not focused yet. */
export const secondsLeft = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

/** The share of a task's plan that is focused, from 0 to 1. */
export const progressOf = (task: Task) => clamp(task.focused / (task.duration * 60), 0, 1)

const change = (tasks: ReadonlyArray<Task>, id: string, patch: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...patch } : task))

const reduce = (state: State, action: Action): State => {
  const find = (id: string | undefined) => state.tasks.find((task) => task.id === id)
  const say = (
    text: string,
    taskId: string | null = null,
    removed: Task | null = null,
  ): { readonly notice: Notice } => ({
    notice: { key: state.notice.key + 1, text, refused: false, taskId, removed },
  })
  const refuse = (text: string, taskId: string | null = null) => ({
    ...state,
    notice: { key: state.notice.key + 1, text, refused: true, taskId, removed: null },
  })
  const withoutFocus = (id: string) => (state.focus?.id === id ? null : state.focus)

  switch (action.type) {
    case "tick": {
      const clock = Math.min(state.clock + action.seconds, DAY_END * 60)
      if (clock === state.clock) return state
      const task = state.focus?.running === true ? find(state.focus.id) : undefined
      if (task === undefined) return { ...state, clock }
      const focused = Math.min(task.focused + clock - state.clock, task.duration * 60)
      const over = focused >= task.duration * 60
      return {
        ...state,
        clock,
        tasks: change(state.tasks, task.id, { focused }),
        ...(over || clock >= DAY_END * 60
          ? {
              focus: { id: task.id, running: false },
              ...say(
                over
                  ? `Planned time is up for ${task.title}. Mark it done or add 15 min.`
                  : "The day is over, so the timer is paused.",
                task.id,
              ),
            }
          : {}),
      }
    }
    case "select":
      return { ...state, selected: action.id }
    case "add": {
      const { draft } = action
      const id = `new-${state.created + 1}`
      return {
        ...state,
        created: state.created + 1,
        selected: id,
        tasks: [...state.tasks, { ...draft, id, done: false, focused: 0 }],
        ...say(
          draft.start === null
            ? `Added ${draft.title}.`
            : `Added ${draft.title}, ${spanText(draft.start, draft.duration)}.`,
          id,
        ),
      }
    }
    case "edit":
      return {
        ...state,
        focus: action.draft.start === null ? withoutFocus(action.id) : state.focus,
        tasks: change(state.tasks, action.id, {
          ...action.draft,
          focused: Math.min(find(action.id)?.focused ?? 0, action.draft.duration * 60),
        }),
        ...say(`Saved ${action.draft.title}.`, action.id),
      }
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      return {
        ...state,
        focus: withoutFocus(task.id),
        selected: state.selected === task.id ? null : state.selected,
        tasks: state.tasks.filter(({ id }) => id !== task.id),
        ...say(`Removed ${task.title}.`, null, task),
      }
    }
    case "restore": {
      const task = state.notice.removed
      if (task === null) return state
      const free = task.start === null || fitsAt(state.tasks, task.id, task.start, task.duration)
      return {
        ...state,
        selected: task.id,
        tasks: [...state.tasks, free ? task : { ...task, start: null }],
        ...say(
          free
            ? `${task.title} is back.`
            : `${task.title} is back with the waiting tasks, because its time is taken.`,
          task.id,
        ),
      }
    }
    case "place": {
      const task = find(action.id)
      if (task === undefined) return state
      const clash = clashAt(state.tasks, task.id, action.start, task.duration)
      if (clash?.start !== null && clash?.start !== undefined)
        return refuse(
          `${task.title} does not fit at ${clockText(action.start)}: it would overlap ${clash.title}, ${spanText(clash.start, clash.duration)}.`,
          task.id,
        )
      if (!fitsAt(state.tasks, task.id, action.start, task.duration))
        return refuse(`${task.title} would run past ${clockText(DAY_END)}.`, task.id)
      return {
        ...state,
        selected: task.id,
        tasks: change(state.tasks, task.id, { start: action.start }),
        ...say(`${task.title} is set for ${spanText(action.start, task.duration)}.`, task.id),
      }
    }
    case "shelve": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return state
      return {
        ...state,
        focus: withoutFocus(task.id),
        tasks: change(state.tasks, task.id, { start: null }),
        ...say(`${task.title} is off the day and waiting again.`, task.id),
      }
    }
    case "done": {
      const task = find(action.id)
      if (task === undefined) return state
      return {
        ...state,
        focus: task.done ? state.focus : withoutFocus(task.id),
        tasks: change(state.tasks, task.id, { done: !task.done }),
        ...say(task.done ? `${task.title} is open again.` : `Done: ${task.title}.`, task.id),
      }
    }
    case "start": {
      const task = find(action.id)
      if (task === undefined) return refuse("Select a task first, then start the timer.")
      if (task.done) return refuse(`${task.title} is done. Reopen it to focus on it.`, task.id)
      if (secondsLeft(task) === 0)
        return refuse(`${task.title} has no planned time left. Add 15 min to go on.`, task.id)
      if (state.clock >= DAY_END * 60) return refuse("The day is over.", task.id)
      const start = task.start ?? nextFreeStart(state.tasks, task.id, task.duration, state.clock)
      if (start === null)
        return refuse(`The day has no free ${task.duration} min for ${task.title}.`, task.id)
      return {
        ...state,
        selected: task.id,
        focus: { id: task.id, running: true },
        tasks: change(state.tasks, task.id, { start }),
        ...say(
          task.start === null
            ? `Focusing on ${task.title}, set for ${spanText(start, task.duration)}.`
            : `Focusing on ${task.title}.`,
          task.id,
        ),
      }
    }
    case "pause": {
      const task = find(state.focus?.id)
      if (task === undefined || state.focus?.running !== true) return state
      return {
        ...state,
        focus: { id: task.id, running: false },
        ...say(`Paused ${task.title}.`, task.id),
      }
    }
    case "stop": {
      const task = find(state.focus?.id)
      if (task === undefined) return state
      return {
        ...state,
        focus: null,
        selected: task.id,
        ...say(`Stopped. ${Math.floor(task.focused / 60)} min focused on ${task.title}.`, task.id),
      }
    }
    case "extend": {
      const task = subjectOf(state)
      if (task === null || task.start === null) return state
      const end = task.start + task.duration
      const clash = clashAt(state.tasks, task.id, end, STEP)
      if (clash !== null) return refuse(`No room for 15 min more: ${clash.title} is next.`, task.id)
      if (end + STEP > DAY_END) return refuse("No room for 15 min more: the day ends.", task.id)
      return {
        ...state,
        tasks: change(state.tasks, task.id, { duration: task.duration + STEP }),
        ...say(`${task.title} now runs to ${clockText(end + STEP)}.`, task.id),
      }
    }
    case "fast":
      return { ...state, fast: action.on }
    case "say":
      return action.refused ? refuse(action.text) : { ...state, ...say(action.text) }
  }
}

/** The task the timer is about: the running one, else the selected one, else the paused one. */
const subjectOf = (state: State) => {
  const id =
    state.focus?.running === true ? state.focus.id : (state.selected ?? state.focus?.id ?? null)
  return state.tasks.find((task) => task.id === id) ?? null
}

const OPENING: State = {
  tasks: EXAMPLE_TASKS,
  clock: OPENING_CLOCK,
  fast: false,
  focus: { id: OPENING_TASK, running: false },
  selected: OPENING_TASK,
  notice: { key: 0, text: "", refused: false, taskId: null, removed: null },
  created: 0,
}

/** How far the clock moves in a second when it runs fast: a minute. */
const FAST = 60

const TICK_MS = 100

/** The figures of a set of tasks: minutes planned and focused, and how many are done. */
export const totalsOf = (tasks: ReadonlyArray<Task>) => ({
  planned: tasks.reduce((sum, task) => sum + task.duration, 0),
  focused: tasks.reduce((sum, task) => sum + task.focused, 0) / 60,
  done: tasks.filter((task) => task.done).length,
  count: tasks.length,
})

/** The minutes focused in each category over `days`, the largest first. */
export const focusByCategory = (days: ReadonlyArray<Day>) =>
  CATEGORIES.map((category) => ({
    category,
    minutes: days.reduce(
      (sum, { tasks }) =>
        sum + totalsOf(tasks.filter((task: Task) => task.category === category)).focused,
      0,
    ),
  })).toSorted((one, other) => other.minutes - one.minutes)

/** The state of a day in Tide, kept in memory, and everything that can be done to it. */
export const useTide = () => {
  const [state, dispatch] = useReducer(reduce, OPENING)
  const { fast } = state

  useEffect(() => {
    let last = performance.now()
    let due = 0
    const timer = setInterval(() => {
      const now = performance.now()
      due += ((now - last) / 1000) * (fast ? FAST : 1)
      last = now
      const seconds = Math.floor(due)
      if (seconds === 0) return
      due -= seconds
      dispatch({ type: "tick", seconds })
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [fast])

  const scheduled = state.tasks
    .filter((task) => task.start !== null)
    .toSorted((one, other) => (one.start ?? 0) - (other.start ?? 0))
  const waiting = state.tasks.filter((task) => task.start === null)
  const today: Day = {
    id: "today",
    name: TODAY.weekday,
    short: TODAY.short,
    date: TODAY.date,
    tasks: scheduled,
  }
  const subject = subjectOf(state)

  return {
    ...state,
    scheduled,
    waiting,
    subject,
    /** Whether the timer is running, on whichever task. */
    running: state.focus?.running === true,
    /** Whether the subject's session is open, running or paused. */
    open: subject !== null && state.focus?.id === subject.id,
    selectedTask: state.tasks.find((task) => task.id === state.selected) ?? null,
    /** The time of day in minutes since midnight. */
    now: state.clock / 60,
    totals: totalsOf(scheduled),
    week: [...PAST_DAYS, today],
    select: (id: string | null) => dispatch({ type: "select", id }),
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    restore: () => dispatch({ type: "restore" }),
    place: (id: string, start: number) => dispatch({ type: "place", id, start }),
    shelve: (id: string) => dispatch({ type: "shelve", id }),
    toggleDone: (id: string) => dispatch({ type: "done", id }),
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    extend: () => dispatch({ type: "extend" }),
    setFast: (on: boolean) => dispatch({ type: "fast", on }),
    say: (text: string, refused = false) => dispatch({ type: "say", text, refused }),
  }
}

export type Tide = ReturnType<typeof useTide>

/** A blank draft for the task dialog. */
export const blankDraft = (category: Category = "deep"): Draft => ({
  title: "",
  category,
  duration: 30,
  start: null,
})
