import {
  type Category,
  DAY_END,
  DAY_START,
  EXAMPLE_SESSIONS,
  EXAMPLE_TASKS,
  OPENING_CLOCK,
  PAST_DAYS,
  type ReviewDay,
  type Session,
  SLOT,
  type Task,
  TODAY,
} from "./data"
import { clockTime, duration } from "./format"

/** The fields a person fills in for a task. */
export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

/** Where a task would land: shown while it is dragged or placed with the keyboard. */
export interface Preview {
  readonly id: string
  readonly start: number
  /** The task already in that place, when there is one. */
  readonly clash: Task | null
}

export interface Notice {
  readonly text: string
  readonly undo?: () => void
}

export interface PlannerState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The time of day in minutes after midnight, with a fraction. */
  readonly clock: number
  readonly timer: { readonly taskId: string; readonly running: boolean } | null
  readonly selected: string | null
  readonly preview: Preview | null
  /** Whether the preview is steered by the keyboard and buttons rather than dragged. */
  readonly placing: boolean
  /** Whether the clock runs a minute every second, to preview a stretch of focus. */
  readonly fast: boolean
}

/** The task that a place on the timeline would run into, if any. */
export const clashAt = (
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
  ) ?? null

const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(start / SLOT) * SLOT))

/** The first place from a time on where a length fits, then the first one before it. */
export const firstFit = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  from: number,
) => {
  const first = Math.floor(from / SLOT) * SLOT
  const fits = (start: number) => clashAt(tasks, id, start, minutes) === null
  for (let start = first; start + minutes <= DAY_END; start += SLOT) if (fits(start)) return start
  for (let start = first - SLOT; start >= DAY_START; start -= SLOT) if (fits(start)) return start
  return null
}

export const byStart = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)

export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => task.start === null)

export const remainingOf = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

export const progressOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

/** The task the timer is on, else the selected one, else the one the day calls for now. */
export const focusTaskOf = (state: PlannerState) => {
  const byId = (id: string | null | undefined) => state.tasks.find((task) => task.id === id)
  const day = byStart(state.tasks).filter((task) => !task.done)
  return (
    byId(state.timer?.taskId) ??
    byId(state.selected) ??
    day.find((task) => task.start + task.minutes > state.clock) ??
    day[0] ??
    state.tasks.find((task) => !task.done) ??
    null
  )
}

export const totalsOf = (days: ReadonlyArray<ReviewDay>) => {
  const entries = days.flatMap((day) => day.entries)
  return {
    planned: entries.reduce((sum, entry) => sum + entry.planned, 0),
    focused: entries.reduce((sum, entry) => sum + entry.focused, 0),
    done: entries.filter((entry) => entry.done).length,
    count: entries.length,
  }
}

/** The week under review: the past six days and today as it stands. */
export const weekOf = (tasks: ReadonlyArray<Task>): ReadonlyArray<ReviewDay> => [
  ...PAST_DAYS,
  {
    weekday: TODAY.weekday,
    date: `${TODAY.day} ${TODAY.month}`,
    today: true,
    entries: [
      ...byStart(tasks),
      ...waitingOf(tasks).filter((task) => task.done || task.focused > 0),
    ].map((task) => ({
      title: task.title,
      category: task.category,
      start: task.start,
      planned: task.minutes,
      focused: Math.floor(task.focused / 60),
      done: task.done,
    })),
  },
]

const TICK_MS = 200

/** The planner of one vision: its state in memory, and the actions that change it. */
export const createPlanner = () => {
  let state: PlannerState = {
    tasks: EXAMPLE_TASKS,
    sessions: EXAMPLE_SESSIONS,
    clock: OPENING_CLOCK,
    timer: null,
    selected: null,
    preview: null,
    placing: false,
    fast: false,
  }
  let created = 0
  let pending = 0
  const listeners = new Set<() => void>()
  const moveListeners = new Set<() => void>()
  const noticeListeners = new Set<(notice: Notice) => void>()

  const set = (change: Partial<PlannerState>) => {
    if (change.tasks !== undefined) for (const listener of moveListeners) listener()
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  const say = (text: string, undo?: () => void) => {
    const notice: Notice = undo === undefined ? { text } : { text, undo }
    for (const listener of noticeListeners) listener(notice)
  }
  const find = (id: string) => state.tasks.find((task) => task.id === id)
  const replace = (id: string, change: Partial<Task>) =>
    state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task))
  const taken = (task: Task) =>
    `${clockTime(task.start ?? 0)} to ${clockTime((task.start ?? 0) + task.minutes)} is taken by ${task.title}.`

  /** Moves the clock on, and the running task with it. Time shown goes up by whole seconds. */
  const tick = (elapsed: number) => {
    pending += (elapsed / 1000) * (state.fast ? 60 : 1)
    const seconds = Math.floor(pending)
    if (seconds < 1) return
    pending -= seconds
    const clock = Math.min(DAY_END - 0.01, state.clock + seconds / 60)
    const task = state.timer?.running === true ? find(state.timer.taskId) : undefined
    if (task === undefined || clock === state.clock) {
      if (clock !== state.clock) set({ clock })
      return
    }
    const focused = Math.min(task.minutes * 60, task.focused + seconds)
    const over = focused >= task.minutes * 60
    const last = state.sessions.length - 1
    state = {
      ...state,
      clock,
      tasks: replace(task.id, { focused }),
      sessions: state.sessions.map((session, index) =>
        index === last ? { ...session, to: clock } : session,
      ),
      timer: { taskId: task.id, running: !over },
    }
    for (const listener of listeners) listener()
    if (over) say(`Time is up on ${task.title}.`)
  }

  const schedule = (id: string, wanted: number) => {
    const task = find(id)
    if (task === undefined) return false
    const start = clampStart(wanted, task.minutes)
    const clash = clashAt(state.tasks, id, start, task.minutes)
    if (clash !== null) {
      set({ preview: null, placing: false })
      say(`${task.title} was not placed: ${taken(clash)}`)
      return false
    }
    const before = task.start
    set({ tasks: replace(id, { start }), selected: id, preview: null, placing: false })
    if (before !== start) say(`${task.title} is set for ${clockTime(start)}.`)
    return true
  }

  const extend = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const minutes = task.minutes + SLOT
    if (task.start !== null) {
      const clash = clashAt(state.tasks, id, task.start, minutes)
      if (clash !== null || task.start + minutes > DAY_END) {
        say(clash === null ? "The day ends there." : `No room for more: ${taken(clash)}`)
        return false
      }
    }
    set({ tasks: replace(id, { minutes }) })
    say(`${task.title} is now ${duration(minutes)}.`)
    return true
  }

  const setPreview = (id: string, wanted: number) => {
    const task = find(id)
    if (task === undefined) return
    const start = clampStart(wanted, task.minutes)
    if (state.preview?.id === id && state.preview.start === start) return
    set({ preview: { id, start, clash: clashAt(state.tasks, id, start, task.minutes) } })
  }

  const clearPreview = () => {
    if (state.preview !== null || state.placing) set({ preview: null, placing: false })
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Tells a listener right before tasks move, while the page still shows where they were. */
    onMove: (listener: () => void) => {
      moveListeners.add(listener)
      return () => void moveListeners.delete(listener)
    },
    onNotice: (listener: (notice: Notice) => void) => {
      noticeListeners.add(listener)
      return () => void noticeListeners.delete(listener)
    },
    /** Runs the clock until the returned function is called. */
    run: () => {
      let last = performance.now()
      const interval = setInterval(() => {
        const now = performance.now()
        tick(now - last)
        last = now
      }, TICK_MS)
      return () => clearInterval(interval)
    },
    say,
    setPreview,
    clearPreview,
    schedule,
    extend,
    select: (id: string | null) => {
      if (state.selected !== id) set({ selected: id })
    },
    add: (draft: Draft) => {
      created += 1
      const id = `new-${created}`
      set({ tasks: [...state.tasks, { ...draft, id, focused: 0, done: false }], selected: id })
      say(
        draft.start === null
          ? `${draft.title} is added and waiting.`
          : `${draft.title} is added at ${clockTime(draft.start)}.`,
      )
      return id
    },
    edit: (id: string, draft: Draft) => {
      set({ tasks: replace(id, draft) })
      say(`${draft.title} is saved.`)
    },
    toggleDone: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const done = !task.done
      set({
        tasks: replace(id, { done }),
        timer: done && state.timer?.taskId === id ? null : state.timer,
        ...(state.preview?.id === id ? { preview: null, placing: false } : {}),
      })
      say(done ? `${task.title} is done.` : `${task.title} is open again.`)
    },
    remove: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const { tasks, sessions } = state
      const index = tasks.indexOf(task)
      set({
        tasks: tasks.filter((other) => other.id !== id),
        sessions: sessions.filter((session) => session.taskId !== id),
        timer: state.timer?.taskId === id ? null : state.timer,
        selected: state.selected === id ? null : state.selected,
        ...(state.preview?.id === id ? { preview: null, placing: false } : {}),
      })
      say(`${task.title} is removed.`, () => {
        if (find(id) !== undefined) return
        const blocked =
          task.start !== null && clashAt(state.tasks, id, task.start, task.minutes) !== null
        set({
          tasks: state.tasks.toSpliced(index, 0, blocked ? { ...task, start: null } : task),
          sessions: [
            ...sessions.filter((session) => session.taskId === id),
            ...state.sessions,
          ].toSorted((a, b) => a.from - b.from),
        })
        say(blocked ? `${task.title} is back, waiting.` : `${task.title} is back.`)
      })
    },
    unschedule: (id: string) => {
      const task = find(id)
      if (task === undefined || task.start === null) return
      set({
        tasks: replace(id, { start: null }),
        timer: state.timer?.taskId === id ? null : state.timer,
        preview: null,
        placing: false,
      })
      say(`${task.title} is waiting again.`)
    },
    /** Starts steering a task over the timeline with the keyboard, from the first free place. */
    beginPlacing: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const start = task.start ?? firstFit(state.tasks, id, task.minutes, state.clock)
      if (start === null) {
        say(`There is no room for ${task.title} today.`)
        return
      }
      set({ preview: { id, start, clash: null }, placing: true, selected: id })
    },
    nudge: (minutes: number) => {
      if (state.preview !== null) setPreview(state.preview.id, state.preview.start + minutes)
    },
    /** Puts the task down where the preview is; a taken place keeps it in hand. */
    place: () => {
      if (state.preview === null) return false
      if (state.preview.clash !== null) {
        say(taken(state.preview.clash))
        return false
      }
      return schedule(state.preview.id, state.preview.start)
    },
    startFocus: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      if (remainingOf(task) === 0 && !extend(id)) return
      const current = find(id) ?? task
      const start = current.start ?? firstFit(state.tasks, id, current.minutes, state.clock)
      const last = state.sessions.at(-1)
      const continues = last?.taskId === id && state.clock - last.to < 0.5
      pending = 0
      set({
        tasks: replace(id, { start, done: false }),
        sessions: continues
          ? state.sessions
          : [...state.sessions, { taskId: id, from: state.clock, to: state.clock }],
        timer: { taskId: id, running: true },
        selected: id,
        ...(state.preview?.id === id ? { preview: null, placing: false } : {}),
      })
      say(
        current.start === null && start !== null
          ? `Focus started. ${task.title} is set for ${clockTime(start)}.`
          : `Focus started on ${task.title}.`,
      )
    },
    pause: () => {
      if (state.timer === null) return
      set({ timer: { ...state.timer, running: false } })
      say("Focus paused.")
    },
    stop: () => {
      const task = state.timer === null ? undefined : find(state.timer.taskId)
      if (task === undefined) return
      set({ timer: null, selected: task.id })
      say(`Focus stopped. ${duration(task.focused / 60)} kept on ${task.title}.`)
    },
    toggleFast: () => set({ fast: !state.fast }),
  }
}

export type Planner = ReturnType<typeof createPlanner>
