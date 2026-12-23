"use client"

import { useEffect, useEffectEvent, useReducer, useState } from "react"

import type { Task } from "./data"
import { useNotify } from "./notices"
import {
  FIRST_STATE,
  focusTaskOf,
  nextFree,
  type PlanAction,
  reducePlan,
  scheduledOf,
  type TaskDraft,
  todayRecord,
  waitingOf,
  weekOf,
} from "./plan"
import { spokenSpan } from "./time"

/** The pace that lets a minute of the day pass each second, to watch the timer cross the timeline. */
export const FAST_PACE = 60

let created = 0

/** Drives the clock: once a second, or ten times a second while the day is fast-forwarded. */
const useClock = (pace: number, dispatch: (action: PlanAction) => void) => {
  useEffect(() => {
    let last = performance.now()
    const id = setInterval(
      () => {
        const now = performance.now()
        dispatch({ type: "tick", seconds: ((now - last) / 1000) * pace })
        last = now
      },
      pace === 1 ? 1000 : 100,
    )
    return () => clearInterval(id)
  }, [pace, dispatch])
}

/** Everything a vision needs to run a day: the plan, the timer, the selection and the editor. */
export const usePlanner = () => {
  const notify = useNotify()
  const [state, dispatch] = useReducer(reducePlan, FIRST_STATE)
  const [selectedId, select] = useState<string | null>(null)
  const [editor, setEditor] = useState<{
    readonly open: boolean
    readonly key: number
    readonly task: Task | null
  }>({ open: false, key: 0, task: null })

  const running = state.active?.running === true
  const pace = running ? state.pace : 1
  useClock(pace, dispatch)

  const { tasks } = state
  const today = todayRecord(tasks)

  // The timer keeps counting past the plan, so the end of the planned time is said once.
  const inFocus = running ? tasks.find((task) => task.id === state.active?.taskId) : undefined
  const timeUp = inFocus !== undefined && inFocus.focusedSec >= inFocus.minutes * 60
  const sayTimeUp = useEffectEvent(() => {
    if (inFocus) notify(`Time is up on ${inFocus.title}. The timer runs on until you stop it.`)
  })
  useEffect(() => {
    if (timeUp) sayTimeUp()
  }, [timeUp])

  return {
    ...state,
    running,
    /** How long a move that keeps step with the clock lasts: the time to the next tick. */
    tickMs: pace === 1 ? 1000 : 100,
    nowMin: state.nowSec / 60,
    selectedId,
    select,
    scheduled: scheduledOf(tasks),
    waiting: waitingOf(tasks),
    focusTask: focusTaskOf(state, selectedId),
    today,
    week: weekOf(tasks),
    editor,
    openEditor: (task: Task | null) => setEditor(({ key }) => ({ open: true, key: key + 1, task })),
    closeEditor: () => setEditor((current) => ({ ...current, open: false })),
    /** Saves the editor's draft: a new task, or changes to the one it was opened on. */
    save: (task: Task | null, draft: TaskDraft) => {
      if (task) {
        dispatch({ type: "edit", id: task.id, draft })
        notify(`Saved ${draft.title}`)
        return task.id
      }
      created += 1
      const id = `task-${created}`
      dispatch({ type: "add", id, draft })
      notify(
        draft.start === null
          ? `Added ${draft.title}`
          : `Added ${draft.title}, ${spokenSpan(draft.start, draft.minutes)}`,
      )
      return id
    },
    schedule: (task: Task, start: number) => {
      dispatch({ type: "schedule", id: task.id, start })
      notify(`${task.title} is on for ${spokenSpan(start, task.minutes)}`)
    },
    /** Puts a waiting task in the first free slot from now on. */
    scheduleNext: (task: Task) => {
      const from = Math.ceil(state.nowSec / 60 / 15) * 15
      const start = nextFree(tasks, task.id, task.minutes, from)
      if (start === null) {
        notify(`No free slot of ${task.minutes} minutes is left today`)
        return
      }
      dispatch({ type: "schedule", id: task.id, start })
      notify(`${task.title} is on for ${spokenSpan(start, task.minutes)}`)
    },
    unschedule: (task: Task) => {
      const { start } = task
      dispatch({ type: "schedule", id: task.id, start: null })
      notify(`${task.title} is waiting again`, () =>
        dispatch({ type: "schedule", id: task.id, start }),
      )
    },
    complete: (task: Task, done: boolean) => {
      dispatch({ type: "complete", id: task.id, done })
      notify(done ? `Done: ${task.title}` : `Reopened ${task.title}`)
    },
    remove: (task: Task) => {
      const index = tasks.indexOf(task)
      dispatch({ type: "remove", id: task.id })
      if (selectedId === task.id) select(null)
      notify(`Removed ${task.title}`, () => dispatch({ type: "restore", task, index }))
    },
    start: (task: Task) => {
      dispatch({ type: "start", id: task.id })
      select(task.id)
      notify(`Focusing on ${task.title}`)
    },
    /** Says why something could not be done. */
    refuse: (reason: string) => notify(reason),
    pause: () => dispatch({ type: "pause" }),
    stop: () => dispatch({ type: "stop" }),
    setPace: (next: number) => dispatch({ type: "pace", pace: next }),
  }
}

export type Planner = ReturnType<typeof usePlanner>
