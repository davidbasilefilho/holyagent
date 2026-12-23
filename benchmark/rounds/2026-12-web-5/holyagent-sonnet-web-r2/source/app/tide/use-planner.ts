"use client"

import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useRef, useState } from "react"

import { SLOT, type Task } from "./data"
import { agendaOf, blockerAt, type Draft, fits, INITIAL, reduce, waitingOf } from "./planner"
import { clock, countdown, length, span } from "./time"

const TICK_MS = 1000
const FAST_TICK_MS = 250
const FAST_RATE = 60

/** Moves keyboard focus to the element that stands for a task, once it has rendered. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const shown = [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)].find(
        (element) => element.checkVisibility({ visibilityProperty: true }),
      )
      shown?.focus({ preventScroll: false })
    }),
  )
}

/** Gives focus back to a task when the control that was pressed went away with the change. */
const keepFocus = (id: string) => {
  window.setTimeout(() => {
    if (document.activeElement === document.body) focusTask(id)
  }, 350)
}

/** The state of the plan with the actions a vision offers on it. Each vision draws it its own way. */
export function usePlanner() {
  const [state, dispatch] = useReducer(reduce, INITIAL)
  const [message, say] = useState("")
  const toasts = Toast.useToastManager()
  const serial = useRef(0)

  const { tasks, timer, selectedId, now, fast } = state
  const running = timer?.status === "running"
  const rate = running && fast ? FAST_RATE : 1

  useEffect(() => {
    let last = performance.now()
    const id = window.setInterval(
      () => {
        const seconds = Math.round(((performance.now() - last) / 1000) * rate)
        if (seconds <= 0) return
        last += (seconds * 1000) / rate
        dispatch({ type: "tick", seconds })
      },
      rate === 1 ? TICK_MS : FAST_TICK_MS,
    )
    return () => window.clearInterval(id)
  }, [rate])

  const find = (id: string | null) => tasks.find((task) => task.id === id)
  const timed = find(timer?.taskId ?? null)
  const selected = find(selectedId)

  const finishedTitle = timer?.status === "finished" ? timed?.title : undefined
  const { add: addToast } = toasts
  useEffect(() => {
    if (finishedTitle === undefined) return
    addToast({ id: "finished", title: `Time is up on “${finishedTitle}”`, timeout: 8000 })
  }, [finishedTitle, addToast])

  /** Tells what happened, with a way back when there is one. */
  const notify = (title: string, undo?: () => void) =>
    toasts.add({
      id: "notice",
      title,
      timeout: 6000,
      actionProps:
        undo === undefined
          ? undefined
          : {
              children: "Undo",
              onClick: () => {
                undo()
                toasts.close("notice")
              },
            },
    })

  const change = (id: string, next: Partial<Task>) => dispatch({ type: "change", id, change: next })
  const restore = (task: Task) => () => {
    dispatch({ type: "restore", task })
    focusTask(task.id)
  }

  const agenda = agendaOf(tasks)

  return {
    tasks,
    timer,
    now,
    fast,
    running,
    message,
    selected,
    agenda,
    waiting: waitingOf(tasks),
    /** The task the timer is on, else the selected one: what a focus panel shows. */
    focusTask: timed ?? selected,
    minute: Math.floor(now / 60),
    totals: {
      planned: agenda.reduce((sum, task) => sum + task.duration, 0),
      focused: Math.floor(agenda.reduce((sum, task) => sum + task.focused, 0) / 60),
      done: agenda.filter((task) => task.done).length,
      count: agenda.length,
    },

    say,
    notify,
    select: (id: string | null) => dispatch({ type: "select", id }),
    setFast: (on: boolean) => dispatch({ type: "fast", on }),

    add: (draft: Draft) => {
      serial.current += 1
      const id = `new-${serial.current}`
      dispatch({ type: "add", task: { ...draft, id, done: false, focused: 0 } })
      notify(
        draft.start === null
          ? `Added “${draft.title}”`
          : `Added “${draft.title}” at ${clock(draft.start)}`,
      )
      return id
    },
    edit: (task: Task, draft: Draft) => {
      change(task.id, draft)
      notify(`Saved “${draft.title}”`)
    },
    remove: (task: Task) => {
      const list = task.start === null ? waitingOf(tasks) : agenda
      const index = list.findIndex(({ id }) => id === task.id)
      const neighbour = list[index + 1] ?? list[index - 1]
      dispatch({ type: "remove", id: task.id })
      // The control that removed the task goes with it, so focus moves to the task beside it.
      if (neighbour !== undefined) focusTask(neighbour.id)
      notify(`Removed “${task.title}”`, restore(task))
    },
    toggleDone: (task: Task) => {
      change(task.id, { done: !task.done })
      notify(task.done ? `“${task.title}” is open again` : `Done: “${task.title}”`, () =>
        change(task.id, { done: task.done }),
      )
    },
    place: (task: Task, start: number) => {
      change(task.id, { start })
      dispatch({ type: "select", id: task.id })
      say(`${task.title} is on ${span(start, task.duration)}`)
    },
    unschedule: (task: Task) => {
      change(task.id, { start: null })
      focusTask(task.id)
      notify(`“${task.title}” is waiting again`, restore(task))
    },
    /** Gives a task another quarter of an hour, when the next one is free. */
    extend: (task: Task) => {
      const duration = task.duration + SLOT
      if (task.start !== null && !fits(tasks, task.id, task.start, duration)) {
        const next = blockerAt(tasks, task.id, task.start, duration)
        notify(next === undefined ? "The day ends here" : `No room: “${next.title}” comes next`)
        return
      }
      change(task.id, { duration })
      say(`${task.title} now takes ${length(duration)}`)
    },

    focus: (task: Task) => {
      dispatch({ type: "focus", id: task.id })
      keepFocus(task.id)
      say(
        `Focus started on ${task.title}, ${countdown(task.duration * 60 - task.focused)} remaining`,
      )
    },
    pause: () => {
      dispatch({ type: "pause" })
      say("Timer paused")
    },
    resume: () => {
      dispatch({ type: "resume" })
      say("Timer running")
    },
    stop: () => {
      dispatch({ type: "stop" })
      if (timed !== undefined)
        say(`Timer stopped, ${length(timed.focused / 60)} focused on ${timed.title}`)
    },
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** What the one main button of a focus panel does now: start, pause, resume or finish. */
export const mainControl = (planner: Planner) => {
  const task = planner.focusTask
  const status = planner.timer?.status
  if (task === undefined)
    return { kind: "start", label: "Start focus", disabled: true, run: () => undefined } as const
  if (status === "running")
    return { kind: "pause", label: "Pause", disabled: false, run: planner.pause } as const
  if (status === "paused")
    return { kind: "start", label: "Resume", disabled: false, run: planner.resume } as const
  if (status === "finished" || task.done)
    return {
      kind: "done",
      label: task.done ? "Reopen task" : "Mark done",
      disabled: false,
      run: () => planner.toggleDone(task),
    } as const
  return {
    kind: "start",
    label: "Start focus",
    disabled: false,
    run: () => planner.focus(task),
  } as const
}

/** Seconds of the plan of a task that are left. */
export const remaining = (task: Task | undefined) =>
  task === undefined ? 0 : task.duration * 60 - task.focused

/** How much of the plan of a task has been focused, from 0 to 1. */
export const progress = (task: Task | undefined) =>
  task === undefined ? 0 : Math.min(1, task.focused / (task.duration * 60))
