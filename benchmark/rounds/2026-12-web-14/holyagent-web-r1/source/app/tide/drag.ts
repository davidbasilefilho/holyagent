import type { PointerEvent as ReactPointerEvent } from "react"

import { snap } from "./model"
import { forgetOrigin, prefersStill, rememberOrigin, taskElement } from "./motion"
import type { Tide } from "./store"

/** Where the pointer is, and where in the picked-up element it holds on. */
export interface Hold {
  readonly x: number
  readonly y: number
  readonly grabX: number
  readonly grabY: number
  /** Whether the task was already on the timeline when it was picked up. */
  readonly planned: boolean
}

export interface DragSurface {
  /** The time of day under the pointer in minutes, or null when it is not over the timeline. */
  readonly locate: (hold: Hold) => number | null
  /** The element that scrolls when the pointer nears its edge, and along which axis. */
  readonly scroller?: () => HTMLElement | null
  readonly axis?: "x" | "y"
  /** Where the pointer holds the carried copy of a waiting task, when it differs from the list's. */
  readonly grip?: { readonly x: number; readonly y: number }
  /** Runs when a task is picked up, for example to show the timeline on a phone. */
  readonly onLift?: () => void
}

const MOUSE_SLACK = 5
const TOUCH_SLACK = 10
/** How long a finger rests on a task before it is picked up; a quicker move scrolls. */
const TOUCH_WAIT = 220
const EDGE = 56

let hold: Hold = { x: 0, y: 0, grabX: 0, grabY: 0, planned: false }

const ghost = () => document.querySelector<HTMLElement>("[data-ghost]")

/** Puts the carried copy under the pointer. The copy calls it as it appears. */
export const moveGhost = (element = ghost()) => {
  if (element !== null)
    element.style.transform = `translate3d(${hold.x - hold.grabX}px, ${hold.y - hold.grabY}px, 0)`
}

/** Glides the carried copy back to where the task still is. */
const flyBack = async (id: string) => {
  const element = ghost()
  const home = taskElement(id)?.getBoundingClientRect()
  if (element === null || home === undefined || prefersStill()) return
  await element
    .animate([{}, { transform: `translate3d(${home.left}px, ${home.top}px, 0)`, opacity: 0.4 }], {
      duration: 200,
      easing: "cubic-bezier(0.3, 0, 0.2, 1)",
      fill: "forwards",
    })
    .finished.catch(() => undefined)
}

/**
 * Follows a pointer that went down on a task. A mouse picks the task up after a few pixels and a
 * finger after a short rest, so lists still scroll and presses stay presses. While the task is
 * carried, the store knows the time it is over; letting go places it, returns it to the waiting
 * list or sends it back. `piece` is the part of the element that is carried, when it is not all of
 * it; a pointer that went down beside the piece holds it by its middle.
 */
export const beginDrag = (
  event: ReactPointerEvent<Element>,
  id: string,
  tide: Tide,
  surface: DragSurface,
  piece?: Element,
) => {
  if (event.button !== 0 || !event.isPrimary) return
  if (event.target instanceof Element && event.target.closest("[data-no-drag]") !== null) return
  const task = tide.get().tasks.find((other) => other.id === id)
  if (task === undefined) return
  const box = (piece ?? event.currentTarget).getBoundingClientRect()
  const touch = event.pointerType === "touch"
  const pointer = event.pointerId
  const from = { x: event.clientX, y: event.clientY }
  const control = new AbortController()
  const { signal } = control
  let carrying = false
  let frame = 0
  const planned = task.start !== null
  const grip = planned ? undefined : surface.grip
  const beside = from.x < box.left || from.x > box.right || from.y < box.top || from.y > box.bottom
  hold = {
    ...from,
    grabX: grip?.x ?? (beside ? box.width / 2 : from.x - box.left),
    grabY: grip?.y ?? (beside ? box.height / 2 : from.y - box.top),
    planned,
  }

  const look = () => {
    const under = document.elementFromPoint(hold.x, hold.y)
    const shelf = under?.closest("[data-shelf]") != null
    const raw = shelf ? null : surface.locate(hold)
    tide.hover(raw === null ? null : snap(raw, task.minutes), shelf)
  }

  const scroll = () => {
    const scroller = surface.scroller?.()
    if (scroller != null) {
      const area = scroller.getBoundingClientRect()
      const sideways = surface.axis === "x"
      const inside =
        hold.x > area.left && hold.x < area.right && hold.y > area.top && hold.y < area.bottom
      const near = sideways ? hold.x - area.left : hold.y - area.top
      const far = sideways ? area.right - hold.x : area.bottom - hold.y
      const speed = !inside
        ? 0
        : near < EDGE
          ? (near - EDGE) / 5
          : far < EDGE
            ? (EDGE - far) / 5
            : 0
      if (speed !== 0) {
        scroller.scrollBy(
          sideways ? { left: speed, behavior: "instant" } : { top: speed, behavior: "instant" },
        )
        look()
      }
    }
    frame = requestAnimationFrame(scroll)
  }

  const pickUp = () => {
    carrying = true
    tide.lift(id)
    surface.onLift?.()
    document.documentElement.dataset["carrying"] = ""
    frame = requestAnimationFrame(() => {
      moveGhost()
      look()
      frame = requestAnimationFrame(scroll)
    })
  }

  const wait = touch ? window.setTimeout(pickUp, TOUCH_WAIT) : 0

  const finish = () => {
    window.clearTimeout(wait)
    cancelAnimationFrame(frame)
    control.abort()
    delete document.documentElement.dataset["carrying"]
  }

  const cancel = () => {
    finish()
    if (carrying) void flyBack(id).then(tide.letGo)
  }

  const drop = () => {
    finish()
    if (!carrying) return
    // The press that ends a drag is not a click on what lies under it.
    const swallow = new AbortController()
    window.addEventListener(
      "click",
      (click) => {
        click.preventDefault()
        click.stopPropagation()
      },
      { capture: true, signal: swallow.signal },
    )
    window.setTimeout(() => swallow.abort(), 60)

    const { placing } = tide.get()
    const landed = ghost()?.getBoundingClientRect()
    if (placing?.shelf === true && hold.planned) {
      rememberOrigin(id, landed)
      return tide.unschedule(id)
    }
    if (placing != null && placing.start !== null) {
      rememberOrigin(id, landed)
      if (tide.place(id, placing.start)) return
      forgetOrigin(id)
    }
    void flyBack(id).then(tide.letGo)
  }

  window.addEventListener(
    "pointermove",
    (move) => {
      if (move.pointerId !== pointer) return
      hold = { ...hold, x: move.clientX, y: move.clientY }
      if (carrying) {
        moveGhost()
        return look()
      }
      const distance = Math.hypot(move.clientX - from.x, move.clientY - from.y)
      if (touch && distance > TOUCH_SLACK) finish()
      if (!touch && distance > MOUSE_SLACK) pickUp()
    },
    { signal },
  )
  window.addEventListener(
    "pointerup",
    (up) => {
      if (up.pointerId === pointer) drop()
    },
    { signal },
  )
  window.addEventListener("pointercancel", cancel, { signal })
  window.addEventListener("blur", cancel, { signal })
  window.addEventListener(
    "keydown",
    (key) => {
      if (key.key === "Escape") cancel()
    },
    { signal },
  )
  // Once a finger has picked a task up, moving it must not scroll the page or open a menu.
  window.addEventListener(
    "touchmove",
    (move) => {
      if (carrying && move.cancelable) move.preventDefault()
    },
    { signal, passive: false },
  )
  window.addEventListener("contextmenu", (menu) => touch && menu.preventDefault(), { signal })
}
