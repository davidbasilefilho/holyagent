import { useEffect, useLayoutEffect, useReducer, useRef } from "react"

import type { Task } from "./data"
import { type Action, INITIAL_STATE, nearestFree, nextFree, overlapping, reduce } from "./state"
import type { TaskDraft } from "./state"

/** How a vision moves an element that changed place: it slides from where it was. */
export interface Glide {
  readonly duration: number
  readonly easing: string
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where each `[data-glide]` element is, with the drag ghost standing in for the task it carries. */
const positions = (root: HTMLElement) => {
  const found = new Map<string, DOMRect>()
  for (const element of root.querySelectorAll<HTMLElement>("[data-glide]")) {
    const rect = element.getBoundingClientRect()
    if (rect.width > 0) found.set(element.dataset["glide"] ?? "", rect)
  }
  const ghost = root.querySelector<HTMLElement>("[data-glide-ghost]")
  if (ghost) found.set(ghost.dataset["glideGhost"] ?? "", ghost.getBoundingClientRect())
  return found
}

const QUIET: ReadonlySet<Action["type"]> = new Set([
  "tick",
  "fast",
  "select",
  "notice",
  "dismiss",
  "pause",
  "stop",
])

/** The state of a day and everything that can be done to it. */
export const useTide = (glide: Glide) => {
  const [state, dispatch] = useReducer(reduce, INITIAL_STATE)
  const rootRef = useRef<HTMLDivElement>(null)
  const before = useRef<Map<string, DOMRect> | null>(null)
  const added = useRef(0)
  const { fast, tasks, timer, selectedId } = state

  useEffect(() => {
    let last = performance.now()
    let owed = 0
    const id = setInterval(() => {
      const time = performance.now()
      owed += ((time - last) / 1000) * (fast ? 60 : 1)
      last = time
      const seconds = Math.floor(owed)
      if (seconds === 0) return
      owed -= seconds
      dispatch({ type: "tick", seconds })
    }, 200)
    return () => clearInterval(id)
  }, [fast])

  // Elements that changed place since the action slide there from where they were.
  useIsomorphicLayoutEffect(() => {
    const from = before.current
    const root = rootRef.current
    before.current = null
    if (!from || !root || reducedMotion()) return
    for (const element of root.querySelectorAll<HTMLElement>("[data-glide]")) {
      const old = from.get(element.dataset["glide"] ?? "")
      if (!old) continue
      const rect = element.getBoundingClientRect()
      const x = old.left - rect.left
      const y = old.top - rect.top
      if (rect.width === 0 || Math.abs(x) + Math.abs(y) < 2) continue
      element.animate(
        { translate: [`${x}px ${y}px`, "0px 0px"] },
        { duration: glide.duration, easing: glide.easing },
      )
    }
  })

  const act = (action: Action) => {
    if (!QUIET.has(action.type) && rootRef.current) before.current = positions(rootRef.current)
    dispatch(action)
  }

  const byId = (id: string | null) => tasks.find((task) => task.id === id)
  const selected = byId(selectedId)
  const timed = timer ? byId(timer.taskId) : undefined
  const scheduled = tasks
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  /** What the focus panel is about: the task on the timer, else the selected, else the next. */
  const focus = timed ?? selected ?? scheduled.find((task) => !task.done)

  return {
    ...state,
    rootRef,
    byId,
    selected,
    scheduled,
    waiting: tasks.filter((task) => task.start === null),
    focus,
    /** The phase of the timer, `ready` when it is not on a task. */
    phase: timer?.phase ?? ("ready" as const),
    /** Seconds left of the task the focus panel is about. */
    left: focus ? Math.max(0, focus.minutes * 60 - focus.focused) : 0,
    /** Minutes planned today, minutes focused today and tasks done today. */
    planned: scheduled.reduce((total, task) => total + task.minutes, 0),
    focused: tasks.reduce((total, task) => total + task.focused, 0) / 60,
    done: tasks.filter((task) => task.done).length,
    /** How many tasks today is about: those with a time and those already done. */
    counted: tasks.filter((task) => task.start !== null || task.done).length,
    /** How long the clock takes from one tick to the next, for transitions to span. */
    tickMs: fast ? 200 : 1000,

    overlap: (id: string | null, start: number, minutes: number) =>
      overlapping(tasks, id, start, minutes),
    nearestFree: (id: string | null, minutes: number, wanted: number) =>
      nearestFree(tasks, id, minutes, wanted),
    nextFree: (id: string | null, minutes: number) => nextFree(state, id, minutes),

    select: (id: string | null) => act({ type: "select", id }),
    add: (draft: TaskDraft) => {
      added.current += 1
      const id = `new-${added.current}`
      act({ type: "add", id, draft })
      return id
    },
    edit: (id: string, draft: TaskDraft) => act({ type: "edit", id, draft }),
    remove: (id: string) => act({ type: "remove", id }),
    restore: (task: Task) => act({ type: "restore", task }),
    setDone: (id: string, done: boolean) => act({ type: "done", id, done }),
    schedule: (id: string, start: number) => act({ type: "schedule", id, start }),
    unschedule: (id: string) => act({ type: "unschedule", id }),
    start: (id: string) => act({ type: "start", id }),
    pause: () => act({ type: "pause" }),
    stop: () => act({ type: "stop" }),
    extend: () => act({ type: "extend" }),
    setFast: (value: boolean) => act({ type: "fast", fast: value }),
    say: (text: string) => act({ type: "notice", text }),
    dismiss: () => act({ type: "dismiss" }),
  }
}

export type Tide = ReturnType<typeof useTide>

/** A task's share of its planned time that has been focused, 0 to 1. */
export const progressOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

/** Moves keyboard focus to the task `id` where it now is, once the page has drawn it there. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() => {
    const found = [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)].find(
      (element) => element.getClientRects().length > 0,
    )
    found?.focus({ preventScroll: true })
  })
}
