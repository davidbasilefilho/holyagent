import { useEffect, useState, useSyncExternalStore } from "react"

import {
  type Category,
  examplePast,
  exampleToday,
  type PastTask,
  type ReviewDay,
  type Task,
} from "./example-data"
import { clamp, clock, DAY_END, DAY_START, duration, minuteOf, QUARTER, span } from "./time"

/** What a person fills in to add or edit a task. */
export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

/** The focus timer: the task it is on, and since when it runs, or null while it is paused. */
export interface Timer {
  readonly id: string | null
  readonly since: number | null
}

/** A short message shown on the page after an action, with an undo when the action has one. */
export interface Notice {
  readonly key: number
  readonly text: string
  readonly refusal: boolean
  readonly undo: boolean
  readonly open: boolean
}

export interface PlannerState {
  readonly tasks: ReadonlyArray<Task>
  readonly selected: string | null
  readonly timer: Timer
  /** The task being placed without dragging, and where it would land. */
  readonly placing: { readonly id: string; readonly start: number } | null
  readonly notice: Notice | null
  /** The latest message for a screen reader. */
  readonly said: { readonly key: number; readonly text: string }
}

/** The scheduled task that `minutes` from `start` would overlap, leaving out the task `id`. */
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
      start < task.start + task.minutes &&
      start + minutes > task.start,
  )

/** Whether `minutes` from `start` lie inside the day and overlap nothing. */
export const fits = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  conflictAt(tasks, id, start, minutes) === undefined

/** The next start that fits, a quarter hour at a time in one direction, or null. */
const nextFit = (
  tasks: ReadonlyArray<Task>,
  task: { readonly id: string | null; readonly minutes: number },
  from: number,
  step: number,
) => {
  for (let start = from; start >= DAY_START && start <= DAY_END; start += step)
    if (fits(tasks, task.id, start, task.minutes)) return start
  return null
}

/** Every start of the day a task of this length fits at. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string | null, minutes: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start < DAY_END; start += QUARTER)
    if (fits(tasks, id, start, minutes)) starts.push(start)
  return starts
}

/** Seconds focused on a task so far, the running timer included, never above its plan. */
export const focusedSeconds = (task: Task, timer: Timer, now: number) => {
  const running = timer.id === task.id && timer.since !== null
  const extra = running ? Math.max(0, now - (timer.since ?? now)) / 1000 : 0
  return Math.min(task.focused + extra, Math.max(task.minutes * 60, task.focused))
}

/** Seconds left of a task's plan. */
export const secondsLeft = (task: Task, timer: Timer, now: number) =>
  Math.max(0, task.minutes * 60 - focusedSeconds(task, timer, now))

/** Holds the planner's state and every action on it. It lives in memory and starts from the example. */
export const createPlanner = (today: Date) => {
  const now = minuteOf(today.getTime())
  const example = exampleToday(now)
  const listeners = new Set<() => void>()
  const beforeChange = new Set<() => void>()
  let state: PlannerState = {
    tasks: example.tasks,
    selected: example.focus,
    timer: { id: null, since: null },
    placing: null,
    notice: null,
    said: { key: 0, text: "" },
  }
  let removed: { readonly task: Task; readonly index: number } | null = null
  let keys = 0
  let added = 0

  const set = (change: Partial<PlannerState>) => {
    if (change.tasks !== undefined) for (const listener of beforeChange) listener()
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  const say = (text: string) => ({ key: (keys += 1), text })
  const notify = (text: string, { refusal = false, undo = false } = {}) => ({
    notice: { key: (keys += 1), text, refusal, undo, open: true },
    said: say(undo ? `${text} Undo is available.` : text),
  })
  const find = (id: string | null) => state.tasks.find((task) => task.id === id)
  const replace = (id: string, change: Partial<Task>) =>
    state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task))
  /** The tasks with the running time put on its task. */
  const banked = (tasks: ReadonlyArray<Task> = state.tasks) => {
    const { timer } = state
    return tasks.map((task) =>
      task.id === timer.id && timer.since !== null
        ? { ...task, focused: focusedSeconds(task, timer, Date.now()) }
        : task,
    )
  }
  const refuse = (text: string) => {
    set(notify(text, { refusal: true }))
    return false
  }

  const schedule = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const conflict = conflictAt(state.tasks, id, start, task.minutes)
    if (conflict?.start != null)
      return refuse(
        `${task.title} would overlap ${conflict.title}, ${span(conflict.start, conflict.minutes)}.`,
      )
    if (start < DAY_START || start + task.minutes > DAY_END)
      return refuse(`${task.title} has to fit between ${clock(DAY_START)} and ${clock(DAY_END)}.`)
    set({
      tasks: replace(id, { start }),
      selected: id,
      placing: null,
      said: say(`${task.title} is set for ${span(start, task.minutes)}.`),
    })
    return true
  }

  const startFocus = (id: string) => {
    const task = find(id)
    if (task === undefined || task.done) return
    if (task.minutes * 60 - task.focused <= 0) {
      refuse(`${task.title} has used all its time. Add 15 minutes or mark it done.`)
      return
    }
    const from = clamp(
      Math.floor(minuteOf(Date.now()) / QUARTER) * QUARTER,
      DAY_START,
      DAY_END - QUARTER,
    )
    const start =
      task.start ??
      nextFit(state.tasks, task, from, QUARTER) ??
      nextFit(state.tasks, task, from, -QUARTER)
    if (start === null) {
      refuse(`There is no free ${duration(task.minutes)} today. Move or shorten a task first.`)
      return
    }
    const tasks = banked().map((other) => (other.id === id ? { ...other, start } : other))
    set({
      tasks,
      selected: id,
      placing: null,
      timer: { id, since: Date.now() },
      said: say(
        `Focus started on ${task.title}, ${span(start, task.minutes)}. ${duration((task.minutes * 60 - task.focused) / 60)} left.`,
      ),
    })
  }

  const pauseFocus = () => {
    const task = find(state.timer.id)
    if (task === undefined || state.timer.since === null) return
    set({
      tasks: banked(),
      timer: { id: task.id, since: null },
      said: say(`Focus paused on ${task.title}.`),
    })
  }

  const stopFocus = () => {
    const task = find(state.timer.id)
    if (task === undefined) return
    const tasks = banked()
    const spent = tasks.find(({ id }) => id === task.id)?.focused ?? 0
    set({
      tasks,
      selected: task.id,
      timer: { id: null, since: null },
      said: say(`Focus stopped on ${task.title}. ${duration(spent / 60)} focused so far.`),
    })
  }

  return {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Calls `listener` just before the tasks change, while the page still shows them as they were. */
    onBeforeChange: (listener: () => void) => {
      beforeChange.add(listener)
      return () => void beforeChange.delete(listener)
    },
    today,
    past: examplePast(today),
    say: (text: string) => set({ said: say(text) }),
    select: (id: string | null) => set({ selected: id }),
    schedule,
    startFocus,
    pauseFocus,
    stopFocus,

    add: (draft: Draft) => {
      const id = `new-${(added += 1)}`
      const where =
        draft.start === null
          ? "waiting to be scheduled"
          : `set for ${span(draft.start, draft.minutes)}`
      set({
        tasks: [...state.tasks, { ...draft, id, done: false, focused: 0 }],
        selected: id,
        ...notify(`Added ${draft.title}, ${where}.`),
      })
      return id
    },

    update: (id: string, draft: Draft) =>
      set({ tasks: replace(id, draft), selected: id, ...notify(`Saved ${draft.title}.`) }),

    remove: (id: string) => {
      const index = state.tasks.findIndex((task) => task.id === id)
      const task = banked()[index]
      if (task === undefined) return
      removed = { task, index }
      set({
        tasks: state.tasks.filter((other) => other.id !== id),
        selected: state.selected === id ? null : state.selected,
        timer: state.timer.id === id ? { id: null, since: null } : state.timer,
        placing: null,
        ...notify(`Removed ${task.title}.`, { undo: true }),
      })
    },

    undoRemove: () => {
      if (removed === null) return null
      const { task, index } = removed
      removed = null
      const start =
        task.start !== null && fits(state.tasks, null, task.start, task.minutes) ? task.start : null
      set({
        tasks: state.tasks.toSpliced(index, 0, { ...task, start }),
        selected: task.id,
        notice: state.notice === null ? null : { ...state.notice, open: false },
        said: say(`${task.title} is back.`),
      })
      return task.id
    },

    closeNotice: () => {
      if (state.notice?.open === true) set({ notice: { ...state.notice, open: false } })
    },

    toggleDone: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const running = state.timer.id === id
      set({
        tasks: banked().map((other) => (other.id === id ? { ...other, done: !task.done } : other)),
        timer: running ? { id: null, since: null } : state.timer,
        said: say(task.done ? `${task.title} is open again.` : `${task.title} is done.`),
      })
    },

    unschedule: (id: string) => {
      const task = find(id)
      if (task === undefined || task.start === null) return
      const running = state.timer.id === id
      set({
        tasks: banked().map((other) => (other.id === id ? { ...other, start: null } : other)),
        timer: running ? { id: null, since: null } : state.timer,
        selected: id,
        said: say(`${task.title} waits to be scheduled again.`),
      })
    },

    /** Gives a task another quarter hour, when the time after it is free. */
    extend: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const minutes = task.minutes + QUARTER
      if (task.start !== null && !fits(state.tasks, id, task.start, minutes)) {
        refuse(`There is no free quarter hour after ${task.title}. Move what follows first.`)
        return
      }
      set({
        tasks: replace(id, { minutes }),
        said: say(`${task.title} is now ${duration(minutes)} long.`),
      })
    },

    /** Starts placing a task without dragging, on the first place from now where it fits. */
    beginPlacing: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const from =
        task.start ??
        clamp(
          Math.ceil(minuteOf(Date.now()) / QUARTER) * QUARTER,
          DAY_START,
          DAY_END - task.minutes,
        )
      const start =
        nextFit(state.tasks, task, from, QUARTER) ?? nextFit(state.tasks, task, from, -QUARTER)
      if (start === null) {
        refuse(`There is no free ${duration(task.minutes)} today. Move or shorten a task first.`)
        return
      }
      set({
        placing: { id, start },
        selected: id,
        notice: state.notice === null ? null : { ...state.notice, open: false },
        said: say(
          `Placing ${task.title} at ${span(start, task.minutes)}. Use the arrow keys to move it, Enter to set it down, Escape to cancel.`,
        ),
      })
    },

    /** Moves the task being placed to the next place it fits, at least `by` minutes on. */
    stepPlacing: (by: number) => {
      const { placing } = state
      const task = find(placing?.id ?? null)
      if (placing === null || task === undefined) return
      const step = by > 0 ? QUARTER : -QUARTER
      const start = nextFit(state.tasks, task, placing.start + by, step)
      if (start === null) {
        set({ said: say(`No free place ${by > 0 ? "later" : "earlier"} today.`) })
        return
      }
      const skipped = conflictAt(state.tasks, task.id, placing.start + step, task.minutes)
      set({
        placing: { id: task.id, start },
        said: say(
          `${span(start, task.minutes)}${skipped !== undefined && Math.abs(start - placing.start) > Math.abs(by) ? `, past ${skipped.title}` : ""}`,
        ),
      })
    },

    putPlacing: () => {
      const { placing } = state
      if (placing !== null) schedule(placing.id, placing.start)
    },

    cancelPlacing: () => {
      if (state.placing !== null) set({ placing: null, said: say("Placing cancelled.") })
    },

    /** Ends a focus whose plan has run out. */
    settleTimer: () => {
      const task = find(state.timer.id)
      if (task === undefined || state.timer.since === null) return
      if (secondsLeft(task, state.timer, Date.now()) > 0) return
      set({
        tasks: banked(),
        timer: { id: task.id, since: null },
        ...notify(`Time is up for ${task.title}.`),
      })
    },
  }
}

export type Planner = ReturnType<typeof createPlanner>

/** A planner for as long as the page is open. */
export const usePlanner = () => {
  const [planner] = useState(() => createPlanner(new Date()))
  const state = useSyncExternalStore(planner.subscribe, planner.get, planner.get)
  const running = state.timer.since !== null
  useEffect(() => {
    if (!running) return undefined
    const interval = setInterval(planner.settleTimer, 250)
    return () => clearInterval(interval)
  }, [planner, running])
  return { planner, state }
}

/**
 * Which part of the planner a narrow screen shows. When a task starts being placed from the part
 * `waiting`, the part `day` comes up, since that is where the task lands.
 */
export const useView = <View extends string>(
  state: PlannerState,
  {
    day,
    waiting,
    first = day,
  }: { readonly day: View; readonly waiting: View; readonly first?: View },
) => {
  const [view, setView] = useState<View>(first)
  const placing = state.placing?.id ?? null
  const [seen, setSeen] = useState(placing)
  const [switched, setSwitched] = useState(false)
  if (placing !== seen) {
    setSeen(placing)
    if (placing !== null) {
      setSwitched(view === waiting)
      if (view === waiting) setView(day)
    } else if (switched && state.tasks.find(({ id }) => id === seen)?.start === null)
      // Cancelled, so back to where the task still waits.
      setView(waiting)
  }
  return [view, setView] as const
}

const subscribeTime = (listener: () => void) => {
  const interval = setInterval(listener, 250)
  return () => clearInterval(interval)
}

/**
 * The time, renewed every `step` milliseconds. Only the parts of a page that show time use it, so a
 * running timer redraws those parts alone.
 */
export const useNow = (step = 1000) => {
  const read = () => Math.floor(Date.now() / step) * step
  return useSyncExternalStore(subscribeTime, read, read)
}

/** Scheduled tasks in order of time. */
export const agendaOf = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)

/** Tasks that wait to be scheduled. */
export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => task.start === null)

/** What a set of tasks adds up to, in minutes and counts. */
export const totalsOf = (tasks: ReadonlyArray<PastTask>) => {
  const sum = (pick: (task: PastTask) => number) =>
    tasks.reduce((total, task) => total + pick(task), 0)
  return {
    planned: sum((task) => task.minutes),
    focused: sum((task) => task.focused),
    done: tasks.filter((task) => task.done).length,
    count: tasks.length,
  }
}

/** Today as a day of the review, from the live plan. */
export const todayAsPast = (state: PlannerState, now: number): ReadonlyArray<PastTask> =>
  agendaOf(state.tasks).map((task) => ({
    title: task.title,
    category: task.category,
    start: task.start,
    minutes: task.minutes,
    focused: focusedSeconds(task, state.timer, now) / 60,
    done: task.done,
  }))

/** The seven days of the review: six from the example and today as it stands, renewed each minute. */
export const useWeek = (planner: Planner, state: PlannerState): ReadonlyArray<ReviewDay> => {
  const now = useNow(state.timer.since === null ? 60_000 : 1000)
  return [
    ...planner.past,
    {
      date: planner.today,
      today: true,
      tasks: todayAsPast(state, now),
    },
  ]
}

/** Focused minutes by category over some days, the largest first. */
export const byCategory = (days: ReadonlyArray<ReviewDay>) => {
  const sums = new Map<Category, number>()
  for (const { tasks } of days)
    for (const task of tasks) sums.set(task.category, (sums.get(task.category) ?? 0) + task.focused)
  return [...sums]
    .map(([category, minutes]) => ({ category, minutes }))
    .toSorted((a, b) => b.minutes - a.minutes)
}
