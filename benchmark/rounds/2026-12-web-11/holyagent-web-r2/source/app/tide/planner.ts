"use client"

import { useEffect, useReducer, useState, useSyncExternalStore } from "react"

import { liveOpening, type Opening, STATIC_OPENING, STEP, type Task } from "./data"
import {
  blockedText,
  blockerOf,
  clampStart,
  type Draft,
  firstFree,
  nextFree,
  openingState,
  reduce,
} from "./store"
import { clock, spokenSpan } from "./time"

const nothing = () => () => undefined

/** The day to open: the real one in the browser, and a fixed one in the static export. */
export const useOpening = () => {
  const opening = useSyncExternalStore<Opening>(nothing, liveOpening, () => STATIC_OPENING)
  return { opening, live: opening !== STATIC_OPENING }
}

/** Moves the keyboard focus once the page has drawn the change that needs it. */
export const focusSoon = (selector: string) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus()),
  )
}

export const taskSelector = (id: string) => `[data-task="${id}"]`

/** What the task dialog is open on. It keeps its content while it fades out. */
export interface Editor {
  readonly open: boolean
  readonly key: number
  readonly task: Task | null
  readonly start: number | null
}

/** A task being placed with the keyboard or with buttons, before it is set down. */
export interface Placing {
  readonly id: string
  readonly start: number
}

/**
 * Everything a vision needs: the day's state with a running clock, the changes it can ask for, the
 * task dialog and the placing mode that stands in for dragging. A `strict` planner lets a placed
 * task pass over a taken slot and says who holds it; otherwise taken slots are stepped over.
 */
export const usePlanner = (opening: Opening, strict = false) => {
  const [state, dispatch] = useReducer(reduce, opening, openingState)
  const [editor, setEditor] = useState<Editor>({ open: false, key: 0, task: null, start: null })
  const [placing, setPlacing] = useState<Placing | null>(null)

  useEffect(() => {
    let last = performance.now()
    const timer = setInterval(() => {
      const seconds = Math.floor(((performance.now() - last) / 1000) * opening.speed)
      if (seconds < 1) return
      last += (seconds / opening.speed) * 1000
      dispatch({ type: "tick", seconds })
    }, 200)
    return () => clearInterval(timer)
  }, [opening.speed])

  const find = (id: string | null) => state.tasks.find((task) => task.id === id)
  const timerTask = find(state.timerId)
  const selected = find(state.selectedId)
  const scheduled = state.tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const upNext = scheduled.find(
    (task) => !task.done && task.start + task.minutes > state.now / 60 && task.id !== state.timerId,
  )
  const placingTask = find(placing?.id ?? null)
  const placingBlocker =
    placing !== null && placingTask !== undefined
      ? blockerOf(state.tasks, placing.id, placing.start, placingTask.minutes)
      : undefined

  const place = (id: string, start: number) => dispatch({ type: "place", id, start })
  const say = (text: string) => dispatch({ type: "say", text })

  /** The next start for a task one step earlier or later, over any slot that is taken. */
  const stepped = (task: Task, from: number, direction: 1 | -1) =>
    strict
      ? clampStart(from + direction * STEP, task.minutes)
      : nextFree(state.tasks, task.id, from + direction * STEP, task.minutes, direction)

  return {
    ...state,
    date: opening.date,
    speed: opening.speed,
    strict,
    selected,
    timerTask,
    /** The task the focus panel is about: the one on the timer, else the selected or next one. */
    focusTask: timerTask ?? selected ?? upNext,
    /** The first open task that is on now or still to come, besides the one on the timer. */
    upNext,
    scheduled,
    waiting: state.tasks.filter((task) => task.start === null),

    select: (id: string | null) => dispatch({ type: "select", id }),
    add: (draft: Draft) => dispatch({ type: "add", draft }),
    edit: (id: string, draft: Draft) => dispatch({ type: "edit", id, draft }),
    toggle: (id: string) => dispatch({ type: "toggle", id }),
    remove: (id: string) => {
      dispatch({ type: "remove", id })
      if (placing?.id === id) setPlacing(null)
      focusSoon("[data-focus-home]")
    },
    undo: () => {
      dispatch({ type: "undo" })
      const missing = state.undoTasks?.find((task) => find(task.id) === undefined)
      if (missing !== undefined) focusSoon(taskSelector(missing.id))
    },
    place,
    unplace: (id: string) => {
      dispatch({ type: "unplace", id })
      focusSoon(taskSelector(id))
    },
    start: (id: string) => dispatch({ type: "start", id }),
    pause: () => dispatch({ type: "pause" }),
    stop: () => {
      dispatch({ type: "stop" })
      focusSoon("[data-focus-start]")
    },
    say,
    notify: (text: string) => dispatch({ type: "notify", text }),
    dismiss: () => dispatch({ type: "dismiss" }),
    firstFree: (id: string | null, minutes: number) => firstFree(state, id, minutes),

    /** Moves a scheduled task one step, as the arrow keys do on it. */
    nudge: (task: Task, direction: 1 | -1) => {
      if (task.start === null) return
      const from = task.start + direction * STEP
      const start = nextFree(state.tasks, task.id, from, task.minutes, direction)
      if (start === null) say("No free time further that way.")
      else place(task.id, start)
    },

    editor,
    openNew: (start: number | null = null) =>
      setEditor({ open: true, key: editor.key + 1, task: null, start }),
    openEdit: (task: Task) =>
      setEditor({ open: true, key: editor.key + 1, task, start: task.start }),
    closeEditor: () => setEditor({ ...editor, open: false }),

    placing,
    placingTask,
    placingBlocker,
    beginPlacing: (task: Task) => {
      const start = task.start ?? firstFree(state, task.id, task.minutes)
      if (start === null) {
        dispatch({ type: "notify", text: `No gap in the day is long enough for “${task.title}”` })
        return
      }
      setPlacing({ id: task.id, start })
      dispatch({ type: "select", id: task.id })
      say(`Placing ${task.title} at ${spokenSpan(start, task.minutes)}.`)
    },
    stepPlacing: (direction: 1 | -1) => {
      if (placing === null || placingTask === undefined) return
      const start = stepped(placingTask, placing.start, direction)
      if (start === null) {
        say("No free time further that way.")
        return
      }
      setPlacing({ ...placing, start })
      const blocker = blockerOf(state.tasks, placing.id, start, placingTask.minutes)
      say(
        blocker === undefined
          ? spokenSpan(start, placingTask.minutes)
          : `${clock(start)}. ${blockedText(blocker)}.`,
      )
    },
    movePlacing: (start: number) => {
      if (placing !== null) setPlacing({ ...placing, start })
    },
    confirmPlacing: () => {
      if (placing === null || placingTask === undefined) return
      if (placingBlocker !== undefined) {
        dispatch({ type: "notify", text: blockedText(placingBlocker) })
        return
      }
      place(placing.id, placing.start)
      setPlacing(null)
      focusSoon(taskSelector(placing.id))
    },
    cancelPlacing: () => {
      if (placing === null) return
      setPlacing(null)
      say("Not moved.")
      focusSoon(taskSelector(placing.id))
    },
  }
}

export type Planner = ReturnType<typeof usePlanner>
