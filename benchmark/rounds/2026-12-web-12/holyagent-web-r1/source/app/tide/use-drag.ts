import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef } from "react"

import type { Task } from "./model"
import type { TideStore } from "./store"

const LIFT_DISTANCE = 5
const LONG_PRESS_MS = 240
const EDGE = 56

export interface DragOptions {
  /** The minute of the day under a point, or null when the point is off the timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** Whether a point is over the list of waiting tasks, where a scheduled task may be put back. */
  readonly overShelf?: (x: number, y: number) => boolean
  /** The part that scrolls while a task is held near its edge. */
  readonly scroller?: () => HTMLElement | null
  readonly axis?: "x" | "y"
  /** Called as a task leaves its place, such as to bring the timeline into view on a phone. */
  readonly onLift?: (task: Task) => void
  /** `element` keeps the size and the grip of what was picked up, `center` hangs it on the pointer. */
  readonly ghost?: "element" | "center"
  /** How a task moves from where it was let go to where it rests. */
  readonly settle: { readonly duration: number; readonly easing: string }
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const elementOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-task-el="${CSS.escape(id)}"]`)

/** The part of a task that is drawn where the task is, when its element is only a row to hang it on. */
const boxOf = (element: Element) =>
  (element.querySelector("[data-task-body]") ?? element).getBoundingClientRect()

/** Brings a timeline that is partly off a phone's screen into view for the task in hand. */
export const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView({
    behavior: reducedMotion() ? "instant" : "smooth",
    block: "nearest",
    inline: "nearest",
  })

/** Whether a point is inside an element that is showing. */
export const isInside = (element: Element | null, x: number, y: number) => {
  if (element === null) return false
  const box = element.getBoundingClientRect()
  return box.width > 0 && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

/**
 * Dragging tasks with a pointer: a mouse lifts a task after a few pixels, a finger after a short
 * press so that a swipe still scrolls. The preview lives in the store; the ghost under the pointer
 * is moved without a render, so it keeps up with the hand.
 */
export const useTaskDrag = (store: TideStore, options: DragOptions) => {
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })
  const ghost = useRef<HTMLElement | null>(null)
  const hold = useRef({ x: 0, y: 0, dx: 0, dy: 0, width: 0, height: 0 })
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])

  const moveGhost = useCallback(() => {
    const node = ghost.current
    if (node === null) return
    const { x, y, dx, dy, width, height } = hold.current
    if (latest.current.ghost === "center") {
      node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`
      return
    }
    node.style.width = `${width}px`
    node.style.height = `${height}px`
    node.style.transform = `translate3d(${x - dx}px, ${y - dy}px, 0)`
  }, [])

  const ghostRef = useCallback(
    (node: HTMLElement | null) => {
      ghost.current = node
      moveGhost()
    },
    [moveGhost],
  )

  /** Plays a task from where it was to where the last change put it. */
  const settleFrom = (id: string, from: DOMRect | undefined) => {
    if (from === undefined || from.width === 0 || reducedMotion()) return
    const { settle } = latest.current
    requestAnimationFrame(() => {
      const element = elementOf(id)
      if (element === null) return
      const to = boxOf(element)
      if (to.width === 0) return
      const x = from.left + from.width / 2 - (to.left + to.width / 2)
      const y = from.top + from.height / 2 - (to.top + to.height / 2)
      if (Math.abs(x) + Math.abs(y) < 2) return
      element.animate(
        [
          { translate: `${x}px ${y}px`, zIndex: 5 },
          { translate: "0px 0px", zIndex: 5 },
        ],
        { duration: settle.duration, easing: settle.easing },
      )
    })
  }

  /** Where a task is on the page now, to animate it from there after a change. */
  const rectOf = (id: string) => {
    const element = elementOf(id)
    return element === null ? undefined : boxOf(element)
  }

  /** The handler that lets a task be picked up. */
  const lift = (task: Task) => (event: ReactPointerEvent<Element>) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (event.target instanceof Element && event.target.closest("[data-no-drag]") !== null) return
    const { pointerId, clientX: startX, clientY: startY } = event
    const touch = event.pointerType !== "mouse"
    const box = (elementOf(task.id) ?? event.currentTarget).getBoundingClientRect()
    const under = task.start === null ? null : latest.current.locate(startX, startY)
    const grip = under === null || task.start === null ? 0 : under - task.start
    let active = false
    let press = 0
    let frame = 0

    const update = () => {
      const { x, y } = hold.current
      const minute = latest.current.locate(x, y)
      store.hold(minute === null ? null : minute - grip)
    }
    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const element = latest.current.scroller?.() ?? null
      if (element === null) return
      const { x, y } = hold.current
      if (!isInside(element, x, y)) return
      const edges = element.getBoundingClientRect()
      const horizontal = latest.current.axis === "x"
      const before = horizontal ? x - edges.left : y - edges.top
      const after = horizontal ? edges.right - x : edges.bottom - y
      const speed = before < EDGE ? before - EDGE : after < EDGE ? EDGE - after : 0
      if (speed === 0) return
      element.scrollBy({
        [horizontal ? "left" : "top"]: speed / 5,
        behavior: "instant",
      })
      update()
    }
    const begin = () => {
      active = true
      hold.current = {
        ...hold.current,
        dx: startX - box.left,
        dy: startY - box.top,
        width: box.width,
        height: box.height,
      }
      window.getSelection()?.removeAllRanges()
      document.documentElement.dataset["dragging"] = ""
      store.pickUp(task.id, "pointer")
      latest.current.onLift?.(task)
      update()
      frame = requestAnimationFrame(scroll)
    }
    const end = () => {
      window.clearTimeout(press)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("touchmove", onTouch)
      window.removeEventListener("contextmenu", onMenu)
      cleanup.current = null
    }
    const letGo = () => {
      const from = ghost.current?.getBoundingClientRect()
      end()
      return from
    }
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return
      hold.current = { ...hold.current, x: move.clientX, y: move.clientY }
      const distance = Math.hypot(move.clientX - startX, move.clientY - startY)
      if (!active) {
        if (touch && distance > 9) return end()
        if (touch || distance < LIFT_DISTANCE) return
        begin()
      }
      moveGhost()
      update()
    }
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return
      if (!active) return end()
      // The press that ends a drag is not a click on what lies under it.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 60)
      const from = letGo()
      const start = store.getState().placing?.start ?? null
      if (start !== null) {
        if (!store.place(task.id, start)) store.cancelPlacing()
      } else if (task.start !== null && latest.current.overShelf?.(up.clientX, up.clientY) === true)
        store.unschedule(task.id)
      else store.cancelPlacing()
      settleFrom(task.id, from)
    }
    const onCancel = () => {
      if (!active) return end()
      const from = letGo()
      store.cancelPlacing()
      settleFrom(task.id, from)
    }
    const onKey = (key: KeyboardEvent) => {
      if (!active || key.key !== "Escape") return
      key.preventDefault()
      key.stopPropagation()
      onCancel()
    }
    const onTouch = (move: TouchEvent) => {
      if (active) move.preventDefault()
    }
    const onMenu = (menu: Event) => {
      if (touch) menu.preventDefault()
    }

    cleanup.current?.()
    cleanup.current = end
    hold.current = { ...hold.current, x: startX, y: startY }
    if (touch) press = window.setTimeout(begin, LONG_PRESS_MS)
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("touchmove", onTouch, { passive: false })
    window.addEventListener("contextmenu", onMenu)
  }

  return { lift, ghostRef, settleFrom, rectOf }
}

export type TaskDrag = ReturnType<typeof useTaskDrag>
