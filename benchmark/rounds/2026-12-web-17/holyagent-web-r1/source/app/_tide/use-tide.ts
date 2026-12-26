"use client"

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react"

import { syncClock, useNow } from "./clock"
import { type Task, TODAY } from "./data"
import { focusSoon, type Motion, moveWith, revealSoon } from "./motion"
import { announce, notify } from "./notices"
import { focusedSeconds, reduce, totalsOf } from "./planner"
import { clashAt, firstFree, nearestFree, snap, stepFree } from "./schedule"
import { countdown, DAY_END, DAY_START, duration, minuteOfDay, span, STEP } from "./time"

/** A task on its way to a place in the day, moved by a pointer or by keys. */
export interface Placing {
  readonly task: Task
  readonly via: "pointer" | "keys"
  /** Where it would land, or null while the pointer is away from the day. */
  readonly start: number | null
  /** The task already there, when the vision refuses an overlap instead of finding room beside it. */
  readonly clash: Task | null
  /** Whether letting go returns the task to the waiting ones. */
  readonly returning: boolean
}

export interface TideOptions {
  /** "nearest" moves a task to the closest free place, "strict" refuses a taken one. */
  readonly policy: "nearest" | "strict"
  readonly motion: Motion
  /** The minute of the day under a point of the window, or null away from the day. */
  readonly locate: (x: number, y: number) => number | null
  /** The list of waiting tasks, where a scheduled task can be dropped to unschedule it. */
  readonly tray: RefObject<HTMLElement | null>
  /** The box that scrolls when a drag comes near its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Runs when placing by keys begins, for a layout that shows the day in another view. */
  readonly onPlaceByKeys?: () => void
}

export type Editor =
  | { readonly mode: "add"; readonly start: number | null }
  | { readonly mode: "edit"; readonly task: Task }

const EDGE = 56
const HOLD_MS = 260
const SLACK = 6

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

const itemSelector = (id: string) => `[data-item="${id}"]`

/** Everything a vision does with the day: its tasks, the timer, dragging, placing and editing. */
export function useTide(options: TideOptions) {
  const { policy, motion, locate, tray, scroller, axis = "y", onPlaceByKeys } = options
  const [planner, dispatch] = useReducer(reduce, { tasks: TODAY, timer: null, selected: "grant" })
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [editor, setEditor] = useState<Editor>({ mode: "add", start: null })
  const [editing, setEditing] = useState(false)
  const now = useNow()
  const ghost = useRef<HTMLDivElement | null>(null)
  const grip = useRef({ x: 0, y: 0, dx: 0, dy: 0 })
  const added = useRef(0)

  const { tasks, timer } = planner
  const minute = now === 0 ? null : minuteOfDay(now)
  const find = (id: string | null) => tasks.find((task) => task.id === id)
  const running = timer !== null && timer.since !== null
  const active = find(timer?.id ?? null)
  const selected = find(planner.selected)
  const focus = active ?? selected ?? null
  const spent = focus === null ? 0 : focusedSeconds(focus, timer, now)
  const left = focus === null ? 0 : focus.minutes * 60 - spent

  const timeUp = running && left <= 0
  const activeTitle = active?.title
  useEffect(() => {
    if (timeUp && activeTitle !== undefined) notify(`The planned time for “${activeTitle}” is up`)
  }, [timeUp, activeTitle])

  const heading = running && active !== undefined ? `${countdown(left)} ${active.title}` : "Tide"
  useEffect(() => {
    document.title = heading
  }, [heading])

  const resolve = (task: Task, wanted: number) => {
    const start = snap(wanted, task.minutes)
    if (policy === "nearest")
      return { start: nearestFree(tasks, task.id, task.minutes, start), clash: null }
    return { start, clash: clashAt(tasks, task.id, start, task.minutes) ?? null }
  }

  /** Puts a task at a time, or among the waiting ones, and lets it travel there. */
  const settle = (task: Task, start: number | null, box?: DOMRect) => {
    moveWith(
      () => {
        dispatch({ type: "edit", id: task.id, fields: { start } })
        dispatch({ type: "select", id: task.id })
        setPlacing(null)
      },
      motion,
      box === undefined ? undefined : { id: task.id, box },
    )
    announce(
      start === null
        ? `${task.title} is waiting again`
        : `${task.title} is set for ${span(start, task.minutes)}`,
    )
  }

  const refuse = (task: Task, clash: Task | null) =>
    notify(
      clash === null
        ? `No room left today for ${duration(task.minutes)}`
        : `“${task.title}” would overlap “${clash.title}”`,
    )

  /** Starts a drag once the pointer moves, or after a short hold on a touch screen. */
  const grab = (event: ReactPointerEvent<HTMLElement | SVGElement>, task: Task) => {
    const origin = event.target instanceof Element ? event.target : null
    if (event.button !== 0 || origin?.closest("[data-nodrag]") != null || placing !== null) return
    const source = event.currentTarget.getBoundingClientRect()
    const from = { x: event.clientX, y: event.clientY }
    const pointer = event.pointerId
    const touch = event.pointerType === "touch"
    const under = task.start === null ? null : locate(from.x, from.y)
    const held =
      under === null || task.start === null ? Math.min(task.minutes / 2, STEP) : under - task.start
    let live = false
    let frame = 0
    let result: { start: number | null; clash: Task | null; returning: boolean } = {
      start: null,
      clash: null,
      returning: false,
    }

    const update = () => {
      const { x, y, dx, dy } = grip.current
      if (ghost.current !== null)
        ghost.current.style.transform = `translate3d(${x - dx}px, ${y - dy}px, 0)`
      const returning = task.start !== null && within(tray.current?.getBoundingClientRect(), x, y)
      const wanted = returning ? null : locate(x, y)
      const next =
        wanted === null
          ? { start: null, clash: null, returning }
          : { ...resolve(task, wanted - held), returning }
      if (
        next.start === result.start &&
        next.clash === result.clash &&
        next.returning === result.returning &&
        live
      )
        return
      result = next
      setPlacing({ task, via: "pointer", ...next })
    }

    const scroll = () => {
      const box = scroller?.current
      if (box) {
        const { x, y } = grip.current
        const edges = box.getBoundingClientRect()
        if (within(edges, x, y)) {
          const [position, low, high] =
            axis === "x" ? [x, edges.left, edges.right] : [y, edges.top, edges.bottom]
          const pull =
            Math.min(0, (position - low - EDGE) / EDGE) +
            Math.max(0, (position - high + EDGE) / EDGE)
          if (pull !== 0) {
            box.scrollBy(axis === "x" ? { left: pull * 12 } : { top: pull * 12 })
            update()
          }
        }
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      grip.current = { ...from, dx: from.x - source.x, dy: from.y - source.y }
      update()
      live = true
      document.documentElement.dataset["dragging"] = ""
      frame = requestAnimationFrame(scroll)
    }

    const hold = touch ? setTimeout(begin, HOLD_MS) : undefined

    const finish = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", drop)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("touchmove", still)
      window.removeEventListener("contextmenu", still)
    }
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      const far = Math.hypot(next.clientX - from.x, next.clientY - from.y) > SLACK
      if (!live) {
        if (!far) return
        // A finger that moves at once is scrolling, not dragging.
        if (touch) return finish()
        begin()
      }
      grip.current = { ...grip.current, x: next.clientX, y: next.clientY }
      update()
    }
    const drop = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      finish()
      if (!live) return
      // The press that ends a drag is no click on what lies under it.
      const swallow = (click: Event) => {
        click.preventDefault()
        click.stopPropagation()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
      const box = ghost.current?.getBoundingClientRect()
      if (result.returning) return settle(task, null, box)
      const away = locate(grip.current.x, grip.current.y) === null
      if (result.start !== null && result.clash === null) return settle(task, result.start, box)
      if (!away) refuse(task, result.clash)
      return moveWith(
        () => setPlacing(null),
        motion,
        box === undefined ? undefined : { id: task.id, box },
      )
    }
    const cancel = () => {
      finish()
      if (live) setPlacing(null)
    }
    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !live) return
      key.preventDefault()
      key.stopPropagation()
      cancel()
    }
    const still = (touchEvent: Event) => {
      if (live) touchEvent.preventDefault()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", drop)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", escape, true)
    window.addEventListener("touchmove", still, { passive: false })
    window.addEventListener("contextmenu", still)
  }

  /** The preview's place, spoken and scrolled into view. */
  const showPlace = (task: Task, start: number, clash: Task | null) => {
    setPlacing({ task, via: "keys", start, clash, returning: false })
    announce(`${span(start, task.minutes)}, ${clash === null ? "free" : `taken by ${clash.title}`}`)
    revealSoon("[data-preview]")
  }

  const placeByKeys = (task: Task) => {
    const from = task.start ?? Math.max(DAY_START, Math.ceil((minute ?? DAY_START) / STEP) * STEP)
    const start = firstFree(tasks, task.id, task.minutes, from)
    if (start === null) return refuse(task, null)
    onPlaceByKeys?.()
    dispatch({ type: "select", id: task.id })
    return showPlace(task, start, null)
  }

  const step = (steps: number) => {
    if (placing === null || placing.start === null) return
    const { task, start } = placing
    if (policy === "nearest")
      return showPlace(task, stepFree(tasks, task.id, task.minutes, start, steps), null)
    const next = snap(start + steps * STEP, task.minutes)
    return showPlace(task, next, clashAt(tasks, task.id, next, task.minutes) ?? null)
  }

  /** Moves the preview to a time that was pointed at. */
  const aim = (wanted: number) => {
    if (placing === null) return
    const next = resolve(placing.task, wanted)
    if (next.start !== null) showPlace(placing.task, next.start, next.clash)
  }

  const place = () => {
    if (placing === null || placing.start === null) return
    if (placing.clash !== null) return refuse(placing.task, placing.clash)
    settle(placing.task, placing.start)
    revealSoon(itemSelector(placing.task.id))
    return focusSoon(itemSelector(placing.task.id))
  }

  const cancelPlacing = () => {
    if (placing === null) return
    setPlacing(null)
    announce("Nothing was moved")
    focusSoon(itemSelector(placing.task.id))
  }

  const select = (id: string | null) => dispatch({ type: "select", id })

  /** Ends placing when the task that was being placed is started, finished or removed. */
  const letGo = (task: Task) => {
    if (placing?.task.id === task.id) setPlacing(null)
  }

  const start = (task: Task) => {
    letGo(task)
    const at = syncClock()
    const slot =
      task.start ??
      firstFree(tasks, task.id, task.minutes, Math.floor(minuteOfDay(at) / STEP) * STEP)
    moveWith(() => dispatch({ type: "start", id: task.id, start: slot, at }), motion)
    announce(
      `Focus started on ${task.title}${task.start === null && slot !== null ? `, set for ${span(slot, task.minutes)}` : ""}`,
    )
  }

  const pause = () => {
    dispatch({ type: "pause", at: syncClock() })
    announce("Focus paused")
  }

  const stop = () => {
    dispatch({ type: "stop", at: syncClock() })
    announce("Focus stopped")
    focusSoon("[data-start]")
  }

  const log = (task: Task, minutes: number) => {
    dispatch({ type: "log", id: task.id, seconds: minutes * 60 })
    announce(`${minutes} minutes of focus added to ${task.title}`)
  }

  const setDone = (task: Task, done: boolean) => {
    letGo(task)
    dispatch({ type: "done", id: task.id, done, at: syncClock() })
    announce(`${task.title} is ${done ? "done" : "open again"}`)
  }

  const unschedule = (task: Task) => {
    settle(task, null)
    focusSoon(itemSelector(task.id))
  }

  const remove = (task: Task) => {
    letGo(task)
    const index = tasks.findIndex((one) => one.id === task.id)
    const at = syncClock()
    const kept = { ...task, focused: focusedSeconds(task, timer, at) }
    const next = tasks[index + 1] ?? tasks[index - 1]
    moveWith(() => dispatch({ type: "remove", id: task.id, at }), motion)
    notify(`Removed “${task.title}”`, () =>
      moveWith(() => dispatch({ type: "add", task: kept, index }), motion),
    )
    if (next !== undefined) focusSoon(itemSelector(next.id))
  }

  const add = (fields: Pick<Task, "title" | "category" | "minutes" | "start">) => {
    added.current += 1
    const task: Task = { ...fields, id: `new-${added.current}`, done: false, focused: 0 }
    moveWith(() => dispatch({ type: "add", task }), motion)
    announce(
      `Added ${task.title}${task.start === null ? "" : `, ${span(task.start, task.minutes)}`}`,
    )
    revealSoon(itemSelector(task.id))
    return task
  }

  const edit = (id: string, fields: Pick<Task, "title" | "category" | "minutes" | "start">) => {
    moveWith(() => dispatch({ type: "edit", id, fields }), motion)
    announce(`Saved ${fields.title}`)
  }

  const openAdd = (from: number | null = null) => {
    setEditor({ mode: "add", start: from })
    setEditing(true)
  }

  const openEdit = (task: Task) => {
    setEditor({ mode: "edit", task })
    setEditing(true)
  }

  const holdGhost = (element: HTMLDivElement | null) => {
    ghost.current = element
    const { x, y, dx, dy } = grip.current
    if (element) element.style.transform = `translate3d(${x - dx}px, ${y - dy}px, 0)`
  }

  return {
    tasks,
    waiting: tasks.filter((task) => task.start === null),
    scheduled: tasks
      .filter((task): task is Task & { readonly start: number } => task.start !== null)
      .toSorted((a, b) => a.start - b.start),
    timer,
    running,
    active: active ?? null,
    selected: selected ?? null,
    /** The task the focus panel is about: the one being timed, else the selected one. */
    focus,
    spent,
    left,
    now,
    minute,
    /** The minute of the day when it falls within the hours shown. */
    shownMinute: minute !== null && minute >= DAY_START && minute <= DAY_END ? minute : null,
    totals: totalsOf(planner, now),
    secondsOf: (task: Task) => focusedSeconds(task, timer, now),
    shareOf: (task: Task) => Math.min(1, focusedSeconds(task, timer, now) / 60 / task.minutes),
    placing,
    holdGhost,
    grab,
    placeByKeys,
    step,
    aim,
    place,
    cancelPlacing,
    select,
    start,
    pause,
    stop,
    log,
    setDone,
    settle,
    unschedule,
    remove,
    add,
    edit,
    editor,
    editing,
    setEditing,
    openAdd,
    openEdit,
  }
}

export type Tide = ReturnType<typeof useTide>

/** The words that describe a task to a screen reader. */
export const describeTask = (task: Task, seconds: number) =>
  [
    task.start === null ? "not scheduled" : span(task.start, task.minutes),
    duration(task.minutes),
    seconds >= 60 ? `${duration(seconds / 60)} focused` : "",
    task.done ? "done" : "",
  ]
    .filter((words) => words !== "")
    .join(", ")

/** Inline CSS variables, which React's style type leaves out. */
export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties
