"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { isMotionReduced } from "./motion"
import { usePlanner } from "./planner"
import { blockerOf, nearestFit } from "./state"
import { DAY_END, formatTime, snap } from "./time"

/** What a drag currently means: where the task would land, and what is in the way. */
export interface Drag {
  readonly task: Task
  /** The start it would take, or null while the pointer is away from the timeline. */
  readonly start: number | null
  readonly blocker: Task | undefined
  /** The pointer is over the list of waiting tasks. */
  readonly overShelf: boolean
}

interface Options {
  /** The minute of the day under a point, or null when the point is off the timeline. */
  readonly minuteAt: (x: number, y: number) => number | null
  readonly shelf?: RefObject<HTMLElement | null>
  /** The element that scrolls when the pointer nears its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** The size of the floating copy when it is not the lifted element's own; it centers on the pointer. */
  readonly copy?: (task: Task) => { readonly width: number; readonly height: number }
  /** How far a drop may slide to the nearest free start, in minutes. */
  readonly reach?: number
  readonly onLift?: (task: Task) => void
  /** How a refused drop returns to where it was lifted. */
  readonly back?: KeyframeAnimationOptions
}

const EDGE = 56
const HOLD_MS = 220
const SLOP = 5

/** The part of a drag that changes with every pointer move and is written straight to the page. */
interface Lift {
  readonly task: Task
  readonly rect: DOMRect
  readonly fromX: number
  readonly fromY: number
  /** Minutes between the start of the task and the pointer. */
  readonly grab: number
  x: number
  y: number
  active: boolean
  current: Drag | null
}

/**
 * Drags tasks with a mouse, a pen or a finger. A finger holds a task for a moment before it lifts,
 * so a swipe still scrolls; on an element marked `data-grip` it lifts at once. The floating copy
 * follows the pointer without a render, and only a change of landing place reaches React.
 */
export const useTaskDrag = (options: Options) => {
  const planner = usePlanner()
  const [drag, setDrag] = useState<Drag | null>(null)
  const lift = useRef<Lift | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const latest = useRef({ options, planner })
  const end = useRef<(() => void) | null>(null)

  useEffect(() => {
    latest.current = { options, planner }
  })
  useEffect(() => () => end.current?.(), [])

  const paint = () => {
    const held = lift.current
    if (held === null || layer.current === null) return
    layer.current.style.translate = `${held.x - held.fromX}px ${held.y - held.fromY}px`
  }

  const locate = () => {
    const held = lift.current
    if (held === null) return
    const { options: now, planner: day } = latest.current
    const { task, x, y } = held
    const box = now.shelf?.current?.getBoundingClientRect()
    const overShelf =
      box !== undefined &&
      box.width > 0 &&
      x >= box.left &&
      x <= box.right &&
      y >= box.top &&
      y <= box.bottom
    const minute = overShelf ? null : now.minuteAt(x, y)
    const last = DAY_END - task.duration
    const wanted =
      minute === null ? null : Math.min(Math.max(snap(minute - held.grab), day.dayStart), last)
    const start =
      wanted === null
        ? null
        : (nearestFit(day.tasks, task, wanted, now.reach ?? 0, day.dayStart) ?? wanted)
    const blocker = start === null ? undefined : blockerOf(day.tasks, task.id, start, task.duration)
    const before = held.current
    if (
      before !== null &&
      before.start === start &&
      before.overShelf === overShelf &&
      before.blocker?.id === blocker?.id
    )
      return
    held.current = { task, start, blocker, overShelf }
    setDrag(held.current)
  }

  const onPointerDown = (task: Task) => (event: ReactPointerEvent) => {
    const target = event.target as Element
    if (event.button !== 0 || lift.current !== null || target.closest("[data-no-drag]")) return
    const element = event.currentTarget
    const size = options.copy?.(task)
    const rect =
      size === undefined
        ? element.getBoundingClientRect()
        : new DOMRect(
            event.clientX - size.width / 2,
            event.clientY - size.height / 2,
            size.width,
            size.height,
          )
    const touch = event.pointerType === "touch"
    const grip = target.closest("[data-grip]") !== null
    const minute = task.start === null ? null : options.minuteAt(event.clientX, event.clientY)
    const { pointerId } = event
    const held: Lift = {
      task,
      rect,
      fromX: event.clientX,
      fromY: event.clientY,
      grab: minute === null || task.start === null ? 7 : minute - task.start,
      x: event.clientX,
      y: event.clientY,
      active: false,
      current: null,
    }
    lift.current = held
    let frame = 0
    let hold = 0

    const scroll = () => {
      const { scroller, axis = "y" } = latest.current.options
      const box = scroller?.current
      if (box) {
        const { left, right, top, bottom } = box.getBoundingClientRect()
        const [at, low, high] = axis === "y" ? [held.y, top, bottom] : [held.x, left, right]
        const across =
          axis === "y" ? held.x >= left && held.x <= right : held.y >= top && held.y <= bottom
        const push = Math.max(0, low + EDGE - at) - Math.max(0, at - (high - EDGE))
        if (across && push !== 0) {
          const step = -Math.sign(push) * Math.min(14, Math.abs(push) / 4)
          box.scrollBy({ [axis === "y" ? "top" : "left"]: step, behavior: "instant" })
          locate()
        }
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      held.active = true
      document.documentElement.dataset["dragging"] = ""
      latest.current.options.onLift?.(task)
      locate()
      frame = requestAnimationFrame(scroll)
    }

    const finish = () => {
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("touchmove", still)
      window.removeEventListener("contextmenu", still)
      delete document.documentElement.dataset["dragging"]
      end.current = null
    }

    const clear = () => {
      lift.current = null
      setDrag(null)
    }

    /** Sends the floating copy back to where it was lifted, then lets go of it. */
    const giveBack = () => {
      finish()
      const copy = layer.current
      if (!held.active || copy === null || isMotionReduced()) return clear()
      copy
        .animate([{ translate: copy.style.translate }, { translate: "0px 0px" }], {
          duration: 220,
          easing: "ease-out",
          fill: "forwards",
          ...latest.current.options.back,
        })
        .finished.then(clear, clear)
    }

    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      held.x = moved.clientX
      held.y = moved.clientY
      if (!held.active) {
        const far = Math.hypot(held.x - held.fromX, held.y - held.fromY) > SLOP
        if (!far) return
        // A finger that moves before the hold is over is scrolling.
        if (touch && !grip) {
          finish()
          lift.current = null
          return
        }
        begin()
      }
      paint()
      locate()
    }

    const up = (released: PointerEvent) => {
      if (released.pointerId !== pointerId) return
      if (!held.active) {
        finish()
        lift.current = null
        return
      }
      // The release would otherwise count as a click on what lies under the pointer.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 50)

      const { planner: day } = latest.current
      const landing = held.current
      const copy = layer.current?.getBoundingClientRect() ?? rect
      if (landing?.overShelf === true && task.start !== null) {
        finish()
        day.drop(task.id, null, copy)
        clear()
      } else if (landing?.start != null && landing.blocker === undefined) {
        finish()
        day.drop(task.id, landing.start, copy)
        clear()
      } else {
        if (landing?.start != null && landing.blocker !== undefined)
          day.notify(
            `${task.title} does not fit at ${formatTime(landing.start)}: it overlaps ${landing.blocker.title}`,
          )
        giveBack()
      }
    }

    const cancel = (lost: PointerEvent) => {
      if (lost.pointerId === pointerId) giveBack()
    }

    const key = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !held.active) return
      pressed.stopPropagation()
      giveBack()
    }

    /** Keeps a touch drag from scrolling the page or opening the browser's menu. */
    const still = (touched: Event) => {
      if (held.active && touched.cancelable) touched.preventDefault()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("touchmove", still, { passive: false })
    window.addEventListener("contextmenu", still)
    end.current = finish
    if (touch && !grip) hold = window.setTimeout(begin, HOLD_MS)
  }

  /** Puts the floating copy exactly over the element that was lifted. */
  const setLayer = (element: HTMLDivElement | null) => {
    layer.current = element
    const held = lift.current
    if (element === null || held === null) return
    element.style.left = `${held.rect.left}px`
    element.style.top = `${held.rect.top}px`
    element.style.width = `${held.rect.width}px`
    element.style.height = `${held.rect.height}px`
    paint()
  }

  return { drag, layerRef: setLayer, onPointerDown }
}
