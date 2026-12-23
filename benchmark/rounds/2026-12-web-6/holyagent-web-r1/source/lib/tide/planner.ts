/** The state of a planner and every change it allows. Pure, so it can be tested on its own. */
import { OPENING_TIME, TODAY_TASKS } from "./example"
import {
  type CategoryId,
  clock,
  collision,
  DAY_END,
  isScheduled,
  MAX_DURATION,
  nextFree,
  overlapReason,
  QUARTER,
  remaining,
  scheduled,
  type Task,
} from "./plan"

export interface TaskDraft {
  readonly title: string
  readonly category: CategoryId
  readonly duration: number
  readonly start: number | null
}

export interface Notice {
  readonly key: number
  readonly text: string
  /** A removed task that the notice offers to put back. */
  readonly restore?: Task
}

export interface PlannerState {
  readonly tasks: ReadonlyArray<Task>
  /** The time of the example day, in seconds after midnight. */
  readonly now: number
  /** The task the focus timer is on, or null when it is stopped. */
  readonly timer: { readonly id: string; readonly running: boolean } | null
  /** Whether a focused second passes a minute, to watch a session without waiting for it. */
  readonly fast: boolean
  readonly selected: string | null
  readonly notice: Notice | null
  /** The task that was removed last, until it is put back. */
  readonly removed: Task | null
  readonly sequence: number
}

export type PlannerAction =
  | { readonly type: "add"; readonly draft: TaskDraft }
  | { readonly type: "edit"; readonly id: string; readonly draft: TaskDraft }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "restore"; readonly task: Task }
  | { readonly type: "complete"; readonly id: string; readonly done: boolean }
  | { readonly type: "schedule"; readonly id: string; readonly start: number }
  | { readonly type: "unschedule"; readonly id: string }
  | { readonly type: "extend"; readonly id: string }
  | { readonly type: "start"; readonly id: string }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "stop" }
  | { readonly type: "tick"; readonly seconds: number }
  | { readonly type: "fast"; readonly fast: boolean }
  | { readonly type: "select"; readonly id: string | null }
  | { readonly type: "notify"; readonly text: string }
  | { readonly type: "dismiss"; readonly key: number }

export const FAST_RATE = 60

export const INITIAL_STATE: PlannerState = {
  tasks: TODAY_TASKS,
  now: OPENING_TIME,
  timer: null,
  fast: false,
  selected: "ink",
  notice: null,
  removed: null,
  sequence: 0,
}

const say = (state: PlannerState, text: string, restore?: Task): PlannerState => ({
  ...state,
  sequence: state.sequence + 1,
  notice: { key: state.sequence + 1, text, ...(restore === undefined ? {} : { restore }) },
})

const patch = (state: PlannerState, id: string, change: Partial<Task>): PlannerState => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

const release = (state: PlannerState, id: string): PlannerState =>
  state.timer?.id === id ? { ...state, timer: null } : state

const begin = (state: PlannerState, task: Task): PlannerState => ({
  ...state,
  timer: { id: task.id, running: true },
  selected: task.id,
})

const startFocus = (state: PlannerState, task: Task): PlannerState => {
  if (task.done) return say(state, `${task.title} is already done`)
  if (remaining(task) === 0) return say(state, `${task.title} has no time left. Add 15 min first.`)
  if (isScheduled(task)) return say(begin(state, task), `Focus started on ${task.title}`)
  const quarter = Math.floor(state.now / 60 / QUARTER) * QUARTER
  const start = nextFree(state.tasks, task.id, task.duration, quarter)
  if (start === null) return say(state, `No room left today for ${task.title}`)
  return say(
    begin(patch(state, task.id, { start }), task),
    `${task.title} set at ${clock(start)}, focus started`,
  )
}

const tick = (state: PlannerState, seconds: number): PlannerState => {
  const running = state.timer?.running === true ? state.timer.id : undefined
  const task = state.tasks.find(({ id }) => id === running)
  const passed = task !== undefined && state.fast ? seconds * FAST_RATE : seconds
  const now = Math.min(DAY_END * 60, state.now + passed)
  if (task === undefined) return { ...state, now }
  const gained = Math.min(now - state.now, remaining(task))
  const moved: PlannerState = {
    ...patch(state, task.id, { focused: task.focused + gained }),
    now,
  }
  if (gained >= remaining(task))
    return say({ ...moved, timer: null }, `Time is up on ${task.title}`)
  return now === DAY_END * 60 ? say({ ...moved, timer: null }, "The day is over") : moved
}

const applyDraft = (draft: TaskDraft, blocked: boolean) => ({
  title: draft.title.trim(),
  category: draft.category,
  duration: draft.duration,
  start: blocked ? null : draft.start,
})

const withTask = (
  state: PlannerState,
  id: string,
  change: (task: Task) => PlannerState,
): PlannerState => {
  const task = state.tasks.find((candidate) => candidate.id === id)
  return task === undefined ? state : change(task)
}

export const reducePlanner = (state: PlannerState, action: PlannerAction): PlannerState => {
  switch (action.type) {
    case "add": {
      const id = `task-${state.sequence + 1}`
      const { draft } = action
      const blocker =
        draft.start === null ? undefined : collision(state.tasks, id, draft.start, draft.duration)
      const task: Task = {
        id,
        focused: 0,
        done: false,
        ...applyDraft(draft, blocker !== undefined),
      }
      const text =
        task.start === null
          ? `${task.title} added to the waiting tasks`
          : `${task.title} added at ${clock(task.start)}`
      return say({ ...state, tasks: [...state.tasks, task], selected: id }, text)
    }
    case "edit":
      return withTask(state, action.id, (task) => {
        const { draft } = action
        const blocker =
          draft.start === null
            ? undefined
            : collision(state.tasks, task.id, draft.start, draft.duration)
        if (blocker !== undefined) return say(state, overlapReason(blocker))
        const saved = say(
          patch(state, task.id, applyDraft(draft, false)),
          `${draft.title.trim()} saved`,
        )
        return draft.start === null || draft.duration * 60 <= task.focused
          ? release(saved, task.id)
          : saved
      })
    case "remove":
      return withTask(state, action.id, (task) =>
        say(
          {
            ...release(state, task.id),
            tasks: state.tasks.filter(({ id }) => id !== task.id),
            removed: task,
            selected: state.selected === task.id ? null : state.selected,
          },
          `${task.title} removed`,
          task,
        ),
      )
    case "restore": {
      if (state.tasks.some(({ id }) => id === action.task.id)) return state
      const { task } = action
      const taken =
        task.start !== null &&
        collision(state.tasks, task.id, task.start, task.duration) !== undefined
      const restored = taken ? { ...task, start: null } : task
      return say(
        { ...state, tasks: [...state.tasks, restored], selected: task.id, removed: null },
        `${task.title} put back`,
      )
    }
    case "complete":
      return withTask(state, action.id, (task) =>
        say(
          release(patch(state, task.id, { done: action.done }), task.id),
          action.done ? `${task.title} done` : `${task.title} reopened`,
        ),
      )
    case "schedule":
      return withTask(state, action.id, (task) => {
        const blocker = collision(state.tasks, task.id, action.start, task.duration)
        if (blocker !== undefined) return say(state, overlapReason(blocker))
        return say(
          { ...patch(state, task.id, { start: action.start }), selected: task.id },
          `${task.title} set at ${clock(action.start)}`,
        )
      })
    case "unschedule":
      return withTask(state, action.id, (task) =>
        say(
          release(patch(state, task.id, { start: null }), task.id),
          `${task.title} moved back to the waiting tasks`,
        ),
      )
    case "extend":
      return withTask(state, action.id, (task) => {
        const duration = task.duration + QUARTER
        if (duration > MAX_DURATION) return say(state, "A task can be 4 h at most")
        if (task.start !== null) {
          if (task.start + duration > DAY_END) return say(state, "The day ends at 24:00")
          const blocker = collision(state.tasks, task.id, task.start, duration)
          if (blocker !== undefined) return say(state, `No room: ${overlapReason(blocker)}`)
        }
        return say(patch(state, task.id, { duration }), `15 min added to ${task.title}`)
      })
    case "start":
      return withTask(state, action.id, (task) => startFocus(state, task))
    case "pause":
      return state.timer === null || !state.timer.running
        ? state
        : say({ ...state, timer: { ...state.timer, running: false } }, "Focus paused")
    case "resume": {
      if (state.timer === null || state.timer.running) return state
      return withTask(state, state.timer.id, (task) => say(begin(state, task), "Focus resumed"))
    }
    case "stop": {
      if (state.timer === null) return state
      return say({ ...state, timer: null }, "Focus stopped, time kept")
    }
    case "tick":
      return tick(state, action.seconds)
    case "fast":
      return { ...state, fast: action.fast }
    case "select":
      return { ...state, selected: action.id }
    case "notify":
      return say(state, action.text)
    case "dismiss":
      return state.notice?.key === action.key ? { ...state, notice: null } : state
  }
}

/** The task whose hour it is, or the next one to come, that is not done yet. */
export const upNext = (state: PlannerState) => {
  const minutes = state.now / 60
  return scheduled(state.tasks).find((task) => !task.done && task.start + task.duration > minutes)
}

/** The task the focus panel is about: the one being timed, else the selected one, else the next. */
export const focusSubject = (state: PlannerState): Task | undefined =>
  state.tasks.find(({ id }) => id === (state.timer?.id ?? state.selected)) ?? upNext(state)
