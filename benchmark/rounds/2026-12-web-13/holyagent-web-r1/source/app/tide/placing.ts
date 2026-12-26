"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { clashAt, nearestFree, nextFree, type Tide } from "./store"
import { clamp, clock, DAY_END, snap, span, STEP } from "./time"

/** A task on its way to a place in the day. */
export interface Placing {
  readonly task: Task
  readonly by: "pointer" | "keys"
  /** Where it would start if it were put down now, or null while it is over no time. */
  readonly start: number | null
  /** What is in the way at that start; the task cannot be put down there. */
  readonly clash: Task | null
  /** Whether the pointer holds it over the list of waiting tasks. */
  readonly overList: boolean
}

export interface PlacingOptions {
  /** The root of the vision: focus and landing blocks are looked up inside it. */
  readonly root: RefObject<HTMLElement | null>
  /** The time under a point, or null when the point is off the timeline. `grab` is how far into
   * the task, in minutes, the pointer took hold of it. */
  readonly timeAt: (x: number, y: number, grab: number) => number | null
  /** The list of waiting tasks: dropping a scheduled task on it takes it off the day. */
  readonly list: RefObject<HTMLElement | null>
  /** Whether a taken start always shows as a clash, instead of moving to a free one close by. */
  readonly strict?: boolean
  /** The element that scrolls when a drag nears its edge, and the way it scrolls. */
  readonly scroller?: { readonly ref: RefObject<HTMLElement | null>; readonly axis: "x" | "y" }
  /** How a dropped block travels from the pointer to its place. */
  readonly landing?: { readonly duration: number; readonly easing: string }
  readonly onBegin?: (by: "pointer" | "keys") => void
}

const THRESHOLD = 5
const HOLD_MS = 260
const EDGE = 56
/** How far, in minutes, a preview may stand from where the pointer asked for it. */
const NEARBY = 60

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Focuses the first of the selectors found (and shown) in `root`, once React has painted. */
export const focusIn = (root: HTMLElement | null, ...selectors: ReadonlyArray<string>) => {
  requestAnimationFrame(() => {
    for (const selector of selectors)
      for (const element of root?.querySelectorAll<HTMLElement>(selector) ?? [])
        if (element.offsetParent !== null || element instanceof SVGElement) {
          element.focus({ preventScroll: false })
          return
        }
  })
}

/**
 * Where the focus goes when a menu or a panel of actions closes: to the preview when the action
 * started placing a task, nowhere when it opened the form, else back to what opened it.
 */
export const focusAfterActions = (root: HTMLElement | null) => {
  const preview = root?.querySelector<HTMLElement>("[data-preview]")
  if (preview) return preview
  return !root?.querySelector(".dialog")
}

/** Focuses a task wherever it is shown now, or the vision's home control when it is gone. */
export const focusTask = (root: HTMLElement | null, id: string) =>
  focusIn(root, `[data-task="${id}"]`, "[data-home]")

/**
 * Moves tasks into, within and out of the day, by pointer (a drag, or a press and hold on a touch
 * screen) and by keyboard or taps (a preview that the arrow keys move). Both show the same
 * preview, so a vision draws one.
 */
export const usePlacing = (tide: Tide, options: PlacingOptions) => {
  const [placing, setPlacing] = useState<Placing | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const point = useRef({ x: 0, y: 0 })
  const landed = useRef<{ id: string; x: number; y: number } | null>(null)
  const dragged = useRef(false)
  // The latest render's values, for listeners that outlive a render during a drag.
  const live = useRef({ tide, options, placing })
  useLayoutEffect(() => {
    live.current = { tide, options, placing }
  })

  const resolve = (task: Task, wanted: number | null, strict: boolean) => {
    const { tasks, dayStart } = live.current.tide
    if (wanted === null) return { start: null, clash: null }
    // A taken start gives way to a free one close by; one far from the pointer would only confuse.
    const near = strict ? null : nearestFree(tasks, task.id, wanted, task.minutes, dayStart)
    if (near !== null && Math.abs(near - wanted) <= NEARBY) return { start: near, clash: null }
    const start = clamp(snap(wanted), dayStart, DAY_END - task.minutes)
    return { start, clash: clashAt(tasks, task.id, start, task.minutes) }
  }

  const moveGhost = () => {
    const element = ghost.current
    if (element)
      element.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
  }

  // A ghost that has just been drawn starts under the pointer, not at the corner of the page.
  const holding = placing?.by === "pointer"
  useLayoutEffect(() => {
    if (holding) moveGhost()
  }, [holding])

  // The preview takes the focus when the keys drive it, and stays in view as it moves.
  const steered = placing?.by === "keys" ? placing.start : null
  const steering = placing?.by === "keys"
  useEffect(() => {
    if (!steering) return
    live.current.options.root.current
      ?.querySelector<HTMLElement>("[data-preview]")
      ?.focus({ preventScroll: true })
  }, [steering])
  useEffect(() => {
    if (steered === null) return
    live.current.options.root.current?.querySelector("[data-preview]")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
  }, [steered])

  // A block that was dropped travels from where the pointer let go of it to its place.
  useLayoutEffect(() => {
    const from = landed.current
    const { landing, root } = live.current.options
    if (!from || !landing) return
    const block = root.current?.querySelector<HTMLElement>(`[data-block="${from.id}"]`)
    if (!block) return
    landed.current = null
    if (prefersReducedMotion()) return
    const box = block.getBoundingClientRect()
    block.animate(
      [{ transform: `translate(${from.x - box.x}px, ${from.y - box.y}px)` }, { transform: "none" }],
      landing,
    )
  })

  const finish = (dropped: Placing | null) => {
    setPlacing(null)
    if (!dropped) return
    const { task, start, clash, overList, by } = dropped
    const { tide: current, options: now } = live.current
    if (overList) {
      current.unschedule(task.id)
    } else if (start !== null && clash) {
      current.notify({
        title: `${task.title} does not fit at ${clock(start)}`,
        description: `${clash.title} is there until ${clock((clash.start ?? 0) + clash.minutes)}.`,
      })
    } else if (start !== null) {
      current.schedule(task.id, start)
      current.select(task.id)
    }
    if (by === "keys") focusTask(now.root.current, task.id)
  }

  /** Starts placing by keys or taps, on the first place where the task fits. */
  const begin = (task: Task) => {
    const { tide: current } = live.current
    const from = task.start ?? Math.ceil(current.minute / STEP) * STEP
    const start = nextFree(current.tasks, task.id, from, task.minutes, current.dayStart)
    if (start === null) {
      current.notify({ title: `No room left today for ${task.title}` })
      return
    }
    setPlacing({ task, by: "keys", start, clash: null, overList: false })
    options.onBegin?.("keys")
  }

  /** Puts a task down at a time that was pointed at, or says what is in the way. */
  const drop = (task: Task, wanted: number) =>
    finish({
      task,
      by: "pointer",
      overList: false,
      ...resolve(task, wanted, options.strict === true),
    })

  const steer = (wanted: number) => {
    if (!placing) return
    setPlacing({ ...placing, ...resolve(placing.task, wanted, options.strict === true) })
  }

  /** Moves by steps; without clashes to show, a step lands on the next free place that way. */
  const nudge = (steps: number) => {
    if (!placing || placing.start === null) return
    const { task, start } = placing
    const { tasks, dayStart } = tide
    const last = DAY_END - task.minutes
    let to = clamp(start + steps * STEP, dayStart, last)
    if (options.strict !== true) {
      const way = Math.sign(steps) * STEP
      while (to >= dayStart && to <= last && clashAt(tasks, task.id, to, task.minutes)) to += way
      if (to < dayStart || to > last) return
    }
    setPlacing({ ...placing, start: to, clash: clashAt(tasks, task.id, to, task.minutes) })
  }

  const cancel = () => {
    const task = placing?.task
    setPlacing(null)
    if (task) focusTask(options.root.current, task.id)
  }

  const commit = () => {
    if (placing?.clash) {
      tide.notify({
        title: `${clock(placing.start ?? 0)} is taken`,
        description: `${placing.clash.title} is there. Choose another time.`,
      })
      return
    }
    finish(placing)
  }

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const steps: Readonly<Record<string, number>> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
      PageDown: 4,
      PageUp: -4,
    }
    const step = steps[event.key]
    if (step !== undefined) nudge(event.shiftKey ? step * 4 : step)
    else if (event.key === "Enter" || event.key === " ") commit()
    else if (event.key === "Escape") cancel()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    task: Task,
    grab: number,
  ) => {
    if (event.button !== 0 || placing) return
    const inner = (event.target as Element).closest("button, a, input, [data-nodrag]")
    if (inner && inner !== event.currentTarget && !inner.hasAttribute("data-grip")) return
    const touch = event.pointerType !== "mouse"
    const origin = { x: event.clientX, y: event.clientY }
    point.current = origin
    dragged.current = false
    let active = false
    let frame = 0
    let current: Placing = { task, by: "pointer", start: null, clash: null, overList: false }

    const locate = () => {
      const { x, y } = point.current
      const now = live.current.options
      const box = now.list.current?.getBoundingClientRect()
      const time = now.timeAt(x, y, grab)
      const overList =
        time === null &&
        box !== undefined &&
        x >= box.left &&
        x <= box.right &&
        y >= box.top &&
        y <= box.bottom
      const next: Placing = {
        ...current,
        ...resolve(task, time, now.strict === true),
        overList: overList && task.start !== null,
      }
      if (
        next.start !== current.start ||
        next.clash?.id !== current.clash?.id ||
        next.overList !== current.overList
      ) {
        current = next
        setPlacing(next)
      }
    }

    // Holding a task near the edge of the timeline scrolls it, faster towards the edge.
    const scroll = () => {
      const { scroller } = live.current.options
      const element = scroller?.ref.current
      if (element && scroller) {
        const box = element.getBoundingClientRect()
        const { x, y } = point.current
        const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
        const [at, low, high] =
          scroller.axis === "y" ? [y, box.top, box.bottom] : [x, box.left, box.right]
        const pull = at < low + EDGE ? at - low - EDGE : at > high - EDGE ? at - high + EDGE : 0
        if (inside && pull !== 0) {
          element.scrollBy(scroller.axis === "y" ? { top: pull / 5 } : { left: pull / 5 })
          locate()
        }
      }
      frame = requestAnimationFrame(scroll)
    }

    const activate = () => {
      active = true
      dragged.current = true
      setPlacing(current)
      live.current.options.onBegin?.("pointer")
      window.getSelection()?.removeAllRanges()
      frame = requestAnimationFrame(scroll)
      locate()
    }

    const hold = touch ? setTimeout(activate, HOLD_MS) : undefined

    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== event.pointerId) return
      point.current = { x: moved.clientX, y: moved.clientY }
      const far = Math.hypot(moved.clientX - origin.x, moved.clientY - origin.y) > THRESHOLD
      if (!active) {
        if (!far) return
        // On a touch screen a quick move is a scroll; only a press and hold picks a task up.
        if (touch) return end(null)
        activate()
      }
      moveGhost()
      locate()
    }
    const end = (dropped: Placing | null) => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", abort)
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("touchmove", still)
      window.removeEventListener("contextmenu", quiet, true)
      if (!active) return
      const box = ghost.current?.firstElementChild?.getBoundingClientRect()
      if (box && dropped && dropped.start !== null && !dropped.clash)
        landed.current = { id: task.id, x: box.x, y: box.y }
      finish(dropped)
      // The click that ends a drag comes right after it; later clicks are real ones.
      setTimeout(() => {
        dragged.current = false
      }, 0)
    }
    const up = (lifted: PointerEvent) => {
      if (lifted.pointerId === event.pointerId) end(active ? current : null)
    }
    const abort = (lost: PointerEvent) => {
      if (lost.pointerId === event.pointerId) end(null)
    }
    const escape = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !active) return
      pressed.preventDefault()
      pressed.stopPropagation()
      end(null)
    }
    const still = (touched: TouchEvent) => {
      if (active) touched.preventDefault()
    }
    const quiet = (menu: Event) => {
      if (touch) menu.preventDefault()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", abort)
    window.addEventListener("keydown", escape, true)
    window.addEventListener("touchmove", still, { passive: false })
    window.addEventListener("contextmenu", quiet, true)
  }

  return {
    placing,
    ghost,
    begin,
    drop,
    steer,
    nudge,
    cancel,
    commit,
    onKeyDown,
    /** Makes an element pick its task up. `grabAt` turns the point it was taken by into minutes. */
    dragProps: (task: Task, grabAt?: (event: ReactPointerEvent) => number) => ({
      "data-draggable": "",
      onPointerDown: (event: ReactPointerEvent<HTMLElement | SVGElement>) =>
        beginDrag(event, task, grabAt ? grabAt(event) : Math.min(task.minutes / 2, 30)),
      onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
      onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
        if (!dragged.current) return
        event.preventDefault()
        event.stopPropagation()
      },
    }),
    /** The semantics of the preview: a slider over the day while the keys drive it. */
    previewProps: (vertical: boolean) => {
      if (!placing || placing.start === null) return {}
      if (placing.by === "pointer") return { "aria-hidden": true } as const
      const text = span(placing.start, placing.task.minutes)
      return {
        "data-preview": "",
        role: "slider",
        tabIndex: 0,
        "aria-label": `Start time for ${placing.task.title}`,
        "aria-orientation": vertical ? "vertical" : "horizontal",
        "aria-valuemin": tide.dayStart,
        "aria-valuemax": DAY_END - placing.task.minutes,
        "aria-valuenow": placing.start,
        "aria-valuetext": placing.clash ? `${text}, taken by ${placing.clash.title}` : text,
        onKeyDown,
      } as const
    },
  }
}

export type PlacingApi = ReturnType<typeof usePlacing>
