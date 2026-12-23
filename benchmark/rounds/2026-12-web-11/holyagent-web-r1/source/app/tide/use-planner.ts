"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  clamp,
  conflict,
  DAY_END,
  DAY_START,
  firstFit,
  nearestFit,
  type ScheduledTask,
  span,
  STEP,
  taken,
  type Task,
} from "./model"
import type { Day } from "./use-day"

/** How a vision's timeline takes tasks: where a point falls on it and how a task lands. */
interface PlannerOptions {
  /** The minute of the day under a point of the screen, or null off the timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** How far into a waiting task the pointer holds it, in minutes. */
  readonly hold: (task: Task) => number
  /** How far a drop on a taken slot may look for a free one, in minutes. 0 refuses the drop. */
  readonly reach: number
  /** The element that scrolls the timeline, when it does not scroll with the page. */
  readonly scroller?: () => HTMLElement | null
  /** Moves a task from where it was let go to where it now rests. */
  readonly land: (element: Element, from: DOMRect) => void
  /** Runs when a drag starts, so a narrow screen can turn to the timeline. */
  readonly onDragStart?: () => void
  /** Minutes the up and down keys move by while placing. */
  readonly rowStep?: number
}

interface Placement {
  readonly start: number
  /** The task in the way, or null when the place is free. */
  readonly blocker: ScheduledTask | null
}

interface Drag {
  readonly id: string
  readonly placement: Placement | null
  readonly overWaiting: boolean
}

interface Placing {
  readonly id: string
  readonly from: number | null
  readonly start: number
}

/** Where a task would go if it were put down now. */
export interface Preview extends Placement {
  readonly task: Task
  readonly keyboard: boolean
}

const THRESHOLD = 5
const EDGE = 56

/** Whether the person asked for less motion. */
export const prefersLessMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Slides an element from where it was to where it is. */
export const slideFrom = (element: Element, from: DOMRect, options: KeyframeAnimationOptions) => {
  if (prefersLessMotion()) return
  const to = element.getBoundingClientRect()
  element.animate(
    [
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
      { transform: "none" },
    ],
    options,
  )
}

const visible = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) =>
    element.checkVisibility({ visibilityProperty: true }),
  )

/** The two ways to put a task on the timeline: dragging it, and placing it with the keyboard. */
export const usePlanner = (day: Day, options: PlannerOptions) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [placingState, setPlacing] = useState<Placing | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const pointer = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 })
  const landing = useRef<{ readonly id: string; readonly from: DOMRect } | null>(null)
  const wantsFocus = useRef<string | null>(null)
  const latest = useRef({ day, options })
  const cancelDrag = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = { day, options }
  })

  const moveGhost = () => {
    const { x, y, offsetX, offsetY } = pointer.current
    if (ghostRef.current)
      ghostRef.current.style.transform = `translate3d(${x - offsetX}px, ${y - offsetY}px, 0)`
  }

  useLayoutEffect(() => {
    moveGhost()
    const landed = landing.current
    if (landed !== null && drag === null) {
      landing.current = null
      const element = visible(`[data-task="${landed.id}"]`)
      if (element) latest.current.options.land(element, landed.from)
    }
    const focus = wantsFocus.current
    if (focus !== null) {
      // A task may be on a view that a narrow screen hides; the timer's main control is near then.
      wantsFocus.current = null
      const element = visible(`[data-focus="${focus}"]`) ?? visible("[data-focus=primary]")
      element?.focus({ preventScroll: focus === "placing" })
    }
  })

  useEffect(() => () => cancelDrag.current?.(), [])

  const placingTask = day.tasks.find(({ id }) => id === placingState?.id)
  // Placing ends by itself when its task was placed, finished or removed some other way.
  const placing =
    placingState !== null &&
    placingTask !== undefined &&
    !placingTask.done &&
    placingTask.start === placingState.from
      ? { ...placingState, task: placingTask }
      : null

  const placementOf = (task: Task, start: number): Placement => ({
    start,
    blocker: conflict(day.tasks, start, task.minutes, task.id) ?? null,
  })

  const dragged = day.tasks.find(({ id }) => id === drag?.id)
  const preview: Preview | null =
    drag !== null && dragged !== undefined
      ? drag.placement === null
        ? null
        : { ...drag.placement, task: dragged, keyboard: false }
      : placing === null
        ? null
        : { ...placementOf(placing.task, placing.start), task: placing.task, keyboard: true }

  const placingId = placing?.id
  const placingStart = placing?.start
  useEffect(() => {
    if (placingId === undefined) return
    visible("[data-placing]")?.scrollIntoView({ block: "nearest", inline: "center" })
  }, [placingId, placingStart])

  const beginDrag = (event: ReactPointerEvent<HTMLElement | SVGElement>, task: Task) => {
    if (event.button !== 0 || cancelDrag.current !== null || task.done) return
    const target = event.target as Element
    if (event.pointerType !== "mouse" && target.closest("[data-grip]") === null) return
    const source = event.currentTarget
    const { clientX, clientY, pointerId } = event
    const box = source.getBoundingClientRect()
    let active = false
    let frame = 0
    let hold = 0
    let shown = ""

    const find = (x: number, y: number): Drag => {
      const { day: now, options: how } = latest.current
      const overWaiting =
        task.start !== null &&
        document.elementsFromPoint(x, y).some((element) => element.matches("[data-drop=waiting]"))
      const raw = overWaiting ? null : how.locate(x, y)
      if (raw === null) return { id: task.id, placement: null, overWaiting }
      const wanted = clamp(
        Math.round((raw - hold) / STEP) * STEP,
        DAY_START,
        DAY_END - task.minutes,
      )
      const free = nearestFit(now.tasks, task.minutes, wanted, how.reach, task.id)
      return {
        id: task.id,
        overWaiting,
        placement:
          free === null
            ? {
                start: wanted,
                blocker: conflict(now.tasks, wanted, task.minutes, task.id) ?? null,
              }
            : { start: free, blocker: null },
      }
    }

    let current: Drag = { id: task.id, placement: null, overWaiting: false }
    const update = () => {
      moveGhost()
      current = find(pointer.current.x, pointer.current.y)
      // Only a new place is worth a render: the ghost follows the pointer without one.
      const key = `${current.placement?.start}/${current.placement?.blocker?.id}/${current.overWaiting}`
      if (key === shown) return
      shown = key
      setDrag(current)
    }

    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const { x, y } = pointer.current
      const pull = (near: number, far: number, at: number) =>
        at < near + EDGE
          ? -Math.min(1, (near + EDGE - at) / EDGE)
          : at > far - EDGE
            ? Math.min(1, (at - far + EDGE) / EDGE)
            : 0
      const inner = latest.current.options.scroller?.() ?? null
      const before = [window.scrollY, inner?.scrollTop, inner?.scrollLeft].join()
      if (inner !== null) {
        const area = inner.getBoundingClientRect()
        const inside =
          x >= area.left && x <= area.right && y >= area.top - EDGE && y <= area.bottom + EDGE
        if (inside && inner.scrollHeight > inner.clientHeight + 1)
          inner.scrollTop += pull(area.top, area.bottom, y) * 12
        if (inside && inner.scrollWidth > inner.clientWidth + 1)
          inner.scrollLeft += pull(area.left, area.right, x) * 12
      }
      window.scrollBy(0, pull(0, window.innerHeight, y) * 10)
      if (before !== [window.scrollY, inner?.scrollTop, inner?.scrollLeft].join()) update()
    }

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      pointer.current.x = next.clientX
      pointer.current.y = next.clientY
      if (!active) {
        if (Math.hypot(next.clientX - clientX, next.clientY - clientY) < THRESHOLD) return
        active = true
        const under = latest.current.options.locate(clientX, clientY)
        hold =
          task.start !== null && under !== null
            ? clamp(under - task.start, 0, task.minutes)
            : latest.current.options.hold(task)
        pointer.current.offsetX = Math.min(clientX - box.left, 140)
        pointer.current.offsetY = Math.min(clientY - box.top, 40)
        document.documentElement.dataset["dragging"] = ""
        setPlacing(null)
        latest.current.options.onDragStart?.()
        frame = requestAnimationFrame(scroll)
      }
      update()
    }

    const end = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", drop)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", escape)
      delete document.documentElement.dataset["dragging"]
      cancelDrag.current = null
      if (!active) return
      const ghost = ghostRef.current?.getBoundingClientRect()
      if (ghost) landing.current = { id: task.id, from: ghost }
      setDrag(null)
    }

    const drop = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      const wasActive = active
      end()
      if (!wasActive) return
      // The click that follows a drag is part of the drag, not a press.
      const swallow = (click: MouseEvent) => {
        click.preventDefault()
        click.stopPropagation()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
      const { day: now } = latest.current
      if (current.overWaiting) now.unschedule(task.id)
      else if (current.placement !== null && current.placement.start !== task.start)
        now.schedule(task.id, current.placement.start)
    }

    const escape = (key: KeyboardEvent) => {
      if (key.key === "Escape") end()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", drop)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", escape)
    cancelDrag.current = end
  }

  const focusSoon = (key: string) => {
    wantsFocus.current = key
  }

  const cancelPlacing = () => {
    if (placing !== null) focusSoon(placing.id)
    setPlacing(null)
  }

  const shift = (minutes: number) => {
    if (placing === null) return
    setPlacing({
      id: placing.id,
      from: placing.from,
      start: clamp(placing.start + minutes, DAY_START, DAY_END - placing.task.minutes),
    })
  }

  const confirm = () => {
    if (placing === null) return
    day.schedule(placing.id, placing.start)
    if (conflict(day.tasks, placing.start, placing.task.minutes, placing.id) !== undefined) return
    focusSoon(placing.id)
    setPlacing(null)
  }

  const onPlacingKey = (event: ReactKeyboardEvent) => {
    const row = options.rowStep ?? STEP
    const moves: Readonly<Record<string, number>> = {
      ArrowLeft: -STEP,
      ArrowRight: STEP,
      ArrowUp: -row,
      ArrowDown: row,
      PageUp: -60,
      PageDown: 60,
      Home: -DAY_END,
      End: DAY_END,
    }
    const by = moves[event.key]
    if (by !== undefined) shift(by)
    else if (event.key === "Enter" || event.key === " ") confirm()
    else if (event.key === "Escape") cancelPlacing()
    else return
    event.preventDefault()
  }

  return {
    drag: drag === null || dragged === undefined ? null : { ...drag, task: dragged },
    preview,
    placing,
    ghostRef,
    /** Goes on the element of a task that can be dragged. */
    draggable: (task: Task) => ({
      "data-task": task.id,
      "data-lifted": drag?.id === task.id || undefined,
      onPointerDown: (event: ReactPointerEvent<HTMLElement | SVGElement>) => beginDrag(event, task),
    }),
    /** Starts placing a task with the keyboard, at the first place it fits. */
    place: (task: Task) => {
      const start =
        task.start ??
        firstFit(day.tasks, task.minutes, day.minute + STEP) ??
        clamp(Math.ceil(day.minute / STEP) * STEP, DAY_START, DAY_END - task.minutes)
      setPlacing({ id: task.id, from: task.start, start })
      focusSoon("placing")
      options.onDragStart?.()
    },
    /** Moves the task being placed to a point of the timeline. */
    placeAt: (x: number, y: number) => {
      const at = placing === null ? null : options.locate(x, y)
      if (placing === null || at === null) return
      setPlacing({
        id: placing.id,
        from: placing.from,
        start: clamp(Math.floor(at / STEP) * STEP, DAY_START, DAY_END - placing.task.minutes),
      })
    },
    shift,
    confirm,
    cancelPlacing,
    /** Goes on the preview while a task is being placed: it holds the focus and takes the keys. */
    placingProps:
      placing === null || preview === null
        ? {}
        : {
            role: "slider",
            tabIndex: 0,
            "data-placing": "",
            "data-focus": "placing",
            "aria-label": `Start of ${placing.task.title}`,
            "aria-valuemin": DAY_START,
            "aria-valuemax": DAY_END - placing.task.minutes,
            "aria-valuenow": placing.start,
            "aria-valuetext": `${span(placing.start, placing.task.minutes)}, ${
              preview.blocker === null ? "free" : `taken. ${taken(preview.blocker)}`
            }`,
            onKeyDown: onPlacingKey,
          },
    focusSoon,
    /** Removes a task and moves the focus to the control that brings it back. */
    remove: (task: Task) => {
      day.remove(task.id)
      focusSoon("undo")
    },
    undo: () => {
      const id = day.notice.undo?.task.id
      if (id !== undefined) focusSoon(id)
      day.undo()
    },
  }
}

export type Planner = ReturnType<typeof usePlanner>
