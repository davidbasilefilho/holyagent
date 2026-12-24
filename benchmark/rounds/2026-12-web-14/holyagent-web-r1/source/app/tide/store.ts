import { Toast } from "@base-ui/react/toast"

import { FOCUS, OPENING_TASK, OPENING_TIME, SESSIONS, TASKS } from "./data"
import {
  clashWith,
  clock,
  currentSlot,
  DAY_END,
  DAY_START,
  fits,
  freeStarts,
  type Session,
  SLOT,
  snap,
  type Task,
} from "./model"

export interface Timer {
  readonly taskId: string
  readonly running: boolean
}

/** A task on its way to a place on the timeline, carried by the pointer or moved with keys. */
export interface Placing {
  readonly id: string
  readonly by: "pointer" | "keys"
  /** Where it would start, or null while it is over nothing. */
  readonly start: number | null
  /** Whether it is over the list of waiting tasks. */
  readonly shelf: boolean
}

/** The task form: open for a new task, or for the task with this id. */
export interface Editor {
  readonly taskId: string | null
}

export interface TideState {
  readonly tasks: ReadonlyArray<Task>
  /** Seconds focused by task id. */
  readonly focus: Readonly<Record<string, number>>
  readonly sessions: ReadonlyArray<Session>
  /** Seconds after midnight. */
  readonly now: number
  readonly timer: Timer | null
  readonly selected: string | null
  readonly placing: Placing | null
  readonly editor: Editor | null
  /** Runs the clock sixty times faster, so a whole task can be watched. */
  readonly fast: boolean
}

export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

/** The state of one vision, in memory only: it starts from the example day on every visit. */
export const createTide = () => {
  let state: TideState = {
    tasks: TASKS,
    focus: FOCUS,
    sessions: SESSIONS,
    now: OPENING_TIME,
    timer: null,
    selected: OPENING_TASK,
    placing: null,
    editor: null,
    fast: false,
  }
  let nextId = 1
  const listeners = new Set<() => void>()
  const toasts = Toast.createToastManager()

  const set = (change: Partial<TideState>) => {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }

  /** Shows a short message and has it read out, with a way back when there is one. */
  const say = (title: string, options: { undo?: () => void; urgent?: boolean } = {}) => {
    const { undo, urgent = false } = options
    const id: string = toasts.add({
      title,
      type: urgent ? "problem" : "note",
      timeout: undo === undefined ? 4500 : 8000,
      ...(undo === undefined
        ? {}
        : {
            actionProps: {
              children: "Undo",
              onClick: () => {
                undo()
                toasts.close(id)
              },
            },
          }),
    })
  }

  const taskOf = (id: string) => state.tasks.find((task) => task.id === id)
  const patch = (id: string, change: Partial<Task>) =>
    state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task))
  const closeSessions = () =>
    state.sessions.map((session) => (session.to === null ? { ...session, to: state.now } : session))
  const cannotPlace = (task: Task, start: number) => {
    const clash = clashWith(state.tasks, task.id, start, task.minutes)
    return clash === undefined
      ? "That is outside the day"
      : `No room at ${clock(start)}: it overlaps ${clash.title}`
  }

  const tide = {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    toasts,
    say,

    /** Moves the clock on, and with it the running task. */
    tick: (seconds: number) => {
      const step = Math.min(seconds, DAY_END * 60 - state.now)
      if (step <= 0) {
        if (state.timer !== null) tide.stop()
        return
      }
      const now = state.now + step
      const running = state.timer?.running === true ? taskOf(state.timer.taskId) : undefined
      if (running === undefined) return set({ now })
      const before = state.focus[running.id] ?? 0
      const after = before + step
      set({ now, focus: { ...state.focus, [running.id]: after } })
      const planned = running.minutes * 60
      if (before < planned && after >= planned)
        say(`The planned time for ${running.title} is up. The timer keeps counting.`)
    },
    setFast: (fast: boolean) => set({ fast }),

    select: (id: string | null) => set({ selected: id }),

    /** Starts or resumes focus. A waiting task goes to the next free time first. */
    start: (id: string) => {
      const task = taskOf(id)
      if (task === undefined) return false
      let tasks = state.tasks
      if (task.start === null) {
        const from = currentSlot(state.now)
        const start = freeStarts(tasks, id, task.minutes).find((free) => free >= from)
        if (start === undefined) {
          say(`No free time left today for ${task.title}. Make room for it first.`, {
            urgent: true,
          })
          return false
        }
        tasks = patch(id, { start, done: false })
        say(`Focus started on ${task.title}, now planned for ${clock(start)}`)
      } else {
        if (task.done) tasks = patch(id, { done: false })
        say(`Focus started on ${task.title}`)
      }
      set({
        tasks,
        sessions: [...closeSessions(), { taskId: id, from: state.now, to: null }],
        timer: { taskId: id, running: true },
        selected: id,
        placing: null,
      })
      return true
    },
    pause: () => {
      if (state.timer === null) return
      set({ sessions: closeSessions(), timer: { ...state.timer, running: false } })
      say("Focus paused")
    },
    /** Ends the focus and keeps the time that was focused. */
    stop: () => {
      if (state.timer === null) return
      const task = taskOf(state.timer.taskId)
      const minutes = Math.floor((state.focus[state.timer.taskId] ?? 0) / 60)
      set({ sessions: closeSessions(), timer: null, selected: state.timer.taskId })
      if (task !== undefined) say(`Focus stopped. ${minutes} min focused on ${task.title}`)
    },

    complete: (id: string, done: boolean) => {
      const task = taskOf(id)
      if (task === undefined) return
      const ends = done && state.timer?.taskId === id
      set({
        tasks: patch(id, { done }),
        ...(ends ? { timer: null, sessions: closeSessions() } : {}),
        placing: state.placing?.id === id ? null : state.placing,
      })
      say(done ? `${task.title} is done` : `${task.title} is open again`, {
        undo: () => set({ tasks: patch(id, { done: !done }) }),
      })
    },

    /** Puts a task on the timeline, unless it would overlap another. */
    place: (id: string, start: number) => {
      const task = taskOf(id)
      if (task === undefined) return false
      if (!fits(state.tasks, id, start, task.minutes)) {
        say(cannotPlace(task, start), { urgent: true })
        return false
      }
      set({ tasks: patch(id, { start }), selected: id, placing: null })
      if (task.start !== start) say(`${task.title} is planned for ${clock(start)}`)
      return true
    },
    /** Takes a task off the timeline and back to the waiting ones. */
    unschedule: (id: string) => {
      const task = taskOf(id)
      if (task === undefined || task.start === null) return
      const ends = state.timer?.taskId === id
      set({
        tasks: patch(id, { start: null }),
        ...(ends ? { timer: null, sessions: closeSessions() } : {}),
        placing: null,
      })
      say(`${task.title} is waiting again`)
    },

    add: (draft: Draft) => {
      const task: Task = { ...draft, id: `new-${nextId}`, done: false }
      nextId += 1
      set({ tasks: [...state.tasks, task], selected: task.id, editor: null })
      say(
        task.start === null
          ? `${task.title} is waiting to be planned`
          : `${task.title} is planned for ${clock(task.start)}`,
      )
      return task
    },
    edit: (id: string, draft: Draft) => {
      set({ tasks: patch(id, draft), editor: null })
      say(`${draft.title} is saved`)
    },
    remove: (id: string) => {
      const index = state.tasks.findIndex((task) => task.id === id)
      const task = state.tasks[index]
      if (task === undefined) return
      const { selected, sessions } = state
      const ends = state.timer?.taskId === id
      set({
        tasks: state.tasks.filter((other) => other.id !== id),
        sessions: state.sessions.filter((session) => session.taskId !== id),
        ...(ends ? { timer: null } : {}),
        selected: selected === id ? null : selected,
        placing: state.placing?.id === id ? null : state.placing,
        editor: null,
      })
      say(`${task.title} is removed`, {
        undo: () => {
          const free = task.start === null || fits(state.tasks, id, task.start, task.minutes)
          set({
            tasks: state.tasks.toSpliced(index, 0, free ? task : { ...task, start: null }),
            sessions: [
              ...state.sessions,
              ...sessions
                .filter((session) => session.taskId === id)
                .map((session) => ({ ...session, to: session.to ?? state.now })),
            ],
            selected: id,
          })
        },
      })
    },
    openEditor: (taskId: string | null) => set({ editor: { taskId }, placing: null }),
    closeEditor: () => set({ editor: null }),

    /** Starts placing a task with keys or buttons, on the first time it fits from now on. */
    beginPlacing: (id: string) => {
      const task = taskOf(id)
      if (task === undefined) return
      const free = freeStarts(state.tasks, id, task.minutes)
      const start =
        task.start ?? free.find((time) => time >= state.now / 60) ?? free[0] ?? DAY_START
      set({ placing: { id, by: "keys", start, shelf: false }, selected: id })
    },
    movePlacing: (start: number) => {
      const { placing } = state
      const task = placing === null ? undefined : taskOf(placing.id)
      if (placing === null || task === undefined) return
      set({ placing: { ...placing, start: snap(start, task.minutes) } })
    },
    confirmPlacing: () => {
      const { placing } = state
      if (placing === null || placing.start === null) return false
      return tide.place(placing.id, placing.start)
    },
    cancelPlacing: () => set({ placing: null }),

    /** The pointer picked a task up, carries it over a time or the waiting list, or let go. */
    lift: (id: string) => set({ placing: { id, by: "pointer", start: null, shelf: false } }),
    hover: (start: number | null, shelf: boolean) => {
      const { placing } = state
      if (placing === null || (placing.start === start && placing.shelf === shelf)) return
      set({ placing: { ...placing, start, shelf } })
    },
    letGo: () => set({ placing: null }),
  }
  return tide
}

export type Tide = ReturnType<typeof createTide>

/** One quarter hour or a full hour, for the keys that move a task being placed. */
export const PLACING_STEPS = { small: SLOT, large: 60 } as const
