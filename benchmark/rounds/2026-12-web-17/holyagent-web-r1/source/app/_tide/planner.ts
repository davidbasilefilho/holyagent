import type { Task } from "./data"

/** The task in focus. `since` is the moment the current run began, or null while it is paused. */
export interface Timer {
  readonly id: string
  readonly since: number | null
}

export interface Planner {
  readonly tasks: ReadonlyArray<Task>
  readonly timer: Timer | null
  readonly selected: string | null
}

export type Change =
  | { readonly type: "add"; readonly task: Task; readonly index?: number }
  | { readonly type: "edit"; readonly id: string; readonly fields: Partial<Omit<Task, "id">> }
  | { readonly type: "remove"; readonly id: string; readonly at: number }
  | { readonly type: "done"; readonly id: string; readonly done: boolean; readonly at: number }
  | { readonly type: "select"; readonly id: string | null }
  | {
      readonly type: "start"
      readonly id: string
      readonly start: number | null
      readonly at: number
    }
  | { readonly type: "pause"; readonly at: number }
  | { readonly type: "stop"; readonly at: number }
  | { readonly type: "log"; readonly id: string; readonly seconds: number }

/** Seconds of focus on a task, with the run in progress. */
export const focusedSeconds = (task: Task, timer: Timer | null, now: number) =>
  task.focused +
  (timer?.id === task.id && timer.since !== null ? Math.max(0, (now - timer.since) / 1000) : 0)

/** Adds the run in progress to its task, so the timer can stop, pause or move on. */
const settled = (state: Planner, at: number): ReadonlyArray<Task> =>
  state.tasks.map((task) =>
    task.id === state.timer?.id
      ? { ...task, focused: focusedSeconds(task, state.timer, at) }
      : task,
  )

const patch = (tasks: ReadonlyArray<Task>, id: string, fields: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...fields } : task))

export const reduce = (state: Planner, change: Change): Planner => {
  switch (change.type) {
    case "add": {
      const index = change.index ?? state.tasks.length
      return {
        ...state,
        tasks: state.tasks.toSpliced(index, 0, change.task),
        selected: change.task.id,
      }
    }
    case "edit":
      return { ...state, tasks: patch(state.tasks, change.id, change.fields) }
    case "remove":
      return {
        tasks: settled(state, change.at).filter((task) => task.id !== change.id),
        timer:
          state.timer?.id === change.id
            ? null
            : state.timer && {
                ...state.timer,
                since: state.timer.since === null ? null : change.at,
              },
        selected: state.selected === change.id ? null : state.selected,
      }
    case "done": {
      const stops = change.done && state.timer?.id === change.id
      return {
        ...state,
        tasks: patch(stops ? settled(state, change.at) : state.tasks, change.id, {
          done: change.done,
        }),
        timer: stops ? null : state.timer,
      }
    }
    case "select":
      return { ...state, selected: change.id }
    case "start":
      return {
        tasks: patch(settled(state, change.at), change.id, { done: false, start: change.start }),
        timer: { id: change.id, since: change.at },
        selected: change.id,
      }
    case "pause":
      return {
        ...state,
        tasks: settled(state, change.at),
        timer: state.timer && { ...state.timer, since: null },
      }
    case "stop":
      return { ...state, tasks: settled(state, change.at), timer: null }
    case "log":
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === change.id ? { ...task, focused: task.focused + change.seconds } : task,
        ),
      }
  }
}

/** The day's figures: scheduled time, focused time and how much of the plan it covers. */
export const totalsOf = ({ tasks, timer }: Planner, now: number) => {
  const planned = tasks.filter((task) => task.start !== null)
  const minutes = planned.reduce((total, task) => total + task.minutes, 0)
  const seconds = (task: Task) => focusedSeconds(task, timer, now)
  return {
    planned: minutes,
    focused: tasks.reduce((total, task) => total + seconds(task), 0) / 60,
    share:
      minutes === 0
        ? 0
        : planned.reduce((total, task) => total + Math.min(task.minutes, seconds(task) / 60), 0) /
          minutes,
    done: planned.filter((task) => task.done).length,
    count: planned.length,
  }
}
