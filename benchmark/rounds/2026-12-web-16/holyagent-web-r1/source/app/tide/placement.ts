"use client"

import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { DAY_START, type PlacedTask, STEP, type Task } from "./data"
import type { Planner } from "./planner"
import { clamp, clashAt, clockSpan, clockTime, firstFit, lastStart, nearestFit, snap } from "./time"

/** Focuses the first of `selectors` that is on the page, once the change that led here is drawn. */
export const focusOn = (...selectors: ReadonlyArray<string>) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      for (const selector of selectors) {
        const target = [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
          element.checkVisibility(),
        )
        if (target === undefined) continue
        target.focus({ preventScroll: false })
        return
      }
    }),
  )
}

/** The selector of the control that stands for a task, on the timeline or in the list. */
export const taskSelector = (id: string) => `[data-task="${id}"]`

export const motionIsReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** A task on its way to a time: held by the pointer, or moved with the arrow keys. */
export interface Placing {
  readonly task: Task
  readonly start: number
  readonly clash: PlacedTask | undefined
  readonly via: "pointer" | "keyboard"
}

/** Placing a task without a pointer: a preview on the timeline that the arrow keys move. */
export const usePlacement = (planner: Planner, now: number) => {
  const [held, setHeld] = useState<Omit<Placing, "clash" | "task"> & { readonly id: string }>()
  // Choosing another task, or finishing or removing this one, ends the placing.
  const task = planner.find(held?.id)
  if (
    held?.via === "keyboard" &&
    (task === undefined || task.done || planner.selected?.id !== held.id)
  )
    setHeld(undefined)
  const placing: Placing | undefined =
    held === undefined || task === undefined
      ? undefined
      : {
          task,
          start: held.start,
          via: held.via,
          clash: clashAt(planner.tasks, task.id, held.start, task.minutes),
        }

  const byKeys = placing?.via === "keyboard"
  const start = placing?.start
  useEffect(() => {
    if (!byKeys || start === undefined) return
    document.querySelector("[data-placing]")?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: motionIsReduced() ? "auto" : "smooth",
    })
  }, [byKeys, start])

  const cancel = () => {
    if (placing === undefined) return
    setHeld(undefined)
    planner.say(`${placing.task.title} stays where it was`)
    focusOn(taskSelector(placing.task.id))
  }
  const moveTo = (wanted: number) => {
    if (placing === undefined) return
    setHeld({
      id: placing.task.id,
      via: "keyboard",
      start: clamp(snap(wanted), DAY_START, lastStart(placing.task.minutes)),
    })
  }
  const commit = () => {
    if (placing === undefined) return
    if (placing.clash !== undefined) {
      planner.say(clashText(placing.clash))
      return
    }
    planner.place(placing.task.id, placing.start)
    setHeld(undefined)
    focusOn(taskSelector(placing.task.id))
  }

  return {
    placing,
    /** Shows the preview at the first place where the task fits, and moves the focus onto it. */
    begin: (id: string) => {
      const subject = planner.find(id)
      if (subject === undefined) return
      const first = firstFit(planner.tasks, id, subject.minutes, subject.start ?? snap(now + 7))
      if (first === null) {
        planner.toast("No room left today", `${subject.title} needs a longer gap than the day has.`)
        return
      }
      planner.select(id)
      setHeld({ id, start: first, via: "keyboard" })
      focusOn("[data-placing]")
    },
    hold: (id: string, at: number) => setHeld({ id, start: at, via: "pointer" }),
    release: () => setHeld(undefined),
    moveTo,
    cancel,
    commit,
    /** Makes the preview a slider over the hours of the day. */
    sliderProps:
      placing === undefined || placing.via === "pointer"
        ? {}
        : {
            role: "slider" as const,
            tabIndex: 0,
            "data-placing": "",
            "aria-label": `Start of ${placing.task.title}`,
            "aria-valuemin": DAY_START,
            "aria-valuemax": lastStart(placing.task.minutes),
            "aria-valuenow": placing.start,
            "aria-valuetext": `${clockSpan(placing.start, placing.task.minutes)}, ${
              placing.clash === undefined ? "free" : `taken by ${placing.clash.title}`
            }`,
            onKeyDown: (event: KeyboardEvent) => {
              const steps: Readonly<Record<string, number>> = {
                ArrowLeft: -STEP,
                ArrowUp: -STEP,
                ArrowRight: STEP,
                ArrowDown: STEP,
                PageUp: -60,
                PageDown: 60,
              }
              const step = steps[event.key]
              if (step !== undefined) moveTo(placing.start + step)
              else if (event.key === "Home") moveTo(DAY_START)
              else if (event.key === "End") moveTo(lastStart(placing.task.minutes))
              else if (event.key === "Enter" || event.key === " ") commit()
              else if (event.key === "Escape") cancel()
              else return
              event.preventDefault()
              event.stopPropagation()
            },
          },
  }
}

export type Placement = ReturnType<typeof usePlacement>

/** Why a task cannot be put down where it is. */
export const clashText = (clash: PlacedTask) =>
  `${clash.title} is there until ${clockTime(clash.start + clash.minutes)}`

interface Point {
  readonly x: number
  readonly y: number
}

export interface Dragged {
  readonly task: Task
  readonly width: number
  readonly height: number
}

interface DragOptions {
  /** The minute of the day under a point of the window, or null off the timeline. */
  readonly minuteAt: (point: Point) => number | null
  /** Where the pointer holds a task that comes from the list: at its first minute or its middle. */
  readonly anchor: "start" | "middle"
  /** How far, in minutes, a taken slot may push the task to the nearest free one. */
  readonly reach: number
  /** The list a scheduled task can be dropped on to take it off the timeline. */
  readonly list?: RefObject<HTMLElement | null>
  /** The part that scrolls when the pointer nears its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  /** Where on the ghost the pointer holds it, when that is not where the task was grabbed. */
  readonly grip?: Point
  /** How a dropped task moves from the pointer into its slot. */
  readonly settle?: KeyframeAnimationOptions
}

const HOLD_MS = 220
const EDGE = 56

/** The ghost follows the pointer outside React, so a move never waits for a render. */
const moveGhost = (ghost: HTMLElement | null, point: Point, grab: Point) => {
  if (ghost !== null)
    ghost.style.transform = `translate3d(${point.x - grab.x}px, ${point.y - grab.y}px, 0)`
}

/** Moves a freshly placed task from where it was let go into its slot. */
const settleFrom = (from: DOMRect, id: string, options: KeyframeAnimationOptions) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target = document.querySelector(`[data-slot-of="${id}"]`)
      if (target === null || motionIsReduced()) return
      const to = target.getBoundingClientRect()
      target.animate(
        [
          { translate: `${from.x - to.x}px ${from.y - to.y}px`, zIndex: 5 },
          { translate: "0px 0px", zIndex: 5 },
        ],
        options,
      )
    }),
  )
}

/** Dragging tasks with a pointer: at once with a mouse, after a short hold with a finger. */
export const useDrag = (planner: Planner, placement: Placement, options: DragOptions) => {
  const [dragged, setDragged] = useState<Dragged>()
  const ghost = useRef<HTMLDivElement | null>(null)
  const place = useRef<{ point: Point; grab: Point }>({
    point: { x: 0, y: 0 },
    grab: { x: 0, y: 0 },
  })
  const live = useRef({ planner, placement, options })
  useEffect(() => {
    live.current = { planner, placement, options }
  })

  const begin = (event: ReactPointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || !event.isPrimary) return
    if ((event.target as Element).closest("[data-no-drag]") !== null) return
    const touch = event.pointerType !== "mouse"
    const from: Point = { x: event.clientX, y: event.clientY }
    const box = event.currentTarget.getBoundingClientRect()
    const grab = options.grip ?? { x: from.x - box.x, y: from.y - box.y }
    const held = options.minuteAt(from)
    const grabMinutes =
      task.start !== null && held !== null
        ? clamp(held - task.start, 0, task.minutes)
        : options.anchor === "start"
          ? STEP / 2
          : task.minutes / 2
    let active = false
    let landing: { start: number; free: boolean } | null = null
    let frame = 0
    let hold = 0

    const update = (point: Point) => {
      const { options: now, placement: spot, planner: plan } = live.current
      const minute = now.minuteAt(point)
      if (minute === null) {
        landing = null
        spot.release()
        return
      }
      const wanted = clamp(snap(minute - grabMinutes), DAY_START, lastStart(task.minutes))
      const near = nearestFit(plan.tasks, task.id, task.minutes, wanted, now.reach)
      const start = near ?? wanted
      if (landing?.start === start) return
      landing = { start, free: near !== undefined }
      spot.hold(task.id, start)
    }
    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const area = live.current.options.scroller?.current
      if (area === null || area === undefined) return
      const { point } = place.current
      const edges = area.getBoundingClientRect()
      const inside =
        point.x > edges.left &&
        point.x < edges.right &&
        point.y > edges.top &&
        point.y < edges.bottom
      if (!inside) return
      const push = (value: number, low: number, high: number) =>
        value < low + EDGE
          ? -(low + EDGE - value) / 5
          : value > high - EDGE
            ? (value - high + EDGE) / 5
            : 0
      const x = area.scrollWidth > area.clientWidth ? push(point.x, edges.left, edges.right) : 0
      const y = area.scrollHeight > area.clientHeight ? push(point.y, edges.top, edges.bottom) : 0
      if (x === 0 && y === 0) return
      area.scrollBy({ left: x, top: y, behavior: "instant" })
      update(point)
    }
    const activate = () => {
      active = true
      document.documentElement.dataset["dragging"] = ""
      setDragged({ task, width: box.width, height: box.height })
      place.current = { point: from, grab }
      planner.select(task.id)
      frame = requestAnimationFrame(scroll)
    }
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return
      const point: Point = { x: next.clientX, y: next.clientY }
      const far = Math.hypot(point.x - from.x, point.y - from.y)
      if (!active) {
        if (touch) {
          if (far > 8) end()
          return
        }
        if (far < 5) return
        activate()
      }
      next.preventDefault()
      place.current = { point, grab }
      moveGhost(ghost.current, point, grab)
      update(point)
    }
    const still = (touchEvent: TouchEvent) => {
      if (active && touchEvent.cancelable) touchEvent.preventDefault()
    }
    const swallow = (click: MouseEvent) => {
      click.preventDefault()
      click.stopPropagation()
    }
    const end = () => {
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", abandon)
      window.removeEventListener("touchmove", still)
      window.removeEventListener("keydown", escape, true)
      delete document.documentElement.dataset["dragging"]
      if (active) {
        setDragged(undefined)
        live.current.placement.release()
        window.addEventListener("click", swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener("click", swallow, true), 50)
      }
      active = false
    }
    const abandon = () => end()
    const escape = (key: globalThis.KeyboardEvent) => {
      if (key.key !== "Escape" || !active) return
      key.preventDefault()
      key.stopPropagation()
      end()
    }
    const up = () => {
      if (!active) return end()
      const { planner: plan, options: now } = live.current
      const box2 = ghost.current?.getBoundingClientRect()
      const { point } = place.current
      const list = now.list?.current?.getBoundingClientRect()
      const onList =
        list !== undefined &&
        point.x > list.left &&
        point.x < list.right &&
        point.y > list.top &&
        point.y < list.bottom
      const target = landing
      end()
      if (target?.free === true) {
        plan.place(task.id, target.start)
        if (box2 !== undefined && now.settle !== undefined) settleFrom(box2, task.id, now.settle)
        return
      }
      if (target !== null) {
        const clash = clashAt(plan.tasks, task.id, target.start, task.minutes)
        if (clash !== undefined) plan.toast("That time is taken", `${clashText(clash)}.`)
      } else if (onList && task.start !== null) plan.unplace(task.id)
    }

    if (touch)
      hold = window.setTimeout(() => {
        activate()
        update(from)
      }, HOLD_MS)
    window.addEventListener("pointermove", move, { passive: false })
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", abandon)
    window.addEventListener("touchmove", still, { passive: false })
    window.addEventListener("keydown", escape, true)
  }

  return {
    dragged,
    begin,
    /** Give this to the element that follows the pointer. */
    ghostRef: (element: HTMLDivElement | null) => {
      ghost.current = element
      moveGhost(element, place.current.point, place.current.grab)
    },
  }
}

export type Drag = ReturnType<typeof useDrag>
