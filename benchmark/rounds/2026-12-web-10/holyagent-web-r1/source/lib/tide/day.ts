import {
  clashOf,
  CLOCK_START,
  DAY_END,
  EXAMPLE_SESSIONS,
  EXAMPLE_TASKS,
  firstFree,
  isScheduled,
  leftOf,
  type Session,
  STEP,
  type Task,
} from "./model"

/** What a person fills in for a task, in the dialog or on the command line. */
export type TaskDraft = Pick<Task, "title" | "category" | "minutes" | "start">

/** The task the timer is on, and whether the timer is paused. */
export interface Focus {
  readonly taskId: string
  readonly paused: boolean
}

export interface DayState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The time of day, in seconds since midnight. */
  readonly now: number
  readonly focus: Focus | null
  /** Whether the example clock runs a minute each second. */
  readonly fast: boolean
  readonly selectedId: string | null
  /** The task whose planned time ran out last, and how often that has happened. */
  readonly finished: { readonly taskId: string; readonly count: number } | null
}

export type DayAction =
  | { readonly type: "add"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "edit"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | { readonly type: "schedule"; readonly id: string; readonly start: number | null }
  | { readonly type: "done"; readonly id: string; readonly done: boolean }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "fast"; readonly fast: boolean }
  | { readonly type: "tick"; readonly seconds: number }

export const FIRST_DAY: DayState = {
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  now: CLOCK_START,
  focus: null,
  fast: false,
  selectedId: "labels",
  finished: null,
}

const change = (state: DayState, id: string, edit: (task: Task) => Task) =>
  state.tasks.map((task) => (task.id === id ? edit(task) : task))

/** Where a waiting task goes when its timer starts: the quarter it is now, or the next free slot. */
export const slotForNow = (state: DayState, task: Task) =>
  firstFree(state.tasks, task.id, task.minutes, Math.floor(state.now / 60 / STEP) * STEP)

const start = (state: DayState, id: string): DayState => {
  const task = state.tasks.find((item) => item.id === id)
  if (task === undefined || task.done || leftOf(task) === 0) return state
  return {
    ...state,
    tasks: isScheduled(task)
      ? state.tasks
      : change(state, id, (item) => ({ ...item, start: slotForNow(state, item) })),
    sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
    focus: { taskId: id, paused: false },
    selectedId: id,
  }
}

const tick = (state: DayState, seconds: number): DayState => {
  const now = Math.min(DAY_END * 60 - 1, state.now + seconds)
  const { focus } = state
  const task = state.tasks.find((item) => item.id === focus?.taskId)
  if (focus === null || focus.paused || task === undefined) return { ...state, now }
  const spent = Math.min(now - state.now, leftOf(task))
  const over = spent >= leftOf(task)
  return {
    ...state,
    now,
    tasks: change(state, task.id, (item) => ({ ...item, focused: item.focused + spent })),
    sessions: state.sessions.map((session, index) =>
      index === state.sessions.length - 1 ? { ...session, to: session.to + spent } : session,
    ),
    focus: over ? null : focus,
    finished: over ? { taskId: task.id, count: (state.finished?.count ?? 0) + 1 } : state.finished,
  }
}

/** Every change of the day. A slot that would overlap another task is refused: nothing changes. */
export const dayReducer = (state: DayState, action: DayAction): DayState => {
  switch (action.type) {
    case "add":
      return {
        ...state,
        tasks: [...state.tasks, { ...action.draft, id: action.id, done: false, focused: 0 }],
        selectedId: action.id,
      }
    case "edit":
      return { ...state, tasks: change(state, action.id, (task) => ({ ...task, ...action.draft })) }
    case "remove":
      return {
        ...state,
        tasks: state.tasks.filter((task) => task.id !== action.id),
        focus: state.focus?.taskId === action.id ? null : state.focus,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case "restore":
      return {
        ...state,
        tasks: state.tasks.toSpliced(action.index, 0, action.task),
        selectedId: action.task.id,
      }
    case "schedule": {
      const task = state.tasks.find((item) => item.id === action.id)
      if (task === undefined) return state
      if (action.start !== null && clashOf(state.tasks, task.id, action.start, task.minutes))
        return state
      return {
        ...state,
        tasks: change(state, action.id, (item) => ({ ...item, start: action.start })),
        focus: action.start === null && state.focus?.taskId === action.id ? null : state.focus,
        selectedId: action.id,
      }
    }
    case "done":
      return {
        ...state,
        tasks: change(state, action.id, (task) => ({ ...task, done: action.done })),
        focus: state.focus?.taskId === action.id ? null : state.focus,
      }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.focus === null ? state : { ...state, focus: { ...state.focus, paused: true } }
    case "stop":
      return { ...state, focus: null }
    case "select":
      return { ...state, selectedId: action.id }
    case "fast":
      return { ...state, fast: action.fast }
    case "tick":
      return tick(state, action.seconds)
  }
}
