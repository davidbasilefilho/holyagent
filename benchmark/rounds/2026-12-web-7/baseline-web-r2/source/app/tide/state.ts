import { EXAMPLE_SESSIONS, EXAMPLE_TASKS, OPENING_TIME, type Session, type Task } from "./data"
import { clock, DAY_END, DAY_START, SLOT, snap } from "./time"

/** What Tide knows: the tasks, the clock, and the focus timer. Pure, so every vision shares it. */
export interface TideState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The clock of the day, in seconds from midnight. */
  readonly now: number
  /** Whether the example clock runs sixty times faster. */
  readonly fast: boolean
  readonly timer: Timer | null
  readonly selectedId: string | null
  readonly notice: Notice | null
}

export interface Timer {
  readonly taskId: string
  /** `up` once the planned time has all been used. */
  readonly phase: "running" | "paused" | "up"
  /** Seconds from midnight when this run of the timer began. */
  readonly since: number
}

/** A short message about what just happened; `removed` lets it be undone. */
export interface Notice {
  readonly key: number
  readonly text: string
  readonly removed?: Task
}

/** What a person fills in for a task. */
export type TaskDraft = Pick<Task, "title" | "category" | "minutes" | "start">

export type Action =
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "fast"; readonly fast: boolean }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "edit"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "done"; readonly id: string; readonly done: boolean }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "extend" }
  | { readonly type: "notice"; readonly text: string }
  | { readonly type: "dismiss" }

export const INITIAL_STATE: TideState = {
  tasks: EXAMPLE_TASKS,
  sessions: EXAMPLE_SESSIONS,
  now: OPENING_TIME,
  fast: false,
  timer: null,
  selectedId: "interview",
  notice: null,
}

/** The task that `minutes` from `start` would run into, if any, leaving out the task `id` itself. */
export const overlapping = (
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

/** The free start nearest to `wanted` for `minutes`, no earlier than `from`, or null when none is. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  wanted: number,
  from = DAY_START,
) => {
  let best: number | null = null
  for (let start = from; start + minutes <= DAY_END; start += SLOT) {
    if (overlapping(tasks, id, start, minutes)) continue
    if (best === null || Math.abs(start - wanted) < Math.abs(best - wanted)) best = start
  }
  return best
}

const floorSlot = (minutes: number) => Math.floor(minutes / SLOT) * SLOT

/** The first free start from the present moment on, or failing that the last one before it. */
export const nextFree = (state: TideState, id: string | null, minutes: number) => {
  const present = floorSlot(state.now / 60)
  return (
    nearestFree(state.tasks, id, minutes, present, present) ??
    nearestFree(state.tasks, id, minutes, present)
  )
}

const update = (
  tasks: ReadonlyArray<Task>,
  id: string,
  change: (task: Task) => Partial<Task>,
): ReadonlyArray<Task> =>
  tasks.map((task) => (task.id === id ? { ...task, ...change(task) } : task))

/** Pushes later tasks along so none starts before the one ahead of it ends. */
const pushLater = (tasks: ReadonlyArray<Task>, id: string) => {
  const moved = tasks.find((task) => task.id === id)
  if (!moved || moved.start === null) return tasks
  let end = moved.start + moved.minutes
  const first = moved.start
  const starts = new Map<string, number | null>()
  const later = tasks
    .filter((task) => task.id !== id && task.start !== null && task.start >= first)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  for (const task of later) {
    if (task.start === null || task.start >= end) break
    const start = end + task.minutes <= DAY_END ? end : null
    starts.set(task.id, start)
    if (start !== null) end = start + task.minutes
  }
  return tasks.map((task) => {
    const start = starts.get(task.id)
    return start === undefined ? task : { ...task, start }
  })
}

const say = (state: TideState, text: string, removed?: Task): Notice => ({
  key: (state.notice?.key ?? 0) + 1,
  text,
  ...(removed ? { removed } : {}),
})

const titleOf = (state: TideState, id: string) =>
  state.tasks.find((task) => task.id === id)?.title ?? "Task"

const tick = (state: TideState, seconds: number): TideState => {
  const now = Math.min(state.now + seconds, DAY_END * 60 - 1)
  const { timer } = state
  if (timer?.phase !== "running") return { ...state, now }
  const task = state.tasks.find(({ id }) => id === timer.taskId)
  if (!task) return { ...state, now, timer: null }
  const left = task.minutes * 60 - task.focused
  const spent = Math.min(seconds, left)
  const up = spent >= left
  return {
    ...state,
    now,
    tasks: update(state.tasks, task.id, () => ({ focused: task.focused + spent })),
    sessions: state.sessions.map((session, index) =>
      index === state.sessions.length - 1 ? { ...session, to: state.now + spent } : session,
    ),
    timer: up ? { ...timer, phase: "up" } : timer,
    notice: up ? say(state, `Time is up for “${task.title}”.`) : state.notice,
  }
}

const start = (state: TideState, id: string): TideState => {
  const task = state.tasks.find((candidate) => candidate.id === id)
  if (!task) return state
  const resumed = state.timer?.taskId === id
  const timer: Timer = {
    taskId: id,
    phase: task.focused >= task.minutes * 60 ? "up" : "running",
    since: resumed && state.timer ? state.timer.since : state.now,
  }
  const begun: TideState = {
    ...state,
    timer,
    selectedId: id,
    tasks: task.done ? update(state.tasks, id, () => ({ done: false })) : state.tasks,
    sessions:
      timer.phase === "running"
        ? [...state.sessions, { taskId: id, from: state.now, to: state.now }]
        : state.sessions,
  }
  if (task.start !== null) return begun
  const free = nextFree(state, id, task.minutes)
  if (free === null) return begun
  return {
    ...begun,
    tasks: update(begun.tasks, id, () => ({ start: free })),
    notice: say(state, `“${task.title}” is on the timeline at ${clock(free)}.`),
  }
}

export const reduce = (state: TideState, action: Action): TideState => {
  switch (action.type) {
    case "tick":
      return tick(state, action.seconds)
    case "fast":
      return { ...state, fast: action.fast }
    case "select":
      return {
        ...state,
        selectedId: action.id,
        // Turning to another task lets go of one whose time is up.
        timer:
          state.timer?.phase === "up" && action.id !== null && action.id !== state.timer.taskId
            ? null
            : state.timer,
      }
    case "add":
      return {
        ...state,
        tasks: [...state.tasks, { ...action.draft, id: action.id, done: false, focused: 0 }],
        selectedId: action.id,
        notice: say(
          state,
          action.draft.start === null
            ? `Added “${action.draft.title}”.`
            : `Added “${action.draft.title}” at ${clock(action.draft.start)}.`,
        ),
      }
    case "edit":
      return {
        ...state,
        tasks: update(state.tasks, action.id, () => action.draft),
        timer:
          state.timer?.taskId === action.id && state.timer.phase === "up"
            ? { ...state.timer, phase: "paused" }
            : state.timer,
        notice: say(state, `Saved “${action.draft.title}”.`),
      }
    case "remove": {
      const task = state.tasks.find(({ id }) => id === action.id)
      if (!task) return state
      return {
        ...state,
        tasks: state.tasks.filter(({ id }) => id !== action.id),
        timer: state.timer?.taskId === action.id ? null : state.timer,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
        notice: say(state, `Removed “${task.title}”.`, task),
      }
    }
    case "restore": {
      const { task } = action
      if (state.tasks.some(({ id }) => id === task.id)) return state
      const taken =
        task.start !== null && overlapping(state.tasks, task.id, task.start, task.minutes)
      return {
        ...state,
        tasks: [...state.tasks, taken ? { ...task, start: null } : task],
        selectedId: task.id,
        notice: say(state, `Brought back “${task.title}”.`),
      }
    }
    case "done":
      return {
        ...state,
        tasks: update(state.tasks, action.id, () => ({ done: action.done })),
        timer: action.done && state.timer?.taskId === action.id ? null : state.timer,
        notice: say(
          state,
          action.done
            ? `Done: “${titleOf(state, action.id)}”.`
            : `“${titleOf(state, action.id)}” is open again.`,
        ),
      }
    case "schedule":
      return {
        ...state,
        tasks: update(state.tasks, action.id, () => ({ start: snap(action.start) })),
        selectedId: action.id,
        notice: say(state, `“${titleOf(state, action.id)}” starts at ${clock(action.start)}.`),
      }
    case "unschedule":
      return {
        ...state,
        tasks: update(state.tasks, action.id, () => ({ start: null })),
        timer: state.timer?.taskId === action.id ? null : state.timer,
        notice: say(state, `“${titleOf(state, action.id)}” is waiting again.`),
      }
    case "start":
      return start(state, action.id)
    case "pause":
      return state.timer?.phase === "running"
        ? { ...state, timer: { ...state.timer, phase: "paused" } }
        : state
    case "stop":
      return { ...state, timer: null }
    case "extend": {
      const { timer } = state
      if (!timer) return state
      const longer = update(state.tasks, timer.taskId, (task) => ({ minutes: task.minutes + SLOT }))
      return start({ ...state, tasks: pushLater(longer, timer.taskId) }, timer.taskId)
    }
    case "notice":
      return { ...state, notice: say(state, action.text) }
    case "dismiss":
      return { ...state, notice: null }
  }
}
