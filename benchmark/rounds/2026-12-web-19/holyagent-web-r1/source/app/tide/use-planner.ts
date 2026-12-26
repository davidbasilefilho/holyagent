"use client"

import { useEffect, useReducer } from "react"

import { exampleTasks } from "./example"
import {
  type Category,
  clampStart,
  clashAt,
  clock,
  currentTask,
  firstFree,
  spokenSpan,
  STEP,
  type Task,
} from "./model"
import { minuteOfDay } from "./time"

/** The focus session. `since` is when the running stretch began, or null while it is paused. */
interface Session {
  readonly taskId: string
  readonly since: number | null
}

interface Notice {
  readonly key: number
  readonly text: string
  /** The task a removal can bring back, with the place it had in the list. */
  readonly undo?: { readonly task: Task; readonly index: number }
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly session: Session | null
  readonly selectedId: string | null
  /** The task being placed without a pointer, and where it would land. */
  readonly placing: { readonly taskId: string; readonly start: number } | null
  readonly notice: Notice | null
}

/** What the add and edit form collects. */
export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

/** Moves the time of the running stretch into its task, and starts a new stretch at `at`. */
const bank = (state: State, at: number): State => {
  const { session } = state
  if (session === null || session.since === null) return state
  const spent = (at - session.since) / 1000
  return {
    ...state,
    session: { ...session, since: at },
    tasks: state.tasks.map((task) =>
      task.id === session.taskId ? { ...task, focused: task.focused + spent } : task,
    ),
  }
}

const merge = (state: State, next: Partial<State> | ((state: State) => Partial<State>)): State => ({
  ...state,
  ...(typeof next === "function" ? next(state) : next),
})

const begin = (now: number): State => {
  const tasks = exampleTasks(minuteOfDay(now))
  return {
    tasks,
    session: null,
    selectedId: currentTask(tasks, minuteOfDay(now))?.id ?? null,
    placing: null,
    notice: null,
  }
}

/**
 * Moves the keyboard focus to the first visible match once the change that is under way has been
 * drawn. A control that takes itself away hands the focus on this way.
 */
export const focusSoon = (...selectors: ReadonlyArray<string>) => {
  setTimeout(() => {
    for (const selector of selectors)
      for (const element of document.querySelectorAll<HTMLElement | SVGElement>(selector))
        if (element.checkVisibility({ visibilityProperty: true })) {
          element.focus({ preventScroll: selector.includes("data-timer") })
          return
        }
  }, 60)
}

let count = 0
const nextKey = () => {
  count += 1
  return count
}

const editTask = (state: State, id: string, change: Partial<Task>) => ({
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
})

/** The state of the day with everything that can be done to it. Each vision holds one. */
export const usePlanner = () => {
  const [state, set] = useReducer(merge, undefined, () => begin(Date.now()))
  const { tasks, session, selectedId, placing, notice } = state

  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id)
  const sessionTask = find(session?.taskId)
  const running = session !== null && session.since !== null

  const say = (text: string, undo?: Notice["undo"]) =>
    set({ notice: { key: nextKey(), text, ...(undo === undefined ? {} : { undo }) } })

  /** Seconds of focus on a task at a moment, the running stretch included. */
  const focusedAt = (task: Task, now: number) =>
    task.focused +
    (session?.taskId === task.id && session.since !== null
      ? Math.max(0, (now - session.since) / 1000)
      : 0)

  const select = (id: string | null) => set({ selectedId: id })

  const schedule = (id: string, start: number) => {
    const task = find(id)
    if (task === undefined) return false
    const place = clampStart(start, task.minutes)
    const clash = clashAt(tasks, id, place, task.minutes)
    if (clash !== undefined) {
      say(`${task.title} was not placed: it would overlap ${clash.title}`)
      return false
    }
    set((now) => ({ ...editTask(now, id, { start: place }), selectedId: id, placing: null }))
    say(`${task.title} is set for ${spokenSpan(place, task.minutes)}`)
    return true
  }

  const unschedule = (id: string) => {
    const task = find(id)
    if (task === undefined || task.start === null) return
    set((now) => ({ ...editTask(now, id, { start: null }), placing: null }))
    say(`${task.title} is waiting again`)
  }

  const start = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    const now = Date.now()
    const minute = minuteOfDay(now)
    const here = Math.floor(minute / STEP) * STEP
    const place =
      task.start ??
      (here >= clampStart(here, task.minutes) &&
      clampStart(here, task.minutes) === here &&
      clashAt(tasks, id, here, task.minutes) === undefined
        ? here
        : firstFree(tasks, id, task.minutes, minute))
    set((before) => ({
      ...editTask(bank(before, now), id, { done: false, start: place ?? null }),
      session: { taskId: id, since: now },
      selectedId: id,
      placing: null,
    }))
    say(
      task.start === null && place !== undefined
        ? `Focus started on ${task.title}, set for ${clock(place)}`
        : `Focus started on ${task.title}`,
    )
  }

  const pause = () => {
    const now = Date.now()
    set((before) => {
      const banked = bank(before, now)
      return {
        tasks: banked.tasks,
        session: banked.session === null ? null : { ...banked.session, since: null },
      }
    })
    if (sessionTask !== undefined) say(`Paused ${sessionTask.title}`)
  }

  const stop = () => {
    const now = Date.now()
    set((before) => ({ tasks: bank(before, now).tasks, session: null }))
    if (sessionTask !== undefined)
      say(
        `Stopped ${sessionTask.title} with ${Math.floor(focusedAt(sessionTask, now) / 60)} of ${sessionTask.minutes} minutes focused`,
      )
    focusSoon("[data-timer]")
  }

  const toggleDone = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    const now = Date.now()
    set((before) => {
      const ends = !task.done && before.session?.taskId === id
      return {
        ...editTask(ends ? bank(before, now) : before, id, { done: !task.done }),
        ...(ends ? { session: null } : {}),
        ...(before.placing?.taskId === id ? { placing: null } : {}),
      }
    })
    say(task.done ? `${task.title} is open again` : `${task.title} is done`)
  }

  const remove = (id: string) => {
    const task = find(id)
    if (task === undefined) return
    const now = Date.now()
    set((before) => {
      const ends = before.session?.taskId === id
      const banked = ends ? bank(before, now) : before
      const index = banked.tasks.findIndex((other) => other.id === id)
      const removed = banked.tasks[index] ?? task
      const rest = banked.tasks.filter((other) => other.id !== id)
      return {
        tasks: rest,
        session: ends ? null : before.session,
        selectedId: before.selectedId === id ? null : before.selectedId,
        placing: before.placing?.taskId === id ? null : before.placing,
        notice: { key: nextKey(), text: `Removed ${task.title}`, undo: { task: removed, index } },
      }
    })
    focusSoon("[data-undo]", "[data-add]")
  }

  const undoRemove = () => {
    if (notice?.undo === undefined) return
    const { task, index } = notice.undo
    const taken =
      task.start !== null && clashAt(tasks, task.id, task.start, task.minutes) !== undefined
    const back = taken ? { ...task, start: null } : task
    set({
      tasks: [...tasks.slice(0, index), back, ...tasks.slice(index)],
      selectedId: task.id,
      notice: { key: nextKey(), text: `${task.title} is back` },
    })
    focusSoon(`[data-task="${task.id}"]`, `[data-waiting="${task.id}"]`, "[data-add]")
  }

  const add = (draft: Draft) => {
    const id = `new-${nextKey()}`
    set((before) => ({
      tasks: [...before.tasks, { ...draft, id, done: false, focused: 0 }],
      selectedId: id,
    }))
    say(
      draft.start === null
        ? `Added ${draft.title}`
        : `Added ${draft.title} at ${clock(draft.start)}`,
    )
    return id
  }

  const update = (id: string, draft: Partial<Draft>) => {
    set((before) => editTask(before, id, draft))
    say(`Saved ${draft.title ?? find(id)?.title ?? "the task"}`)
  }

  const beginPlacing = (id: string) => {
    const task = find(id)
    if (task === undefined) return false
    const at = task.start ?? firstFree(tasks, id, task.minutes, minuteOfDay(Date.now()))
    if (at === undefined) {
      say(`There is no free ${task.minutes} minutes left for ${task.title}`)
      return false
    }
    set({ placing: { taskId: id, start: at }, selectedId: id })
    focusSoon("[data-placer]")
    return true
  }

  const movePlacing = (wanted: number) =>
    set((before) => {
      const task = before.tasks.find((other) => other.id === before.placing?.taskId)
      if (task === undefined) return {}
      return { placing: { taskId: task.id, start: clampStart(wanted, task.minutes) } }
    })

  const focusOn = (id: string) =>
    focusSoon(`[data-task="${id}"]`, `[data-waiting="${id}"]`, "[data-add]")

  const confirmPlacing = () => {
    if (placing === null) return
    if (schedule(placing.taskId, placing.start)) focusOn(placing.taskId)
  }

  const cancelPlacing = () => {
    if (placing === null) return
    set({ placing: null })
    focusOn(placing.taskId)
  }

  const sinceOf = session?.since ?? null
  const left = sessionTask === undefined ? 0 : sessionTask.minutes * 60 - sessionTask.focused
  const runningTitle = sessionTask?.title ?? ""

  // Says when the planned time of the running task is used up.
  useEffect(() => {
    if (sinceOf === null || left <= 0) return
    const timer = setTimeout(
      () =>
        set({
          notice: { key: nextKey(), text: `The time planned for ${runningTitle} is used up` },
        }),
      sinceOf + left * 1000 - Date.now(),
    )
    return () => clearTimeout(timer)
  }, [sinceOf, left, runningTitle])

  return {
    tasks,
    session,
    sessionTask,
    running,
    selectedId,
    selected: find(selectedId),
    placing,
    placingTask: find(placing?.taskId),
    notice,
    find,
    focusedAt,
    say,
    select,
    schedule,
    unschedule,
    start,
    pause,
    stop,
    toggleDone,
    remove,
    undoRemove,
    add,
    update,
    beginPlacing,
    movePlacing,
    confirmPlacing,
    cancelPlacing,
    focusOn,
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** The task the timer is for: the one in session, else the selected one, else the current one. */
export const timerTask = (planner: Planner, minute: number) =>
  planner.sessionTask ?? planner.selected ?? currentTask(planner.tasks, minute)

/** What the timer shows for a task at a moment. */
export const readingOf = (planner: Planner, task: Task, now: number) => {
  const planned = task.minutes * 60
  const focused = planner.focusedAt(task, now)
  const left = planned - Math.floor(focused)
  return {
    focused,
    left: Math.max(0, left),
    over: Math.max(0, -left),
    share: Math.min(1, focused / planned),
    state:
      planner.session?.taskId !== task.id
        ? ("idle" as const)
        : planner.running
          ? ("running" as const)
          : ("paused" as const),
  }
}
