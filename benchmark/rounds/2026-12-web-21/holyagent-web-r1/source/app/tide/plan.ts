import { type CategoryId, exampleDay, type Session, type Task } from "./content"
import { DAY_END, minuteOfDay, STEP } from "./time"

export interface Range {
  readonly from: number
  readonly to: number
}

/** The focus under way: `since` is when it last started, or null while it is paused. */
export interface Focus {
  readonly taskId: string
  readonly since: number | null
}

export interface Plan {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly focus: Focus | null
  readonly created: number
}

export interface TaskFields {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

export type Change =
  | { readonly type: "add"; readonly fields: TaskFields }
  | { readonly type: "edit"; readonly id: string; readonly fields: TaskFields }
  | { readonly type: "place"; readonly id: string; readonly start: number | null }
  | { readonly type: "done"; readonly id: string; readonly done: boolean; readonly now: number }
  | { readonly type: "remove"; readonly id: string; readonly now: number }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | {
      readonly type: "start"
      readonly id: string
      readonly now: number
      readonly start: number | null
    }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }

export const initialPlan = (now: number): Plan => ({
  ...exampleDay(now),
  focus: null,
  created: 0,
})

const patch = (plan: Plan, id: string, fields: Partial<Task>): Plan => ({
  ...plan,
  tasks: plan.tasks.map((task) => (task.id === id ? { ...task, ...fields } : task)),
})

/** Adds the running stretch to its task and to the sessions, leaving the focus paused. */
const bank = (plan: Plan, now: number): Plan => {
  const { focus } = plan
  if (focus === null || focus.since === null) return plan
  const task = plan.tasks.find((entry) => entry.id === focus.taskId)
  const spent = Math.max(0, now - focus.since)
  return {
    ...patch(plan, focus.taskId, { focusedMs: (task?.focusedMs ?? 0) + spent }),
    sessions: [...plan.sessions, { taskId: focus.taskId, from: focus.since, to: now }],
    focus: { ...focus, since: null },
  }
}

const endFocus = (plan: Plan, id: string, now: number): Plan =>
  plan.focus?.taskId === id ? { ...bank(plan, now), focus: null } : plan

/** The id the next added task gets. */
export const nextId = (plan: Plan) => `new-${plan.created + 1}`

export const changePlan = (plan: Plan, change: Change): Plan => {
  switch (change.type) {
    case "add":
      return {
        ...plan,
        created: plan.created + 1,
        tasks: [...plan.tasks, { ...change.fields, id: nextId(plan), done: false, focusedMs: 0 }],
      }
    case "edit":
      return patch(plan, change.id, change.fields)
    case "place":
      return patch(plan, change.id, { start: change.start })
    case "done":
      return patch(change.done ? endFocus(plan, change.id, change.now) : plan, change.id, {
        done: change.done,
      })
    case "remove": {
      const ended = endFocus(plan, change.id, change.now)
      return { ...ended, tasks: ended.tasks.filter((task) => task.id !== change.id) }
    }
    case "restore":
      return { ...plan, tasks: plan.tasks.toSpliced(change.index, 0, change.task) }
    case "start": {
      const banked = bank(plan, change.now)
      return {
        ...patch(banked, change.id, { start: change.start, done: false }),
        focus: { taskId: change.id, since: change.now },
      }
    }
    case "pause":
      return bank(plan, change.now)
    case "stop":
      return { ...bank(plan, change.now), focus: null }
  }
}

/** Scheduled tasks in order of time. */
export const agendaOf = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((one, other) => one.start - other.start)

export type Scheduled = ReturnType<typeof agendaOf>[number]

export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => task.start === null)

/** The task that already holds part of the time asked for, if there is one. */
export const blockerAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  agendaOf(tasks).find(
    (task) => task.id !== id && task.start < start + minutes && start < task.start + task.minutes,
  ) ?? null

/** Every start in the range where the task fits without touching another. */
export const freeStarts = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  range: Range,
) => {
  const starts: Array<number> = []
  for (let start = range.from; start + minutes <= range.to; start += STEP)
    if (blockerAt(tasks, id, start, minutes) === null) starts.push(start)
  return starts
}

export const nearestStart = (starts: ReadonlyArray<number>, wanted: number) =>
  starts.reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best,
    null,
  )

/** The quarter of an hour that `now` falls in. */
export const quarterNow = (now: number) => Math.floor(minuteOfDay(now) / STEP) * STEP

/**
 * The hours the day shows: from six in the morning, or from earlier when it is earlier now or a
 * task sits earlier, to midnight.
 */
export const rangeOf = (tasks: ReadonlyArray<Task>, now: number): Range => {
  const first = agendaOf(tasks)[0]?.start ?? 360
  return {
    from: Math.min(360, Math.floor(minuteOfDay(now) / 60) * 60, Math.floor(first / 60) * 60),
    to: DAY_END,
  }
}

/** The task to offer for focus: the one planned for now, else the next one, else a waiting one. */
export const suggestedTask = (tasks: ReadonlyArray<Task>, now: number) => {
  const minute = minuteOfDay(now)
  const open = agendaOf(tasks).filter((task) => !task.done)
  return (
    open.find((task) => task.start + task.minutes > minute) ??
    waitingOf(tasks).find((task) => !task.done) ??
    open[0] ??
    null
  )
}

/** The sessions of today as minutes of the day, the running one included. */
export const trailOf = (plan: Plan, now: number, midnight: number) =>
  [
    ...plan.sessions,
    ...(plan.focus?.since
      ? [{ taskId: plan.focus.taskId, from: plan.focus.since, to: Math.max(now, plan.focus.since) }]
      : []),
  ]
    .map(({ taskId, from, to }) => ({
      taskId,
      from: Math.max(0, (from - midnight) / 60_000),
      to: Math.min(DAY_END, (to - midnight) / 60_000),
    }))
    .filter(({ from, to }) => to > from)
