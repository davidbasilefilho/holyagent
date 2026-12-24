"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useState } from "react"

import { exampleDay, type Task } from "./data"
import { clashOf, DAY_END, DAY_START, firstFit, minuteOf, span, STEP } from "./time"

/** What the timer does: `finished` means the planned time of its task is up. */
export type Phase = "idle" | "running" | "paused" | "finished"

interface State {
  readonly now: number
  readonly tasks: ReadonlyArray<Task>
  readonly selectedId: string | null
  readonly timer: { readonly taskId: string; readonly phase: Exclude<Phase, "idle"> } | null
}

export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

const patch = (state: State, id: string, change: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

/** Moves the state on to `now`: a running timer adds the time since the last change to its task. */
const advance = (state: State, now: number): State => {
  const { timer } = state
  const task = state.tasks.find(({ id }) => id === timer?.taskId)
  if (timer?.phase !== "running" || task === undefined) return { ...state, now }
  const total = task.minutes * 60
  const focused = task.focused + Math.max(0, now - state.now) / 1000
  const next = patch({ ...state, now }, task.id, { focused: Math.min(focused, total) })
  return focused < total ? next : { ...next, timer: { ...timer, phase: "finished" } }
}

const openDay = (): State => {
  const now = Date.now()
  const { tasks, current } = exampleDay(minuteOf(now))
  return { now, tasks, selectedId: current, timer: null }
}

/** Moves the focus to the first of these elements that shows, once the page has caught up. */
export const focusOn = (...ids: ReadonlyArray<string>) => {
  requestAnimationFrame(() => {
    for (const id of ids) {
      const element = document.getElementById(id)
      if (element === null || element.getClientRects().length === 0) continue
      element.focus()
      return
    }
  })
}

/** The state of a day and everything that can be done to it, in memory only. */
export const useTide = () => {
  const [state, setState] = useState(openDay)
  const [spoken, setSpoken] = useState("")
  const [created, setCreated] = useState(0)
  const { add: addToast } = Toast.useToastManager()

  const change = (edit: (state: State) => State) => {
    const now = Date.now()
    setState((current) => edit(advance(current, now)))
  }

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now()
      setState((current) => advance(current, now))
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  const { tasks, timer, now } = state
  const minute = minuteOf(now)
  const byId = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const waiting = tasks.filter((task) => task.start === null)
  const selected = byId(state.selectedId)
  const timed = byId(timer?.taskId)
  const phase: Phase = timer?.phase ?? "idle"

  /** Shows a short message; a change that can be taken back comes with an undo button. */
  const notify = (title: string, undo?: () => void) =>
    addToast(
      undo === undefined
        ? { title }
        : { title, timeout: 8000, actionProps: { children: "Undo", onClick: undo } },
    )

  const finishedTitle = phase === "finished" ? timed?.title : undefined
  useEffect(() => {
    if (finishedTitle !== undefined)
      addToast({ title: `Time is up for ${finishedTitle}`, timeout: 10_000 })
  }, [finishedTitle, addToast])

  return {
    now,
    minute,
    tasks,
    scheduled,
    waiting,
    selected,
    phase,
    /** The task of the timer, else the one that would start next. */
    focusTask:
      timed ??
      (selected?.done === false ? selected : undefined) ??
      scheduled.find((task) => !task.done && (task.start ?? 0) + task.minutes > minute) ??
      tasks.find((task) => !task.done),
    /** What a screen reader hears about the last change. */
    spoken,
    say: setSpoken,
    notify,
    /** Whether the timer is on this task, running or not. */
    isTimed: (id: string) => timer?.taskId === id,
    isRunning: (id: string) => timer?.taskId === id && timer.phase === "running",
    totals: {
      planned: scheduled.reduce((total, task) => total + task.minutes, 0),
      focused: scheduled.reduce((total, task) => total + task.focused / 60, 0),
      done: scheduled.filter((task) => task.done).length,
      count: scheduled.length,
    },
    select: (id: string | null) => change((current) => ({ ...current, selectedId: id })),
    add: (draft: Draft) => {
      const id = `new${created + 1}`
      setCreated(created + 1)
      change((current) => ({
        ...current,
        selectedId: id,
        tasks: [...current.tasks, { ...draft, id, done: false, focused: 0 }],
      }))
      setSpoken(
        draft.start === null
          ? `Added ${draft.title}`
          : `Added ${draft.title}, ${span(draft.start, draft.minutes)}`,
      )
      return id
    },
    update: (id: string, draft: Draft) => {
      change((current) => patch(current, id, draft))
      setSpoken(`Saved ${draft.title}`)
    },
    toggleDone: (task: Task) => {
      change((current) => ({
        ...patch(current, task.id, { done: !task.done }),
        timer: current.timer?.taskId === task.id ? null : current.timer,
      }))
      setSpoken(task.done ? `${task.title} is not done` : `${task.title} is done`)
    },
    remove: (task: Task) => {
      const index = tasks.indexOf(task)
      change((current) => ({
        ...current,
        tasks: current.tasks.filter(({ id }) => id !== task.id),
        selectedId: current.selectedId === task.id ? null : current.selectedId,
        timer: current.timer?.taskId === task.id ? null : current.timer,
      }))
      notify(`Removed ${task.title}`, () => {
        change((current) => {
          if (current.tasks.some(({ id }) => id === task.id)) return current
          const taken =
            task.start !== null && clashOf(current.tasks, task.start, task.minutes) !== undefined
          const back = taken ? { ...task, start: null } : task
          return {
            ...current,
            selectedId: task.id,
            tasks: current.tasks.toSpliced(index, 0, back),
          }
        })
        focusOn(`task-${task.id}`)
      })
    },
    /** Puts a task on the day, or refuses with the reason when the slot is taken. */
    place: (task: Task, start: number) => {
      const clash = clashOf(tasks, start, task.minutes, task.id)
      if (clash !== undefined) {
        notify(`That overlaps ${clash.title}, ${span(clash.start ?? 0, clash.minutes)}`)
        return false
      }
      change((current) => ({ ...patch(current, task.id, { start }), selectedId: task.id }))
      setSpoken(`${task.title} is set for ${span(start, task.minutes)}`)
      return true
    },
    unschedule: (task: Task) => {
      change((current) => ({
        ...patch(current, task.id, { start: null }),
        timer: current.timer?.taskId === task.id ? null : current.timer,
      }))
      setSpoken(`${task.title} is waiting again`)
    },
    /** Starts the timer on a task; one that still waits takes the first free slot from now on. */
    start: (task: Task) => {
      const start = task.start ?? firstFit(tasks, minute, task.minutes)
      if (start === undefined) {
        notify(`There is no room left today for ${task.title}`)
        return
      }
      change((current) => ({
        ...patch(current, task.id, { start, done: false }),
        selectedId: task.id,
        timer: { taskId: task.id, phase: "running" },
      }))
      setSpoken(
        task.start === null
          ? `Focus started on ${task.title}, now set for ${span(start, task.minutes)}`
          : `Focus started on ${task.title}`,
      )
    },
    pause: () => {
      change((current) => ({
        ...current,
        timer: current.timer && { ...current.timer, phase: "paused" },
      }))
      setSpoken("Focus paused")
    },
    stop: () => {
      change((current) => ({ ...current, timer: null }))
      setSpoken("Focus stopped. The time stays on the task")
    },
    /** Gives a task another quarter hour and goes on with it, when the day has room. */
    extend: (task: Task) => {
      const start = task.start ?? DAY_START
      const minutes = task.minutes + STEP
      const clash = clashOf(tasks, start, minutes, task.id)
      if (clash !== undefined || start + minutes > DAY_END) {
        notify(`No room for more time: ${clash?.title ?? "midnight"} comes right after`)
        return
      }
      change((current) => ({
        ...patch(current, task.id, { minutes }),
        timer: { taskId: task.id, phase: "running" },
      }))
      setSpoken("15 minutes added")
    },
  }
}

export type Tide = ReturnType<typeof useTide>

export const progressOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))
export const remainingOf = (task: Task) => task.minutes * 60 - task.focused
