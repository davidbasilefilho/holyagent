import { Toast } from "@base-ui/react/toast"
import { useEffect, useReducer, useRef, useState } from "react"

import { dayReducer, FIRST_DAY, slotForNow, type TaskDraft } from "./day"
import {
  byStart,
  clampStart,
  clashOf,
  clock,
  firstFree,
  isScheduled,
  leftOf,
  length,
  type ScheduledTask,
  span,
  type Task,
} from "./model"
import { prefersCalm, type Settle, useDrag, visible } from "./use-drag"

/** The messages every vision shows: a refused slot, a removed task, a timer that ran out. */
export const toasts = Toast.createToastManager()

export interface PlannerOptions {
  /** The time of day under a point, in minutes, or null when the point is not over the timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** How a dropped task moves into place, or null when the vision does that itself. */
  readonly settle: Settle | null
  /** Called when a task starts to move, so that a narrow layout can show the timeline. */
  readonly onReach?: () => void
}

/** A slot a task would take if it were put down now, by a drag or by the placing controls. */
export interface Preview {
  readonly task: Task
  readonly start: number
  readonly minutes: number
  readonly clash: ScheduledTask | undefined
}

/** The task dialog. It keeps its content while it closes, so `open` is apart from the rest. */
export interface TaskDialogState {
  readonly open: boolean
  /** The task to edit, or null to add one. */
  readonly taskId: string | null
  /** Counts the times it opened, so each time starts with fresh fields. */
  readonly count: number
}

export const clashText = (clash: ScheduledTask) => `Taken by ${clash.title}, ${span(clash)}`

/** Focuses the first of `selectors` that is on screen, once the layout has settled. */
export const focusSoon = (...selectors: ReadonlyArray<string>) => {
  window.setTimeout(() => {
    for (const selector of selectors) {
      const target = visible(selector)
      if (target === undefined) continue
      target.focus({ preventScroll: true })
      target.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: prefersCalm() ? "auto" : "smooth",
      })
      return
    }
  }, 40)
}

const itemSelector = (id: string) => `[data-focus="${CSS.escape(id)}"]`

let made = 0

/** The whole day of a vision: its tasks, clock and timer, and every way to change them. */
export const usePlanner = ({ locate, settle, onReach }: PlannerOptions) => {
  const [state, dispatch] = useReducer(dayReducer, FIRST_DAY)
  const [placing, setPlacing] = useState<{
    readonly taskId: string
    readonly start: number
  } | null>(null)
  const [dialog, setDialog] = useState<TaskDialogState>({ open: false, taskId: null, count: 0 })
  const [announcement, setAnnouncement] = useState("")

  const { tasks, fast, finished } = state
  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)

  useEffect(() => {
    let last = performance.now()
    const step = () => {
      const at = performance.now()
      dispatch({ type: "tick", seconds: ((at - last) / 1000) * (fast ? 60 : 1) })
      last = at
    }
    const interval = window.setInterval(step, fast ? 250 : 1000)
    return () => window.clearInterval(interval)
  }, [fast])

  const finishedTitle = find(finished?.taskId)?.title
  const told = useRef(0)
  useEffect(() => {
    if (finished === null || finished.count === told.current) return
    told.current = finished.count
    toasts.add({
      title: "Planned time used",
      description: `${finishedTitle ?? "The task"} had all of its planned time. Mark it done, or edit it to give it more.`,
    })
  }, [finished, finishedTitle])

  const placingStart = placing?.start
  useEffect(() => {
    if (placingStart === undefined) return
    visible("[data-preview]")?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: prefersCalm() ? "auto" : "smooth",
    })
  }, [placingStart])

  const schedule = (task: Task, start: number | null): boolean => {
    if (start === null) {
      dispatch({ type: "schedule", id: task.id, start })
      if (task.start !== null) setAnnouncement(`${task.title} is waiting again`)
      return true
    }
    const clash = clashOf(tasks, task.id, start, task.minutes)
    if (clash !== undefined) {
      toasts.add({ id: "taken", title: "That slot is taken", description: `${clashText(clash)}.` })
      return false
    }
    dispatch({ type: "schedule", id: task.id, start })
    setAnnouncement(`${task.title} is set for ${span({ start, minutes: task.minutes })}`)
    return true
  }

  const { drag, ghost, begin } = useDrag({
    locate,
    settle,
    onStart: () => {
      setPlacing(null)
      onReach?.()
    },
    onDrop: (task, hover) => {
      if (hover.start !== null) schedule(task, hover.start)
      else if (hover.shelf && task.start !== null) schedule(task, null)
    },
  })

  const add = (draft: TaskDraft) => {
    made += 1
    const id = `new-${made}`
    dispatch({ type: "add", id, draft })
    setAnnouncement(`${draft.title} added`)
    return id
  }

  const remove = (task: Task) => {
    const index = tasks.indexOf(task)
    const list = isScheduled(task) ? byStart(tasks) : tasks.filter((item) => item.start === null)
    const at = list.findIndex((item) => item.id === task.id)
    const next = list[at + 1] ?? list[at - 1]
    dispatch({ type: "remove", id: task.id })
    if (placing?.taskId === task.id) setPlacing(null)
    focusSoon(next === undefined ? "[data-new-task]" : itemSelector(next.id), "[data-new-task]")
    const toast = toasts.add({
      title: "Task removed",
      description: task.title,
      actionProps: {
        children: "Undo",
        onClick: () => {
          dispatch({ type: "restore", task, index })
          toasts.close(toast)
          focusSoon(itemSelector(task.id))
        },
      },
    })
  }

  const startFocus = (task: Task) => {
    if (task.start === null) {
      const slot = slotForNow(state, task)
      if (slot !== null) setAnnouncement(`Timer started, ${task.title} is set for ${clock(slot)}`)
    } else setAnnouncement(`Timer started, ${length(leftOf(task) / 60)} left`)
    dispatch({ type: "start", id: task.id })
  }

  const stopPlacing = (id: string) => {
    setPlacing(null)
    focusSoon(itemSelector(id))
  }

  const beginPlacing = (task: Task) => {
    const from = task.start ?? Math.floor(state.now / 60)
    const start =
      task.start ?? firstFree(tasks, task.id, task.minutes, from) ?? clampStart(from, task.minutes)
    dispatch({ type: "select", id: task.id })
    onReach?.()
    setPlacing({ taskId: task.id, start })
    focusSoon("[data-placing] input")
  }

  const placingTask = find(placing?.taskId)
  const dragTask = find(drag?.taskId)
  const slot =
    drag?.start !== null && drag?.start !== undefined && dragTask !== undefined
      ? { task: dragTask, start: drag.start }
      : placing !== null && placingTask !== undefined
        ? { task: placingTask, start: placing.start }
        : null
  const preview: Preview | null =
    slot === null
      ? null
      : {
          ...slot,
          minutes: slot.task.minutes,
          clash: clashOf(tasks, slot.task.id, slot.start, slot.task.minutes),
        }

  const scheduled = byStart(tasks)
  const waiting = tasks.filter((task) => task.start === null)
  const planned = scheduled.reduce((sum, task) => sum + task.minutes, 0)
  const focused = tasks.reduce((sum, task) => sum + task.focused, 0) / 60
  const minute = state.now / 60

  return {
    ...state,
    /** The time of day in minutes, with its fraction. */
    minute,
    scheduled,
    waiting,
    selected: find(state.selectedId),
    /** The task the timer is on, paused or not. */
    running: find(state.focus?.taskId),
    paused: state.focus?.paused === true,
    next: scheduled.find((task) => !task.done && task.start > minute),
    totals: {
      planned,
      focused,
      done: tasks.filter((task) => task.done).length,
      count: tasks.length,
      /** The share of today's plan that has been focused, from 0 to 1. */
      share: planned === 0 ? 0 : Math.min(1, focused / planned),
    },
    find,
    select: (id: string | null) => dispatch({ type: "select", id }),
    add,
    edit: (id: string, draft: TaskDraft) => {
      dispatch({ type: "edit", id, draft })
      setAnnouncement(`${draft.title} saved`)
    },
    remove,
    schedule,
    setDone: (task: Task, done: boolean) => {
      dispatch({ type: "done", id: task.id, done })
      setAnnouncement(done ? `${task.title} is done` : `${task.title} is open again`)
    },
    startFocus,
    pauseFocus: () => {
      dispatch({ type: "pause" })
      setAnnouncement("Timer paused")
    },
    stopFocus: () => {
      dispatch({ type: "stop" })
      setAnnouncement("Timer stopped, the focused time is kept")
    },
    setFast: (value: boolean) => dispatch({ type: "fast", fast: value }),
    announcement,
    say: setAnnouncement,

    preview,
    drag: drag === null || dragTask === undefined ? null : { ...drag, task: dragTask },
    ghost,
    /** What makes an element draggable: spread it on the element that shows the task. */
    dragProps: (task: Task) => ({
      "data-item": task.id,
      "data-dragging": drag?.taskId === task.id ? "" : undefined,
      onPointerDown: (event: Parameters<typeof begin>[1]) => begin(task, event),
    }),

    placing:
      placing !== null && placingTask !== undefined ? { ...placing, task: placingTask } : null,
    beginPlacing,
    movePlacing: (start: number) =>
      setPlacing((current) => (current === null ? null : { ...current, start })),
    cancelPlacing: () => {
      if (placing !== null) stopPlacing(placing.taskId)
    },
    confirmPlacing: () => {
      if (placing === null || placingTask === undefined) return
      if (schedule(placingTask, placing.start)) stopPlacing(placing.taskId)
    },

    dialog,
    openAdd: () => setDialog(({ count }) => ({ open: true, taskId: null, count: count + 1 })),
    openEdit: (task: Task) =>
      setDialog(({ count }) => ({ open: true, taskId: task.id, count: count + 1 })),
    closeDialog: () => setDialog((current) => ({ ...current, open: false })),
  }
}

export type Planner = ReturnType<typeof usePlanner>
