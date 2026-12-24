import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState } from "react"

import { exampleTasks, type ReviewDay, reviewWeek, type Task, type TaskDraft } from "./data"
import { clamp, countdown, DAY_END, DAY_START, SLOT, snap, spanInWords } from "./time"

/** The task the focus timer is on, and whether it counts right now. */
export interface Focus {
  readonly taskId: string
  readonly running: boolean
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly focus: Focus | null
  /** The wall clock in milliseconds, as of the last tick. */
  readonly now: number
}

type Action =
  | { readonly type: "tick"; readonly now: number }
  | { readonly type: "tasks"; readonly change: (tasks: ReadonlyArray<Task>) => ReadonlyArray<Task> }
  | { readonly type: "focus"; readonly focus: Focus | null; readonly now: number }

const minuteOf = (now: number) => {
  const date = new Date(now)
  return date.getHours() * 60 + date.getMinutes()
}

const withFocus = (task: Task, seconds: number): Task => ({
  ...task,
  focused: clamp(task.focused + seconds, 0, task.minutes * 60),
})

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "tick": {
      const { focus } = state
      if (focus?.running !== true) {
        return minuteOf(state.now) === minuteOf(action.now) ? state : { ...state, now: action.now }
      }
      const seconds = Math.max(0, (action.now - state.now) / 1000)
      const tasks = state.tasks.map((task) =>
        task.id === focus.taskId ? withFocus(task, seconds) : task,
      )
      const isUp = tasks.some((task) => task.id === focus.taskId && remaining(task) === 0)
      return { tasks, now: action.now, focus: isUp ? { ...focus, running: false } : focus }
    }
    case "tasks":
      return { ...state, tasks: action.change(state.tasks) }
    case "focus": {
      // The time since the last tick counts before the timer changes hands.
      const ticked = reduce(state, { type: "tick", now: action.now })
      return { ...ticked, focus: action.focus, now: action.now }
    }
  }
}

/** The seconds of a task that are still to be focused. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** The focused share of a task, 0 to 1. */
export const progress = (task: Task) => clamp(task.focused / (task.minutes * 60), 0, 1)

/** The scheduled task a stretch of the day would overlap, or undefined when it is free. */
export const conflict = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) =>
  tasks.find(
    (task) =>
      task.id !== exceptId &&
      task.start !== null &&
      start < task.start + task.minutes &&
      task.start < start + minutes,
  )

/** The free start nearest to a minute where a stretch fits in the day, or null when none does. */
export const nearestFit = (
  tasks: ReadonlyArray<Task>,
  wanted: number,
  minutes: number,
  exceptId?: string,
) => {
  const last = DAY_END - minutes
  const from = clamp(snap(wanted), DAY_START, last)
  for (let distance = 0; distance <= DAY_END - DAY_START; distance += SLOT) {
    for (const start of [from + distance, from - distance]) {
      if (start < DAY_START || start > last) continue
      if (conflict(tasks, start, minutes, exceptId) === undefined) return start
    }
  }
  return null
}

const byStart = (a: Task, b: Task) => (a.start ?? 0) - (b.start ?? 0)

let created = 0

/** Everything a vision of Tide shows and does: the tasks, the clock, the focus timer, the week. */
export interface Tide {
  readonly tasks: ReadonlyArray<Task>
  readonly waiting: ReadonlyArray<Task>
  readonly scheduled: ReadonlyArray<Task>
  readonly week: ReadonlyArray<ReviewDay>
  readonly today: ReviewDay
  readonly date: Date
  /** The minute of the day it is now, 0 to 1439. */
  readonly minute: number
  readonly focus: Focus | null
  /** The task on the timer, else the selected one, else the one the day is at. */
  readonly timerTask: Task | undefined
  readonly selected: Task | undefined
  readonly select: (id: string | null) => void
  /** The last message for a screen reader. */
  readonly message: string
  /** What to say once the planned time of the task on the timer is up, else empty. */
  readonly timeUp: string
  readonly say: (message: string) => void
  /** Shows a message, with an optional way to act on it. */
  readonly notify: (message: string, action?: { label: string; run: () => void }) => void
  readonly add: (draft: TaskDraft, start?: number | null) => Task
  readonly edit: (task: Task, draft: TaskDraft) => void
  readonly toggleDone: (task: Task) => void
  readonly remove: (task: Task) => void
  readonly schedule: (task: Task, start: number) => void
  readonly unschedule: (task: Task) => void
  /** Starts or resumes the timer on a task, which is put on the timeline first if it waits. */
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly stop: () => void
  /** Counts five more minutes of focus on a task, for focus the timer missed. */
  readonly logFive: (task: Task) => void
  /** Plans a quarter of an hour more for a task. */
  readonly extend: (task: Task) => void
}

/** The state of one opened vision. It lives in memory and starts from the example day. */
export const useTide = (): Tide => {
  const [state, dispatch] = useReducer(reduce, undefined, (): State => {
    const now = Date.now()
    return { now, focus: null, tasks: exampleTasks(minuteOf(now)) }
  })
  const [selectedId, select] = useState<string | null>(null)
  const [message, say] = useState("")
  const toasts = Toast.useToastManager()

  useEffect(() => {
    const timer = setInterval(() => dispatch({ type: "tick", now: Date.now() }), 1000)
    return () => clearInterval(timer)
  }, [])

  const { tasks, focus, now } = state
  const date = new Date(now)
  const minute = minuteOf(now)
  const scheduled = tasks.filter((task) => task.start !== null).toSorted(byStart)
  const waiting = tasks.filter((task) => task.start === null)
  const week = reviewWeek(date, tasks)
  const today = week.at(-1) as ReviewDay

  const open = scheduled.filter((task) => !task.done)
  const suggested =
    open.find((task) => (task.start ?? 0) + task.minutes > minute) ?? open.at(-1) ?? waiting[0]
  const chosen = tasks.find((task) => task.id === selectedId)
  const timerTask = tasks.find((task) => task.id === focus?.taskId) ?? chosen ?? suggested
  const selected = chosen ?? timerTask

  const change = (id: string, update: (task: Task) => Task) =>
    dispatch({
      type: "tasks",
      change: (all) => all.map((task) => (task.id === id ? update(task) : task)),
    })
  const setFocus = (next: Focus | null) => dispatch({ type: "focus", focus: next, now: Date.now() })
  const release = (id: string) => {
    if (focus?.taskId === id) setFocus(null)
  }
  const notify: Tide["notify"] = (text, action) => {
    const id = toasts.add({
      title: text,
      timeout: action === undefined ? 5000 : 9000,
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

  const extend = (task: Task) => {
    const minutes = task.minutes + SLOT
    const start = task.start === null ? null : nearestFit(tasks, task.start, minutes, task.id)
    if (task.start !== null && start === null) {
      notify(`No room today for 15 more minutes of ${task.title}`)
      return
    }
    change(task.id, (current) => ({ ...current, minutes, start }))
    say(`${task.title} is now ${minutes} minutes`)
  }

  const running = focus?.running === true ? timerTask : undefined
  const left = running === undefined ? null : `${countdown(remaining(running))} ${running.title}`
  useEffect(() => {
    if (left === null) return
    const title = document.title
    document.title = left
    return () => {
      document.title = title
    }
  }, [left])

  const isUp = timerTask?.id === focus?.taskId && timerTask?.done === false
  const timeUp =
    isUp && timerTask !== undefined && remaining(timerTask) === 0
      ? `The planned time for ${timerTask.title} is up`
      : ""

  return {
    tasks,
    waiting,
    scheduled,
    week,
    today,
    date,
    minute,
    focus,
    timerTask,
    selected,
    select,
    message,
    timeUp,
    say,
    notify,
    add: (draft, start = null) => {
      created += 1
      const task: Task = { ...draft, id: `new-${created}`, start, focused: 0, done: false }
      dispatch({ type: "tasks", change: (all) => [...all, task] })
      select(task.id)
      say(
        start === null
          ? `Added ${task.title}`
          : `Added ${task.title}, ${spanInWords(start, task.minutes)}`,
      )
      return task
    },
    edit: (task, draft) => {
      const start =
        task.start === null ? null : nearestFit(tasks, task.start, draft.minutes, task.id)
      change(task.id, (current) => ({
        ...current,
        ...draft,
        start,
        focused: Math.min(current.focused, draft.minutes * 60),
      }))
      if (task.start !== null && start === null) {
        release(task.id)
        notify(`${draft.title} no longer fits today, so it is waiting again`)
      } else if (start !== task.start && start !== null) {
        notify(`${draft.title} moved to ${spanInWords(start, draft.minutes)} to fit`)
      } else say(`Saved ${draft.title}`)
    },
    toggleDone: (task) => {
      if (!task.done) release(task.id)
      change(task.id, (current) => ({ ...current, done: !current.done }))
      say(task.done ? `${task.title} is open again` : `${task.title} is done`)
    },
    remove: (task) => {
      const index = tasks.findIndex(({ id }) => id === task.id)
      release(task.id)
      dispatch({ type: "tasks", change: (all) => all.filter(({ id }) => id !== task.id) })
      if (selectedId === task.id) select(null)
      notify(`Removed ${task.title}`, {
        label: "Undo",
        run: () =>
          dispatch({
            type: "tasks",
            change: (all) => {
              const isFree =
                task.start === null || conflict(all, task.start, task.minutes) === undefined
              return all.toSpliced(index, 0, isFree ? task : { ...task, start: null })
            },
          }),
      })
    },
    schedule: (task, start) => {
      change(task.id, (current) => ({ ...current, start }))
      select(task.id)
      say(`${task.title} is on the timeline, ${spanInWords(start, task.minutes)}`)
    },
    unschedule: (task) => {
      release(task.id)
      change(task.id, (current) => ({ ...current, start: null }))
      say(`${task.title} is off the timeline and waiting`)
    },
    start: (task) => {
      if (task.start === null) {
        const start = nearestFit(tasks, Math.floor(minute / SLOT) * SLOT, task.minutes)
        if (start === null) {
          notify(`No free ${task.minutes} minutes are left today for ${task.title}`)
          return
        }
        change(task.id, (current) => ({ ...current, start }))
      }
      setFocus({ taskId: task.id, running: true })
      select(task.id)
      say(`Focusing on ${task.title}`)
    },
    pause: () => {
      if (focus === null) return
      setFocus({ ...focus, running: false })
      say("Timer paused")
    },
    stop: () => {
      setFocus(null)
      say("Timer stopped, the time is kept on the task")
    },
    logFive: (task) => {
      const next = withFocus(task, 300)
      change(task.id, (current) => withFocus(current, 300))
      say(
        remaining(next) === 0
          ? `The planned time for ${task.title} is up`
          : `Counted five more minutes on ${task.title}`,
      )
    },
    extend,
  }
}
