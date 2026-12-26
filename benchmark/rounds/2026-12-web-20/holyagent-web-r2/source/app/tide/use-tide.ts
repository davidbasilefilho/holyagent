"use client"

import { useEffect, useState } from "react"

import { type CategoryId, DAY_END, exampleDay, type Session, STEP, type Task } from "./data"
import { blockerAt, nearestFree, nextFree, snap } from "./schedule"
import { length, span, spokenSpan } from "./time"

/** The focus timer: the task it is on, and since when it runs (null while it is paused). */
export interface Timer {
  readonly taskId: string
  readonly since: number | null
  /** The minute of the day the running stretch began at. */
  readonly from: number
  /** Seconds focused before the running stretch, since the timer was started. */
  readonly logged: number
}

/** A task on its way onto the timeline: where it would land, and what stands in its way. */
export interface Placement {
  readonly id: string
  readonly start: number
  readonly blockedBy: string | null
  readonly via: "pointer" | "keys"
}

/** What was just done, in one sentence; a removal can be undone from it. */
export interface Notice {
  readonly id: number
  readonly text: string
  readonly tone: "plain" | "news" | "problem"
  readonly undo: Task | null
}

/** What the form of a task gives back. */
export interface Draft {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
}

export type Editor =
  | { readonly mode: "new" }
  | { readonly mode: "edit"; readonly id: string }
  | null

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly timer: Timer | null
  readonly selected: string | null
  readonly placement: Placement | null
  readonly editor: Editor
  readonly notice: Notice | null
  readonly dayStart: number
  readonly today: Date
}

/**
 * How fast the clock runs: 1, unless the address says `?speed=60`, which lets a minute pass each
 * second so a whole focus session can be watched.
 */
const readSpeed = () => {
  const speed = Number(new URLSearchParams(window.location.search).get("speed"))
  return speed > 0 ? Math.min(speed, 600) : 1
}

let clockOrigin: { readonly at: number; readonly speed: number } | undefined

const currentTime = () => {
  clockOrigin ??= { at: Date.now(), speed: readSpeed() }
  return clockOrigin.at + (Date.now() - clockOrigin.at) * clockOrigin.speed
}

const minuteOf = (time: number, today: Date) => {
  const date = new Date(time)
  if (date.toDateString() !== today.toDateString()) return DAY_END
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

const initialState = (): State => {
  const time = currentTime()
  const today = new Date(time)
  const example = exampleDay(minuteOf(time, today))
  return {
    tasks: example.tasks,
    sessions: example.sessions,
    timer: null,
    selected: example.current,
    placement: null,
    editor: null,
    notice: null,
    dayStart: example.dayStart,
    today,
  }
}

let counter = 0
const nextNumber = () => {
  counter += 1
  return counter
}

const noticeOf = (
  text: string,
  { tone = "plain", undo = null }: Partial<Pick<Notice, "tone" | "undo">> = {},
): Notice => ({ id: nextNumber(), text, tone, undo })

const change = (state: State, id: string, patch: Partial<Task>): State => ({
  ...state,
  tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)),
})

/** The state with a task put down at its place, or as it was when the place is taken. */
const land = (before: State, target: Placement | null): State => {
  const task = before.tasks.find((candidate) => candidate.id === target?.id)
  if (target === null || task === undefined) return before
  const blocker = before.tasks.find((candidate) => candidate.id === target.blockedBy)
  if (blocker !== undefined && blocker.start !== null) {
    const taken = `${blocker.title} is there from ${spokenSpan(blocker.start, blocker.minutes)}`
    return {
      ...before,
      placement: target.via === "keys" ? target : null,
      notice: noticeOf(`${taken}, so ${task.title} does not fit`, { tone: "problem" }),
    }
  }
  return {
    ...change(before, task.id, { start: target.start }),
    selected: task.id,
    placement: null,
    notice: noticeOf(`${task.title} is set for ${span(target.start, task.minutes)}`),
  }
}

/** Books the running stretch of the timer onto its task and leaves the timer paused. */
const settleTimer = (state: State, time: number): State => {
  const { timer } = state
  if (timer === null || timer.since === null) return state
  const seconds = Math.max(0, (time - timer.since) / 1000)
  const to = minuteOf(time, state.today)
  return {
    ...state,
    tasks: state.tasks.map((task) =>
      task.id === timer.taskId ? { ...task, focused: task.focused + seconds } : task,
    ),
    sessions: [...state.sessions, { taskId: timer.taskId, from: timer.from, to }],
    timer: { ...timer, since: null, logged: timer.logged + seconds },
  }
}

/** Moves the focus to the first visible match of `selector`, once the page has rendered. */
const focusSoon = (selector: string, onlyIfLost: boolean) => {
  window.setTimeout(() => {
    if (onlyIfLost && document.activeElement !== document.body) return
    for (const element of document.querySelectorAll<HTMLElement>(selector))
      if (element.getClientRects().length > 0) return element.focus({ preventScroll: onlyIfLost })
  }, 60)
}

/** Brings the focus back to the page when the control that had it is gone. */
const rescueFocus = () => focusSoon("[data-rescue]", true)

/** Moves the focus to a task, wherever it is shown. */
const focusTask = (id: string) => focusSoon(`[data-task="${id}"] [data-focus]`, false)

/** Everything a vision needs of Tide: the day, the timer, the placing of tasks and the actions. */
export const useTide = () => {
  const [state, setState] = useState(initialState)
  const [now, setNow] = useState(currentTime)
  const { timer, tasks, today, dayStart, placement, sessions } = state
  const since = timer?.since ?? null

  useEffect(() => {
    // Each tick lands on a whole second of the running stretch, so the digits change evenly.
    const speed = readSpeed()
    let handle = 0
    const wait = () => {
      if (speed > 1) return 250
      const elapsed = since === null ? Date.now() : currentTime() - since
      return 1000 - (elapsed % 1000) + 4
    }
    const tick = () => {
      setNow(currentTime())
      handle = window.setTimeout(tick, wait())
    }
    handle = window.setTimeout(tick, wait())
    return () => window.clearTimeout(handle)
  }, [since])

  const minute = minuteOf(now, today)
  const byId = (id: string | null) => tasks.find((task) => task.id === id) ?? null

  const running = since !== null
  const elapsed = since === null ? 0 : Math.max(0, (now - since) / 1000)
  /** Seconds focused on a task, with the running stretch counted in. */
  const focusedOf = (task: Task) => task.focused + (timer?.taskId === task.id ? elapsed : 0)
  /** Seconds left of a task's plan; below zero once it ran over. */
  const remainingOf = (task: Task) => task.minutes * 60 - focusedOf(task)
  /** The share of a task's plan that was focused, from 0 to 1. */
  const shareOf = (task: Task) => Math.min(1, focusedOf(task) / (task.minutes * 60))

  const timed = byId(timer?.taskId ?? null)
  const selected = byId(state.selected)
  /** The task the focus timer shows: the one it is on, or else the selected one. */
  const focusTarget = timed ?? selected

  const overtime = running && timed !== null && remainingOf(timed) <= 0
  const timedTitle = timed?.title
  const [wasOver, setWasOver] = useState(false)
  if (overtime !== wasOver) {
    setWasOver(overtime)
    if (overtime)
      setState({
        ...state,
        notice: noticeOf(`The time planned for ${timedTitle} is up. The timer keeps counting.`, {
          tone: "news",
        }),
      })
  }

  const scheduled = tasks
    .filter((task): task is Task & { readonly start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const waiting = tasks
    .filter((task) => task.start === null)
    .toSorted((a, b) => Number(a.done) - Number(b.done))

  const liveSessions: ReadonlyArray<Session> =
    timer !== null && since !== null
      ? [...sessions, { taskId: timer.taskId, from: timer.from, to: Math.max(timer.from, minute) }]
      : sessions

  const title = (id: string) => byId(id)?.title ?? "the task"

  const say = (text: string, extra?: Partial<Pick<Notice, "tone" | "undo">>) =>
    setState((before) => ({ ...before, notice: noticeOf(text, extra) }))

  const select = (id: string | null) => setState((before) => ({ ...before, selected: id }))

  const start = (id: string) => {
    const time = currentTime()
    setNow(time)
    setState((before) => {
      const settled = settleTimer(before, time)
      const same = settled.timer?.taskId === id ? settled.timer : null
      return {
        ...change(settled, id, { done: false }),
        selected: id,
        notice: noticeOf(`${same ? "Resumed" : "Started"} ${title(id)}`),
        timer: {
          taskId: id,
          since: time,
          from: minuteOf(time, before.today),
          logged: same?.logged ?? 0,
        },
      }
    })
  }

  const pause = () => {
    const time = currentTime()
    setNow(time)
    setState((before) => ({
      ...settleTimer(before, time),
      notice: noticeOf(before.timer ? `Paused ${title(before.timer.taskId)}` : "Nothing to pause"),
    }))
  }

  const stop = () => {
    const time = currentTime()
    setNow(time)
    setState((before) => {
      const settled = settleTimer(before, time)
      if (settled.timer === null) return before
      const { taskId, logged } = settled.timer
      const amount = logged < 60 ? `${Math.floor(logged)} s` : length(Math.floor(logged / 60))
      return {
        ...settled,
        timer: null,
        selected: taskId,
        notice: noticeOf(`Stopped ${title(taskId)}, ${amount} focused`),
      }
    })
  }

  const toggleDone = (id: string) => {
    const time = currentTime()
    setNow(time)
    setState((before) => {
      const task = before.tasks.find((candidate) => candidate.id === id)
      if (task === undefined) return before
      const settled = before.timer?.taskId === id ? settleTimer(before, time) : before
      return {
        ...change(settled, id, { done: !task.done }),
        timer: before.timer?.taskId === id ? null : before.timer,
        notice: noticeOf(task.done ? `${task.title} is open again` : `Done: ${task.title}`),
      }
    })
    rescueFocus()
  }

  const remove = (id: string) => {
    const time = currentTime()
    setState((before) => {
      const settled = before.timer?.taskId === id ? settleTimer(before, time) : before
      const task = settled.tasks.find((candidate) => candidate.id === id)
      if (task === undefined) return before
      return {
        ...settled,
        tasks: settled.tasks.filter((candidate) => candidate.id !== id),
        timer: settled.timer?.taskId === id ? null : settled.timer,
        selected: settled.selected === id ? null : settled.selected,
        placement: settled.placement?.id === id ? null : settled.placement,
        notice: noticeOf(`Removed ${task.title}`, { undo: task }),
      }
    })
    rescueFocus()
  }

  /** Brings back the task the current notice says was removed, at its hour when it is still free. */
  const undo = () => {
    setState((before) => {
      const task = before.notice?.undo
      if (!task) return { ...before, notice: noticeOf("Nothing to undo", { tone: "problem" }) }
      const taken =
        task.start !== null && blockerAt(before.tasks, task.id, task.start, task.minutes) !== null
      return {
        ...before,
        tasks: [...before.tasks, taken ? { ...task, start: null } : task],
        selected: task.id,
        notice: noticeOf(`${task.title} is back`),
      }
    })
    rescueFocus()
  }

  const unschedule = (id: string) => {
    setState((before) => ({
      ...change(before, id, { start: null }),
      placement: null,
      notice: noticeOf(`${title(id)} waits again`),
    }))
    focusTask(id)
  }

  const placementAt = (
    before: State,
    id: string,
    wanted: number,
    via: Placement["via"],
    reach: number,
  ): Placement | null => {
    const task = before.tasks.find((candidate) => candidate.id === id)
    if (task === undefined) return null
    const snapped = snap(wanted, task.minutes, before.dayStart)
    const free = nearestFree(before.tasks, id, snapped, task.minutes, before.dayStart, reach)
    const at = free ?? snapped
    const blocker = blockerAt(before.tasks, id, at, task.minutes)
    return { id, start: at, blockedBy: blocker?.id ?? null, via }
  }

  /** Starts placing a task by keys or taps: its preview stands on the first place that is free. */
  const beginPlacement = (id: string) =>
    setState((before) => {
      const task = before.tasks.find((candidate) => candidate.id === id)
      if (task === undefined) return before
      const free = nextFree(before.tasks, id, task.minutes, before.dayStart, minute)
      if (task.start === null && free === null)
        return {
          ...before,
          notice: noticeOf(`${task.title} does not fit into today any more`, { tone: "problem" }),
        }
      return {
        ...before,
        selected: id,
        placement: {
          id,
          start: task.start ?? free ?? before.dayStart,
          blockedBy: null,
          via: "keys",
        },
      }
    })

  /**
   * Shows where a dragged task would land. A place that is taken gives way to a free one no more
   * than `reach` minutes away.
   */
  const hover = (id: string, wanted: number, reach = 30) =>
    setState((before) => {
      const next = placementAt(before, id, wanted, "pointer", reach)
      const same =
        next !== null &&
        before.placement?.id === next.id &&
        before.placement.start === next.start &&
        before.placement.blockedBy === next.blockedBy
      return same ? before : { ...before, placement: next }
    })

  /** Moves the preview of the placing by keys to `wanted`, taken or not. */
  const movePlacement = (wanted: number) =>
    setState((before) =>
      before.placement === null
        ? before
        : { ...before, placement: placementAt(before, before.placement.id, wanted, "keys", 0) },
    )

  const cancelPlacement = () => {
    const id = placement?.id
    const keys = placement?.via === "keys"
    setState((before) => ({ ...before, placement: null }))
    if (id !== undefined && keys) focusTask(id)
  }

  /** Puts the task down where its preview stands; a taken place keeps the preview and says why. */
  const drop = () => {
    setState((before) => land(before, before.placement))
    if (placement?.via === "keys" && placement.blockedBy === null) focusTask(placement.id)
  }

  /** Puts a task down at `wanted` in one step, or says what is in its way. */
  const schedule = (id: string, wanted: number) =>
    setState((before) => land(before, placementAt(before, id, wanted, "pointer", 0)))

  const openNew = () => setState((before) => ({ ...before, editor: { mode: "new" } }))
  const openEdit = (id: string) =>
    setState((before) => ({ ...before, editor: { mode: "edit", id }, selected: id }))
  const closeEditor = () => setState((before) => ({ ...before, editor: null }))

  const add = (draft: Draft) => {
    const id = `new-${nextNumber()}`
    const where =
      draft.start === null ? "It waits to be scheduled" : span(draft.start, draft.minutes)
    setState((before) => ({
      ...before,
      tasks: [...before.tasks, { ...draft, id, done: false, focused: 0 }],
      editor: null,
      selected: id,
      notice: noticeOf(`Added ${draft.title}. ${where}`),
    }))
    return id
  }

  const save = (draft: Draft) => {
    if (state.editor?.mode === "edit") {
      const { id } = state.editor
      setState((before) => ({
        ...change(before, id, draft),
        editor: null,
        notice: noticeOf(`Saved ${draft.title}`),
      }))
      return
    }
    add(draft)
  }

  const dismiss = () => setState((before) => ({ ...before, notice: null }))

  const plannedToday = scheduled.reduce((sum, task) => sum + task.minutes, 0)
  const focusedToday = tasks.reduce((sum, task) => sum + focusedOf(task), 0) / 60
  /** Minutes focused that count towards the plan: a task never counts for more than its plan. */
  const focusedOfPlan = scheduled.reduce((sum, task) => sum + shareOf(task) * task.minutes, 0)

  return {
    tasks,
    scheduled,
    waiting,
    sessions: liveSessions,
    timer,
    running,
    paused: timer !== null && !running,
    /** Seconds focused since the timer was started, pauses left out. */
    sessionSeconds: (timer?.logged ?? 0) + elapsed,
    timed,
    selected,
    focusTarget,
    placement,
    placing: byId(placement?.id ?? null),
    blocker: byId(placement?.blockedBy ?? null),
    editor: state.editor,
    editing: state.editor?.mode === "edit" ? byId(state.editor.id) : null,
    notice: state.notice,
    today,
    dayStart,
    dayEnd: DAY_END,
    now,
    minute,
    plannedToday,
    focusedToday,
    focusedOfPlan,
    byId,
    focusedOf,
    remainingOf,
    shareOf,
    say,
    select,
    start,
    pause,
    stop,
    toggleDone,
    remove,
    undo,
    unschedule,
    beginPlacement,
    hover,
    movePlacement,
    cancelPlacement,
    drop,
    schedule,
    openNew,
    openEdit,
    closeEditor,
    add,
    save,
    dismiss,
  }
}

export type Tide = ReturnType<typeof useTide>

/** A key of the placing slider turned into a move, in minutes; undefined for any other key. */
export const placementStep = (key: string, rowStep: number) => {
  const steps: Readonly<Record<string, number>> = {
    ArrowUp: -rowStep,
    ArrowLeft: -STEP,
    ArrowDown: rowStep,
    ArrowRight: STEP,
    PageUp: -60,
    PageDown: 60,
  }
  return steps[key]
}
