import { Toast } from "@base-ui/react/toast"

import { OPENS_AT, SESSIONS, TASKS } from "./data"
import {
  clampStart,
  DAY_END,
  firstFree,
  formatClock,
  formatSpan,
  formatTime,
  leftOf,
  MAX_MINUTES,
  overlapAt,
  type Session,
  STEP,
  type Task,
  type TaskDraft,
} from "./model"

/** A task on its way to a place on the timeline, by pointer or by keyboard. */
export interface Placing {
  readonly taskId: string
  readonly mode: "pointer" | "keys"
  /** Where it would start if it were put down now, or null while it is off the timeline. */
  readonly start: number | null
}

/** The add and edit dialog. Its last content stays while it closes. */
export interface Editor {
  readonly open: boolean
  readonly taskId: string | null
  /** Changes at each opening, so the form starts fresh. */
  readonly nonce: number
}

export interface TideState {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  /** The time of day, in seconds from midnight. */
  readonly now: number
  readonly timer: { readonly taskId: string; readonly running: boolean } | null
  /** How many seconds of the day pass in one second: 1, or 60 to watch a session go by. */
  readonly speed: 1 | 60
  readonly selectedId: string | null
  readonly placing: Placing | null
  readonly editor: Editor
  /** The latest message for a screen reader. */
  readonly announcement: string
}

/** The state a page opens with, the same on the server and in the browser. */
export const INITIAL_STATE: TideState = {
  tasks: TASKS,
  sessions: SESSIONS,
  now: OPENS_AT,
  timer: null,
  speed: 1,
  selectedId: "draft",
  placing: null,
  editor: { open: false, taskId: null, nonce: 0 },
  announcement: "",
}

export type TideStore = ReturnType<typeof createTideStore>

const LAST_SECOND = DAY_END * 60 - 1

/** Holds one vision's day in memory and every change a person can make to it. */
export const createTideStore = () => {
  let state = INITIAL_STATE
  let counter = 0
  const listeners = new Set<() => void>()
  const toasts = Toast.createToastManager()

  const set = (patch: Partial<TideState>) => {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }
  const find = (id: string | null) => state.tasks.find((task) => task.id === id)
  const patchTask = (id: string, patch: Partial<Task>) =>
    state.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task))
  const announce = (announcement: string) => set({ announcement })
  const toast = (title: string, action?: { readonly label: string; readonly run: () => void }) => {
    const id = `tide-${(counter += 1)}`
    toasts.add({
      id,
      title,
      timeout: action === undefined ? 4500 : 8000,
      ...(action === undefined
        ? {}
        : {
            actionProps: {
              children: action.label,
              onClick: () => {
                action.run()
                toasts.close(id)
              },
            },
          }),
    })
  }
  const overlapText = (task: Pick<Task, "title">, other: Task & { readonly start: number }) =>
    `${task.title} would overlap ${other.title}, ${formatSpan(other.start, other.minutes)}.`

  /** Puts a task at a time, or says why it cannot go there. */
  const place = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const other = overlapAt(state.tasks, id, start, task.minutes)
    if (other !== undefined) {
      toast(overlapText(task, other))
      return false
    }
    set({
      tasks: patchTask(id, { start }),
      placing: null,
      selectedId: id,
      announcement: `${task.title} is at ${formatSpan(start, task.minutes)}.`,
    })
    return true
  }

  /** Says where the task in hand would land. */
  const describePlacing = (task: Task, start: number) => {
    const other = overlapAt(state.tasks, task.id, start, task.minutes)
    return other === undefined
      ? `${formatSpan(start, task.minutes)}, free`
      : `${formatSpan(start, task.minutes)}, overlaps ${other.title}`
  }

  const stop = () => {
    const task = find(state.timer?.taskId ?? null)
    set({
      timer: null,
      announcement:
        task === undefined ? "" : `Stopped. ${formatClock(leftOf(task))} left on ${task.title}.`,
    })
  }

  const start = (id: string) => {
    const task = find(id)
    if (task === undefined || task.done || leftOf(task) === 0) return
    let { tasks } = state
    let where = ""
    if (task.start === null) {
      const free = firstFree(tasks, id, state.now / 60, task.minutes)
      if (free === undefined) {
        toast(`There is no free ${task.minutes} minutes left today. Make room first.`)
        return
      }
      tasks = patchTask(id, { start: free })
      where = ` It is on the timeline at ${formatTime(free)}.`
    }
    set({
      tasks,
      timer: { taskId: id, running: true },
      selectedId: id,
      placing: null,
      sessions: [...state.sessions, { taskId: id, from: state.now, to: state.now }],
      announcement: `Focus started on ${task.title}, ${formatClock(leftOf(task))} left.${where}`,
    })
  }

  return {
    toasts,
    getState: () => state,
    getServerState: () => INITIAL_STATE,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    announce,
    toast,

    /** Moves the day forward, and the running task with it. */
    tick: (seconds: number) => {
      const now = Math.min(LAST_SECOND, state.now + seconds)
      const passed = now - state.now
      if (passed <= 0) return
      const task = state.timer?.running === true ? find(state.timer.taskId) : undefined
      if (task === undefined) return set({ now })
      const spent = Math.min(passed, leftOf(task))
      const last = state.sessions.length - 1
      const finished = spent === leftOf(task)
      set({
        now,
        tasks: patchTask(task.id, { focused: task.focused + spent }),
        sessions: state.sessions.map((session, index) =>
          index === last ? { ...session, to: state.now + spent } : session,
        ),
        ...(finished ? { timer: null } : {}),
      })
      if (finished)
        toast(`Time is up on ${task.title}.`, {
          label: "Mark done",
          run: () => setDone(task.id, true),
        })
    },

    select: (selectedId: string | null) => set({ selectedId }),
    setSpeed: (speed: 1 | 60) =>
      set({
        speed,
        announcement:
          speed === 1 ? "The day runs in real time." : "The day runs fast, a minute each second.",
      }),

    openEditor: (taskId: string | null) =>
      set({ editor: { open: true, taskId, nonce: state.editor.nonce + 1 }, placing: null }),
    closeEditor: () => set({ editor: { ...state.editor, open: false } }),

    /** Adds a task and gives its id, or gives the reason it cannot go at its time. */
    add: (draft: TaskDraft): { readonly id: string } | { readonly error: string } => {
      const other =
        draft.start === null ? undefined : overlapAt(state.tasks, null, draft.start, draft.minutes)
      if (other !== undefined) return { error: overlapText(draft, other) }
      const id = `task-${(counter += 1)}`
      set({
        tasks: [...state.tasks, { ...draft, id, focused: 0, done: false }],
        selectedId: id,
        announcement: `Added ${draft.title}.`,
      })
      return { id }
    },
    /** Changes a task, or gives the reason it cannot go at its time. */
    update: (id: string, draft: TaskDraft) => {
      const other =
        draft.start === null ? undefined : overlapAt(state.tasks, id, draft.start, draft.minutes)
      if (other !== undefined) return overlapText(draft, other)
      const timed = state.timer?.taskId === id && draft.start === null
      set({
        tasks: patchTask(id, draft),
        ...(timed ? { timer: null } : {}),
        announcement: `Saved ${draft.title}.`,
      })
      return undefined
    },
    /** Takes a task away, with a way back. */
    remove: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const { sessions } = state
      set({
        tasks: state.tasks.filter((other) => other.id !== id),
        sessions: sessions.filter((session) => session.taskId !== id),
        timer: state.timer?.taskId === id ? null : state.timer,
        selectedId: state.selectedId === id ? null : state.selectedId,
        placing: null,
      })
      toast(`Removed ${task.title}.`, {
        label: "Undo",
        run: () => {
          const taken =
            task.start !== null &&
            overlapAt(state.tasks, id, task.start, task.minutes) !== undefined
          set({
            tasks: [...state.tasks, taken ? { ...task, start: null } : task],
            sessions: [
              ...sessions.filter((session) => session.taskId === id),
              ...state.sessions,
            ].toSorted((a, b) => a.from - b.from),
            selectedId: id,
            announcement: `${task.title} is back.`,
          })
        },
      })
    },
    setDone,
    /** Takes a task off the timeline. */
    unschedule: (id: string) => {
      const task = find(id)
      if (task === undefined || task.start === null) return
      set({
        tasks: patchTask(id, { start: null }),
        timer: state.timer?.taskId === id ? null : state.timer,
        placing: null,
        announcement: `${task.title} is waiting again.`,
      })
    },
    /** Gives a task another quarter of an hour, when the next one leaves room for it. */
    extend: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const minutes = task.minutes + STEP
      if (minutes > MAX_MINUTES) return toast("A task can be 4 hours at most.")
      if (task.start !== null) {
        const other = overlapAt(state.tasks, id, task.start, minutes)
        if (other !== undefined)
          return toast(`No room: ${other.title} starts at ${formatTime(other.start)}.`)
        if (task.start + minutes > DAY_END) return toast("No room: the day ends at midnight.")
      }
      set({
        tasks: patchTask(id, { minutes }),
        announcement: `${task.title} is ${minutes} minutes long now.`,
      })
    },

    /** Takes a task in hand: by keyboard it starts on the first place where it fits. */
    pickUp: (id: string, mode: Placing["mode"]) => {
      const task = find(id)
      if (task === undefined) return
      const first =
        mode === "pointer"
          ? null
          : (task.start ?? firstFree(state.tasks, id, state.now / 60, task.minutes))
      if (first === undefined) {
        toast(`There is no free ${task.minutes} minutes left today. Make room first.`)
        return
      }
      set({
        placing: { taskId: id, mode, start: first },
        selectedId: id,
        announcement:
          first === null
            ? ""
            : `Placing ${task.title}: ${describePlacing(task, first)}. Arrow keys move it, Enter puts it down, Escape cancels.`,
      })
    },
    /** Holds the task in hand over a time, or over nothing. */
    hold: (minute: number | null) => {
      const { placing } = state
      const task = find(placing?.taskId ?? null)
      if (placing === null || task === undefined) return
      const next = minute === null ? null : clampStart(minute, task.minutes)
      if (next === placing.start) return
      set({
        placing: { ...placing, start: next },
        ...(placing.mode === "keys" && next !== null
          ? { announcement: describePlacing(task, next) }
          : {}),
      })
    },
    place,
    cancelPlacing: () => {
      const task = find(state.placing?.taskId ?? null)
      if (task === undefined) return
      set({ placing: null, announcement: `${task.title} stays where it was.` })
    },

    start,
    stop,
    /** Pauses a running timer or resumes a paused one. */
    toggleTimer: () => {
      const { timer } = state
      const task = find(timer?.taskId ?? null)
      if (timer === null || task === undefined) return
      const running = !timer.running
      set({
        timer: { ...timer, running },
        ...(running
          ? {
              sessions: [...state.sessions, { taskId: task.id, from: state.now, to: state.now }],
            }
          : {}),
        announcement: `${running ? "Resumed" : "Paused"} ${task.title}, ${formatClock(leftOf(task))} left.`,
      })
    },
  }

  function setDone(id: string, done: boolean) {
    const task = find(id)
    if (task === undefined || task.done === done) return
    set({
      tasks: patchTask(id, { done }),
      timer: done && state.timer?.taskId === id ? null : state.timer,
      placing: null,
      announcement: done ? `${task.title} is done.` : `${task.title} is open again.`,
    })
  }
}
