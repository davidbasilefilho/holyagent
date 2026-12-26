"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { prefersStill, type Tide } from "./use-tide"

/** A task under the pointer: the size it was picked up at, for the copy that follows the pointer. */
export interface Held {
  readonly id: string
  readonly width: number
  readonly height: number
}

interface Options {
  readonly tide: Tide
  /** The time a task held at a point of the screen has, or null when it is off the timeline. */
  readonly locate: (x: number, y: number, task: Task) => number | null
  /** The timeline's scroll box, which scrolls when a task is held near its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Whether the page scrolls too when a task is held near the top or bottom of the window. */
  readonly scrollsPage?: boolean
  /** How a dropped task travels from the pointer to its place. */
  readonly settle?: KeyframeAnimationOptions
  /** Where the pointer holds the copy; without it, where it took hold of the element. */
  readonly hold?: { readonly x: number; readonly y: number }
  readonly onPickUp?: (task: Task) => void
  readonly onDrop?: (task: Task) => void
}

const THRESHOLD = 5
const EDGE = 56
const TOP_SPEED = 14

const edgeSpeed = (at: number, low: number, high: number) => {
  if (at < low + EDGE) return -TOP_SPEED * Math.min(1, (low + EDGE - at) / EDGE)
  if (at > high - EDGE) return TOP_SPEED * Math.min(1, (at - high + EDGE) / EDGE)
  return 0
}

/** Slides the control of a task from where the pointer let go to where it now is. */
const settleFrom = (id: string, from: DOMRect, options: KeyframeAnimationOptions) => {
  requestAnimationFrame(() => {
    const element = document.querySelector(`[data-task="${id}"]`)
    if (element === null || prefersStill()) return
    const to = element.getBoundingClientRect()
    if (to.width === 0) return
    element.animate(
      [{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0 0" }],
      options,
    )
  })
}

/**
 * Dragging a task with the pointer. The copy that follows the pointer is moved by hand, outside of
 * React, so a drag stays smooth; React only hears when the task would land somewhere else. A touch
 * drags from an element marked `data-grip` only, so everything else still scrolls.
 */
export function useDrag(options: Options) {
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })

  const [held, setHeld] = useState<Held | null>(null)
  const copy = useRef<HTMLDivElement>(null)
  const point = useRef({ x: 0, y: 0, grabX: 0, grabY: 0 })

  const moveCopy = () => {
    const { x, y, grabX, grabY } = point.current
    if (copy.current !== null)
      copy.current.style.transform = `translate3d(${x - grabX}px, ${y - grabY}px, 0)`
  }

  // The copy is drawn after the drag began: put it under the pointer before it is painted.
  useLayoutEffect(moveCopy, [held])

  const pickUp = (event: ReactPointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return
    if (event.pointerType === "touch" && event.target.closest("[data-grip]") === null) return
    if (event.target.closest("[data-no-drag]") !== null) return

    const element = event.currentTarget
    const { pointerId, clientX, clientY } = event
    const box = element.getBoundingClientRect()
    const at = task.start === null ? null : latest.current.locate(clientX, clientY, task)
    const grabbed = at === null || task.start === null ? 0 : at - task.start
    let dragging = false
    let frame = 0

    const aim = () => {
      const { x, y } = point.current
      const time = latest.current.locate(x, y, task)
      latest.current.tide.aim(time === null ? null : time - grabbed)
    }

    const scroll = () => {
      const { scroller, axis = "y", scrollsPage = false } = latest.current
      const { x, y } = point.current
      const area = scroller?.current
      if (area) {
        const bounds = area.getBoundingClientRect()
        const inside = axis === "y" ? x > bounds.left && x < bounds.right : y > bounds.top - EDGE
        const speed =
          axis === "y"
            ? edgeSpeed(y, bounds.top, bounds.bottom)
            : edgeSpeed(x, bounds.left, bounds.right)
        if (inside && speed !== 0) {
          area.scrollBy({ [axis === "y" ? "top" : "left"]: speed, behavior: "instant" })
          aim()
        }
      }
      if (scrollsPage) {
        const speed = edgeSpeed(y, 0, window.innerHeight)
        if (speed !== 0) {
          window.scrollBy({ top: speed, behavior: "instant" })
          aim()
        }
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      dragging = true
      const { hold } = latest.current
      point.current.grabX = hold?.x ?? clientX - box.left
      point.current.grabY = hold?.y ?? clientY - box.top
      // The root holds the pointer, so the drag outlives whatever a vision redraws under it.
      document.documentElement.setPointerCapture(pointerId)
      document.documentElement.style.cursor = "grabbing"
      latest.current.tide.pickUp(task.id, "pointer")
      latest.current.onPickUp?.(task)
      setHeld({ id: task.id, width: box.width, height: box.height })
      frame = requestAnimationFrame(scroll)
    }

    const end = () => {
      cancelAnimationFrame(frame)
      document.documentElement.style.cursor = ""
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey, true)
      setHeld(null)
    }

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return
      point.current.x = move.clientX
      point.current.y = move.clientY
      if (!dragging) {
        if (Math.hypot(move.clientX - clientX, move.clientY - clientY) < THRESHOLD) return
        begin()
      }
      moveCopy()
      aim()
    }

    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return
      if (dragging) {
        const { tide, settle, onDrop } = latest.current
        // The click that follows a drag is not a click on the task.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, true), 0)

        const from = copy.current?.getBoundingClientRect()
        const overPool = document
          .elementsFromPoint(up.clientX, up.clientY)
          .some((under) => under.closest("[data-pool]") !== null)
        if (overPool) tide.shelve(task.id)
        else tide.land()
        onDrop?.(task)
        if (from !== undefined && settle !== undefined) settleFrom(task.id, from, settle)
      }
      end()
    }

    const onCancel = () => {
      if (dragging) latest.current.tide.letGo()
      end()
    }

    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !dragging) return
      key.stopPropagation()
      onCancel()
    }

    point.current = { x: clientX, y: clientY, grabX: 0, grabY: 0 }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey, true)
  }

  return {
    held,
    /** The ref of the copy that follows the pointer. */
    copy,
    /** The handler that lets an element pick `task` up. */
    grab: (task: Task) => ({
      onPointerDown: (event: ReactPointerEvent<Element>) => pickUp(event, task),
      onDragStart: (event: { readonly preventDefault: () => void }) => event.preventDefault(),
    }),
  }
}
