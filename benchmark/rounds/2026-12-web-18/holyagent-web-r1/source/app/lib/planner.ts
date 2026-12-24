"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useState } from "react"

import { minutesOfDay } from "./clock"
import { exampleTasks } from "./data"
import { clockTime, remainingSeconds, spokenDuration } from "./format"
import { clashWith, firstFreeFrom, fits, isScheduled, type Task, type TaskDraft } from "./model"

interface Focus {
  readonly id: string
  /** When the present run began, in milliseconds, or null while it is paused. */
  readonly since: number | null
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly focus: Focus | null
}

type Action =
  | { readonly type: "add"; readonly task: Task }
  | { readonly type: "change"; readonly id: string; readonly change: Partial<Task> }
  | { readonly type: "remove"; readonly id: string; readonly now: number }
  | { readonly type: "restore"; readonly task: Task; readonly index: number }
  | { readonly type: "complete"; readonly id: string; readonly done: boolean; readonly now: number }
  | {
      readonly type: "start"
      readonly id: string
      readonly start: number | null
      readonly now: number
    }
  | { readonly type: "pause"; readonly now: number }
  | { readonly type: "stop"; readonly now: number }

const elapsed = (focus: Focus | null, id: string, now: number) =>
  focus?.id === id && focus.since !== null ? Math.max(0, (now - focus.since) / 1000) : 0

/** Adds the running time to its task, so the run can end or change without losing any of it. */
const bank = ({ tasks, focus }: State, now: number) =>
  tasks.map((task) => {
    const extra = elapsed(focus, task.id, now)
    return extra === 0 ? task : { ...task, focused: task.focused + extra }
  })

const patch = (tasks: ReadonlyArray<Task>, id: string, change: Partial<Task>) =>
  tasks.map((task) => (task.id === id ? { ...task, ...change } : task))

/** A task that comes back waits when its old place has been taken meanwhile. */
const placed = ({ tasks }: State, task: Task): Task =>
  task.start === null || fits(tasks, task.id, task.start, task.minutes)
    ? task
    : { ...task, start: null }

const reduce = (state: State, action: Action): State => {
  switch (action.type) {
    case "add":
      return { ...state, tasks: [...state.tasks, action.task] }
    case "change":
      return { ...state, tasks: patch(state.tasks, action.id, action.change) }
    case "remove":
      return {
        tasks: bank(state, action.now).filter((task) => task.id !== action.id),
        focus: state.focus?.id === action.id ? null : rebase(state.focus, action.now),
      }
    case "restore":
      return { ...state, tasks: state.tasks.toSpliced(action.index, 0, placed(state, action.task)) }
    case "complete":
      return {
        tasks: patch(bank(state, action.now), action.id, { done: action.done }),
        focus:
          action.done && state.focus?.id === action.id ? null : rebase(state.focus, action.now),
      }
    case "start":
      return {
        tasks: patch(bank(state, action.now), action.id, { done: false, start: action.start }),
        focus: { id: action.id, since: action.now },
      }
    case "pause":
      return {
        tasks: bank(state, action.now),
        focus: state.focus === null ? null : { ...state.focus, since: null },
      }
    case "stop":
      return { tasks: bank(state, action.now), focus: null }
  }
}

/** After the time so far is banked, a run that goes on counts from now. */
const rebase = (focus: Focus | null, now: number) =>
  focus === null || focus.since === null ? focus : { ...focus, since: now }

/** How many tasks were added, which names each one. */
let added = 0

/** The day's plan, its timer and everything a person can do to them. */
export const usePlanner = (now: number) => {
  const toasts = Toast.useToastManager()
  const [state, dispatch] = useReducer(reduce, now, (at) => ({
    tasks: exampleTasks(minutesOfDay(at)),
    focus: null,
  }))
  const [message, setMessage] = useState("")

  const tasks = state.tasks.map((task) => {
    const extra = elapsed(state.focus, task.id, now)
    return extra === 0 ? task : { ...task, focused: task.focused + extra }
  })
  const scheduled = tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)
  const waiting = tasks.filter((task) => task.start === null)
  const active = tasks.find((task) => task.id === state.focus?.id) ?? null
  const running = state.focus !== null && state.focus.since !== null
  const minute = minutesOfDay(now)

  // A no-break space makes a repeated sentence a change, so it is said again.
  const say = (text: string) => setMessage((last) => (last === text ? `${text}\u00A0` : text))

  const isOver = active !== null && running && remainingSeconds(active) <= 0
  const overTitle = isOver ? active.title : null
  const addToast = toasts.add
  useEffect(() => {
    if (overTitle !== null)
      addToast({
        title: `Planned time is up for ${overTitle}`,
        description: "The timer keeps counting until you stop it.",
      })
  }, [overTitle, addToast])

  const find = (id: string) => tasks.find((task) => task.id === id)

  return {
    tasks,
    scheduled,
    waiting,
    active,
    running,
    /** Minutes from midnight. */
    minute,
    message,
    say,
    /** Puts away the open messages, which would cover what comes next. */
    hush: () => {
      for (const { id } of toasts.toasts) toasts.close(id)
    },
    find,
    /** The task the timer is about when nothing runs: the one at now, else the next, else any. */
    upNext:
      scheduled.find((task) => !task.done && task.start + task.minutes > minute) ??
      tasks.find((task) => !task.done) ??
      null,
    totals: {
      planned: scheduled.reduce((total, task) => total + task.minutes, 0),
      focused: tasks.reduce((total, task) => total + task.focused, 0) / 60,
      done: scheduled.filter((task) => task.done).length,
      count: scheduled.length,
    },
    add: (draft: TaskDraft) => {
      added += 1
      const id = `added-${added}`
      dispatch({ type: "add", task: { ...draft, id, done: false, focused: 0 } })
      say(
        draft.start === null
          ? `Added ${draft.title}`
          : `Added ${draft.title} at ${clockTime(draft.start)}`,
      )
      return id
    },
    edit: (id: string, draft: TaskDraft) => {
      dispatch({ type: "change", id, change: draft })
      say(`Saved ${draft.title}`)
    },
    schedule: (id: string, start: number) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "change", id, change: { start } })
      say(`${task.title} is at ${clockTime(start)} for ${spokenDuration(task.minutes)}`)
    },
    /** Explains a drop on a place that is taken; the task stays where it was. */
    refuse: (id: string, start: number) => {
      const task = find(id)
      if (task === undefined) return
      const clash = clashWith(tasks, id, start, task.minutes)
      toasts.add({
        title: `${task.title} does not fit at ${clockTime(start)}`,
        description:
          clash === undefined
            ? "The day ends before it would."
            : `${clash.title} is there until ${clockTime(clash.start === null ? start : clash.start + clash.minutes)}.`,
      })
    },
    unschedule: (id: string) => {
      const task = find(id)
      if (task === undefined || task.start === null) return
      dispatch({ type: "change", id, change: { start: null } })
      say(`${task.title} is waiting again`)
    },
    toggleDone: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      dispatch({ type: "complete", id, done: !task.done, now })
      say(task.done ? `${task.title} is open again` : `${task.title} is done`)
    },
    remove: (id: string) => {
      const index = tasks.findIndex((task) => task.id === id)
      const task = tasks[index]
      if (task === undefined) return
      dispatch({ type: "remove", id, now })
      const toast = toasts.add({
        title: `Removed ${task.title}`,
        actionProps: {
          children: "Undo",
          onClick: () => {
            dispatch({ type: "restore", task, index })
            toasts.close(toast)
            focusTask(id)
          },
        },
      })
    },
    /** Starts or resumes the timer. A waiting task takes the first free place from now on. */
    start: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const start = task.start ?? firstFreeFrom(tasks, id, minute, task.minutes)
      dispatch({ type: "start", id, start, now })
      say(`Focusing on ${task.title}`)
    },
    pause: () => {
      dispatch({ type: "pause", now })
      say("Timer paused")
    },
    stop: () => {
      dispatch({ type: "stop", now })
      say("Timer stopped")
    },
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** Moves the keyboard focus to where a task is now, after the page has updated. */
export const focusTask = (id: string) => focusSoon(`[data-task="${CSS.escape(id)}"]`)

/** Focuses the first visible match once the present update is on the page. */
export const focusSoon = (selector: string) =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      // A narrow screen may show another part: then the way to the task's part takes the focus.
      const target = [selector, "[data-home]"]
        .flatMap((query) => [...document.querySelectorAll<HTMLElement>(query)])
        .find((element) => element.checkVisibility())
      target?.focus({ preventScroll: false })
    }),
  )
