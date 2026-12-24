import { type Category, exampleDay, type Session, type Task } from "./data"
import { DAY_END, EARLY, formatTime, minutesOf, QUARTER } from "./time"

/** What the task form edits. */
export interface TaskDraft {
  readonly title: string
  readonly category: Category
  readonly duration: number
  readonly start: number | null
}

export interface Notice {
  readonly key: number
  readonly text: string
  readonly undo: boolean
}

export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

export interface State {
  readonly now: number
  /** The first minute of the planning day. */
  readonly dayStart: number
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
  readonly selectedId: string | null
  /** The task being placed with the keyboard or the placing buttons, and where it would land. */
  readonly placing: { readonly id: string; readonly start: number } | null
  /** A message shown on screen, with an undo when there is something to take back. */
  readonly notice: Notice | null
  /** A message for screen readers only. */
  readonly said: { readonly key: number; readonly text: string } | null
  readonly before: Pick<State, "tasks" | "sessions" | "timer" | "selectedId"> | null
  readonly serial: number
}

export type Action =
  | { readonly type: "tick" }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "add"; readonly draft: TaskDraft }
  | { readonly type: "update"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "toggleDone"; readonly id: string }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "stop" }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "undo" }
  | { readonly type: "place"; readonly id: string }
  | { readonly type: "placeAt"; readonly start: number }
  | { readonly type: "placeEnd"; readonly commit: boolean }
  | { readonly type: "notify"; readonly text: string }

type Tasks = ReadonlyArray<Task>

/** The task that already holds part of a span, if any. */
export const blockerOf = (tasks: Tasks, id: string, start: number, duration: number) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + duration &&
      start < task.start + task.duration,
  )

/** Every start at which a task of `duration` fits, in order. */
export const freeStarts = (tasks: Tasks, id: string, duration: number, dayStart: number) => {
  const starts: Array<number> = []
  for (let start = dayStart; start + duration <= DAY_END; start += QUARTER)
    if (blockerOf(tasks, id, start, duration) === undefined) starts.push(start)
  return starts
}

/** The free start nearest to `wanted`, no further than `reach` minutes from it. */
export const nearestFit = (
  tasks: Tasks,
  { id, duration }: Pick<Task, "id" | "duration">,
  wanted: number,
  reach: number,
  dayStart: number,
) => {
  const distance = (start: number) => Math.abs(start - wanted)
  const best = freeStarts(tasks, id, duration, dayStart).toSorted(
    (a, b) => distance(a) - distance(b),
  )[0]
  return best !== undefined && distance(best) <= reach ? best : undefined
}

/** The first free start from `from` on, or else the first one of the day. */
const firstFit = (state: State, task: Pick<Task, "id" | "duration">, from: number) => {
  const starts = freeStarts(state.tasks, task.id, task.duration, state.dayStart)
  return starts.find((start) => start >= from) ?? starts[0]
}

const currentQuarter = (state: State) =>
  Math.floor(minutesOf(new Date(state.now)) / QUARTER) * QUARTER

export const secondsLeft = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

export const canStart = (task: Task) => !task.done && secondsLeft(task) > 0

const patch = (state: State, id: string, change: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

const tell = (state: State, text: string): State => ({
  ...state,
  serial: state.serial + 1,
  said: { key: state.serial, text },
})

const show = (state: State, text: string, undo = false): State => ({
  ...state,
  serial: state.serial + 1,
  notice: { key: state.serial, text, undo },
})

const remember = (state: State): State => ({
  ...state,
  before: {
    tasks: state.tasks,
    sessions: state.sessions,
    timer: state.timer,
    selectedId: state.selectedId,
  },
})

const endTimer = (state: State, id: string): State =>
  state.timer?.taskId === id ? { ...state, timer: null } : state

/** Moves the clock on, and with it the focus of the running task. */
const advance = (state: State, now: number): State => {
  const seconds = Math.max(0, (now - state.now) / 1000)
  const minute = minutesOf(new Date(now))
  const moved: State = { ...state, now, dayStart: minute < state.dayStart ? 0 : state.dayStart }
  const running = state.timer?.running === true ? state.timer : undefined
  const task = running && state.tasks.find(({ id }) => id === running.taskId)
  if (task === undefined) return moved
  const spent = Math.min(seconds, secondsLeft(task))
  const focused = patch(moved, task.id, { focused: task.focused + spent })
  const last = focused.sessions.at(-1)
  const next: State = {
    ...focused,
    sessions:
      last === undefined
        ? focused.sessions
        : [
            ...focused.sessions.slice(0, -1),
            { ...last, to: Math.min(DAY_END, last.to + spent / 60) },
          ],
  }
  return spent < secondsLeft(task)
    ? next
    : show({ ...next, timer: { taskId: task.id, running: false } }, `Time is up for ${task.title}`)
}

const start = (state: State, task: Task): State => {
  if (!canStart(task)) return state
  const minute = minutesOf(new Date(state.now))
  const slot = task.start ?? firstFit(state, task, currentQuarter(state)) ?? null
  const placed = patch(state, task.id, { start: slot })
  const where =
    task.start === null && slot !== null ? `, on the timeline at ${formatTime(slot)}` : ""
  return tell(
    {
      ...placed,
      selectedId: task.id,
      placing: null,
      timer: { taskId: task.id, running: true },
      sessions: [...state.sessions, { taskId: task.id, from: minute, to: minute }],
    },
    `Focus started on ${task.title}${where}`,
  )
}

const schedule = (state: State, task: Task, at: number): State => {
  const blocker = blockerOf(state.tasks, task.id, at, task.duration)
  if (blocker !== undefined)
    return show(
      state,
      `${task.title} does not fit at ${formatTime(at)}: it overlaps ${blocker.title}`,
    )
  return tell(
    { ...patch(state, task.id, { start: at }), selectedId: task.id, placing: null },
    `${task.title} scheduled at ${formatTime(at)}`,
  )
}

const apply = (state: State, action: Action): State => {
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  switch (action.type) {
    case "tick":
      return state
    case "select":
      return { ...state, selectedId: action.id }
    case "add": {
      const id = `task-${state.serial}`
      const task: Task = { id, ...action.draft, focused: 0, done: false }
      return tell(
        { ...state, serial: state.serial + 1, tasks: [...state.tasks, task], selectedId: id },
        `${task.title} added`,
      )
    }
    case "update":
      return tell(patch(state, action.id, action.draft), `${action.draft.title} saved`)
    case "remove": {
      const task = find(action.id)
      if (task === undefined) return state
      const kept = endTimer(remember(state), task.id)
      return show(
        {
          ...kept,
          tasks: state.tasks.filter(({ id }) => id !== task.id),
          sessions: state.sessions.filter(({ taskId }) => taskId !== task.id),
          selectedId: state.selectedId === task.id ? null : state.selectedId,
          placing: state.placing?.id === task.id ? null : state.placing,
        },
        `Removed ${task.title}`,
        true,
      )
    }
    case "toggleDone": {
      const task = find(action.id)
      if (task === undefined) return state
      const next = patch(endTimer(state, task.id), task.id, { done: !task.done })
      return tell(
        { ...next, placing: state.placing?.id === task.id ? null : state.placing },
        task.done ? `${task.title} reopened` : `${task.title} done`,
      )
    }
    case "schedule": {
      const task = find(action.id)
      return task === undefined ? state : schedule(state, task, action.start)
    }
    case "unschedule": {
      const task = find(action.id)
      if (task === undefined || task.start === null) return state
      return tell(
        patch(endTimer(state, task.id), task.id, { start: null }),
        `${task.title} is waiting again`,
      )
    }
    case "start": {
      const task = find(action.id)
      return task === undefined ? state : start(state, task)
    }
    case "pause":
      return state.timer === null
        ? state
        : tell({ ...state, timer: { ...state.timer, running: false } }, "Focus paused")
    case "stop":
      return state.timer === null ? state : tell({ ...state, timer: null }, "Focus stopped")
    case "extend": {
      const task = find(action.id)
      if (task === undefined) return state
      const longer = task.duration + QUARTER
      const blocker =
        task.start === null ? undefined : blockerOf(state.tasks, task.id, task.start, longer)
      if (blocker !== undefined)
        return show(state, `No room for 15 more minutes: ${blocker.title} comes next`)
      if (task.start !== null && task.start + longer > DAY_END)
        return show(state, "No room for 15 more minutes: the day ends at midnight")
      return tell(patch(state, task.id, { duration: longer }), `15 minutes added to ${task.title}`)
    }
    case "undo":
      return state.before === null
        ? state
        : tell({ ...state, ...state.before, before: null, notice: null }, "Undone")
    case "place": {
      const task = find(action.id)
      if (task === undefined) return state
      const at = task.start ?? firstFit(state, task, currentQuarter(state))
      return at === undefined
        ? show(state, `There is no free stretch of ${task.duration} minutes left today`)
        : { ...state, selectedId: task.id, placing: { id: task.id, start: at } }
    }
    case "placeAt": {
      const task = state.placing === null ? undefined : find(state.placing.id)
      if (task === undefined) return state
      const at = Math.min(Math.max(action.start, state.dayStart), DAY_END - task.duration)
      return { ...state, placing: { id: task.id, start: at } }
    }
    case "placeEnd": {
      const task = state.placing === null ? undefined : find(state.placing.id)
      if (state.placing === null || task === undefined) return { ...state, placing: null }
      return action.commit
        ? schedule(state, task, state.placing.start)
        : tell({ ...state, placing: null }, "Placing cancelled")
    }
    case "notify":
      return show(state, action.text)
  }
}

/** Every change first moves the clock to the moment it happened, then applies the action. */
export const reduce = (state: State, { action, now }: { action: Action; now: number }): State =>
  apply(advance(state, now), action)

export const initialState = (): State => {
  const now = new Date()
  const dayStart = minutesOf(now) < EARLY ? 0 : EARLY
  const { tasks, sessions } = exampleDay(now, dayStart)
  const minute = minutesOf(now)
  const open = tasks.filter((task) => task.start !== null && !task.done)
  const next = open.find((task) => (task.start ?? 0) + task.duration > minute) ?? open.at(-1)
  return {
    now: now.getTime(),
    dayStart,
    tasks,
    sessions,
    timer: null,
    selectedId: next?.id ?? null,
    placing: null,
    notice: null,
    said: null,
    before: null,
    serial: 1,
  }
}
