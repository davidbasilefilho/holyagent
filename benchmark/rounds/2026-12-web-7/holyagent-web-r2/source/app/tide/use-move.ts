"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"

import { SLOT, type Task } from "./data"
import { glide, prefersCalm } from "./hooks"
import type { Tide } from "./store"
import { clampStart, clashAt, clock, freeStarts, nearestFree, nextFree, snap, span } from "./time"

/** What lies under a point: a minute of the day, the list of waiting tasks, or neither. */
export type Spot = number | "waiting" | null

/** A task on its way somewhere, by pointer or by keyboard, and where it would land now. */
export interface Move {
  readonly task: Task
  readonly by: "pointer" | "keys"
  /** Where it would start if it were put down now; null when that is not on the timeline. */
  readonly start: number | null
  readonly overWaiting: boolean
  /** The task in the way, when the vision refuses overlaps instead of finding the nearest gap. */
  readonly clash: Task | null
}

export interface MoveOptions {
  readonly tide: Tide
  /** Reads the timeline under a point of the viewport. */
  readonly spotAt: (x: number, y: number) => Spot
  /** Whether a taken time gives way to the nearest free one or is refused with a message. */
  readonly onClash: "nearest" | "refuse"
  /** Minutes the up and down arrows move by; the left and right ones always move by a slot. */
  readonly rowStep?: number
  /** The element that scrolls while a task is held near its edge. */
  readonly scroller?: () => HTMLElement | null
  /** How a task travels from the pointer into its place; null when the vision shows that itself. */
  readonly settle: KeyframeAnimationOptions | null
  /** Called when a task is picked up, for a layout that has to show the timeline first. */
  readonly onLift?: () => void
  /** Called when a task goes back to where it was. */
  readonly onCancel?: (task: Task) => void
}

/** How far a mouse travels before a press becomes a drag, and how long a finger rests for one. */
const DRAG_DISTANCE = 5
const HOLD_MS = 240
const EDGE = 56
/** Where the held task hangs from the pointer. */
const HANG = 14

const focusSoon = (selector: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus())

/** Slides the element that now shows a task from where it was let go to where it belongs. */
const settleFrom = (id: string, from: DOMRect, options: KeyframeAnimationOptions) =>
  requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(`[data-task="${id}"]`)
    if (element === null || prefersCalm()) return
    const to = element.getBoundingClientRect()
    if (to.width === 0) return
    const shift = `translate(${from.left - to.left}px, ${from.top - to.top}px)`
    element.animate([{ transform: shift }, { transform: "none" }], options)
  })

/**
 * Moving tasks between the waiting list and the timeline. A vision says what lies under a point and
 * draws the result; this keeps the gesture: a mouse drags a task from anywhere on it, a finger from
 * its handle at once or from its body after a short hold, and the handle pressed by keyboard, touch
 * or click picks the task up for the arrow keys and the buttons of the carry bar.
 */
export const useMove = (options: MoveOptions) => {
  const [move, setMove] = useState<Move | null>(null)
  const latest = useRef({ options, move })
  const ghost = useRef<HTMLElement | null>(null)
  const pointer = useRef({ x: 0, y: 0 })

  useEffect(() => {
    latest.current = { options, move }
  })

  const show = (next: Move | null) => {
    latest.current = { ...latest.current, move: next }
    setMove(next)
  }

  const drawGhost = () => {
    const { x, y } = pointer.current
    if (ghost.current !== null)
      ghost.current.style.transform = `translate(${x - HANG}px, ${y - HANG}px)`
  }

  /** Where a task lands when the start wanted is this one. */
  const landing = (task: Task, wanted: number): Pick<Move, "start" | "clash"> => {
    const { tide, onClash } = latest.current.options
    const start = clampStart(snap(wanted), task.minutes)
    const clash = clashAt(tide.tasks, start, task.minutes, task.id)
    if (clash === null || onClash === "refuse") return { start, clash }
    const free = nearestFree(tide.tasks, start, task.minutes, task.id)
    return free === null ? { start, clash } : { start: free, clash: null }
  }

  /** Puts the task down where it is; true when that changed something. */
  const drop = (held: Move) => {
    const { tide } = latest.current.options
    show(null)
    if (held.overWaiting) {
      tide.unplace(held.task.id)
      return held.task.start !== null
    }
    if (held.start === null) return false
    if (held.clash !== null) {
      const { clash, task, start } = held
      tide.tell(
        `“${task.title}” cannot start at ${clock(start)}: “${clash.title}” is there${
          clash.start === null ? "" : ` from ${span(clash.start, clash.minutes)}`
        }.`,
      )
      return false
    }
    tide.place(held.task.id, held.start)
    return true
  }

  const describe = ({ start, clash, task }: Move) =>
    start === null
      ? ""
      : `${span(start, task.minutes)}${clash === null ? "" : `, taken by ${clash.title}`}`

  const pickUp = (task: Task) => {
    const { tide, onLift } = latest.current.options
    const start = task.start ?? nextFree(tide.tasks, tide.minute, task.minutes, task.id)
    if (start === null) {
      tide.tell("The day has no gap long enough for this task.")
      return
    }
    onLift?.()
    const held: Move = { task, by: "keys", start, overWaiting: false, clash: null }
    show(held)
    tide.speak(
      `Picked up ${task.title}, ${describe(held)}. Arrow keys move it, Enter puts it down, Escape cancels.`,
    )
  }

  const step = (minutes: number) => {
    const { move: held, options: current } = latest.current
    if (held === null || held.start === null) return
    const { task, start } = held
    const { tasks } = current.tide
    const wanted = clampStart(start + minutes, task.minutes)
    const free = freeStarts(tasks, task.minutes, task.id)
    const target =
      current.onClash === "refuse"
        ? wanted
        : minutes > 0
          ? (free.find((entry) => entry >= wanted) ?? start)
          : (free.findLast((entry) => entry <= wanted) ?? start)
    const next = {
      ...held,
      start: target,
      clash: clashAt(tasks, target, task.minutes, task.id),
    }
    show(next)
    current.tide.speak(describe(next))
  }

  const cancel = () => {
    const { move: held, options: current } = latest.current
    if (held === null) return
    show(null)
    current.onCancel?.(held.task)
    current.tide.speak(`${held.task.title} stays where it was.`)
    if (held.by === "keys") focusSoon(`[data-move="${held.task.id}"]`)
  }

  const putDown = () => {
    const held = latest.current.move
    if (held === null) return
    drop(held)
    focusSoon(`[data-move="${held.task.id}"]`)
  }

  const carrying = move?.by === "keys"
  useEffect(() => {
    if (!carrying) return
    const onKey = (event: KeyboardEvent) => {
      const onBar = event.target instanceof Element && event.target.closest("[data-carry]") !== null
      const row = latest.current.options.rowStep ?? SLOT
      const steps: Readonly<Record<string, number>> = {
        ArrowLeft: -SLOT,
        ArrowRight: SLOT,
        ArrowUp: -row,
        ArrowDown: row,
        PageUp: -60,
        PageDown: 60,
      }
      const minutes = steps[event.key]
      if (minutes !== undefined) step(minutes)
      else if (event.key === "Escape") cancel()
      else if (event.key !== "Enter" && event.key !== " ") return
      else if (onBar && !event.repeat) return
      else if (!event.repeat) putDown()
      event.preventDefault()
      event.stopPropagation()
    }
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-carry]") === null) cancel()
    }
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("pointerdown", onPress, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("pointerdown", onPress, true)
    }
    // The handlers read everything that changes through `latest`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [carrying])

  const carriedTo = carrying ? move.start : null
  useEffect(() => {
    if (carriedTo === null) return
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: glide() })
  }, [carriedTo])

  const press = (event: ReactPointerEvent, task: Task) => {
    const target = event.target instanceof Element ? event.target : null
    if (event.button !== 0 || target?.closest("[data-still]")) return
    const { pointerId, pointerType, clientX, clientY } = event
    const onHandle = target?.closest("[data-grip]") != null
    const touch = pointerType !== "mouse"
    const origin = { x: clientX, y: clientY }
    const lead =
      task.start === null
        ? 0
        : (() => {
            const spot = latest.current.options.spotAt(clientX, clientY)
            return typeof spot === "number" ? spot - (task.start ?? spot) : 0
          })()
    let lifted = false
    let frame = 0
    let hold: ReturnType<typeof setTimeout> | undefined

    const follow = () => {
      drawGhost()
      const { x, y } = pointer.current
      const spot = latest.current.options.spotAt(x, y)
      const held = latest.current.move
      const next =
        typeof spot === "number"
          ? { ...landing(task, spot - lead), overWaiting: false }
          : { start: null, clash: null, overWaiting: spot === "waiting" }
      if (
        held === null ||
        held.start !== next.start ||
        held.clash?.id !== next.clash?.id ||
        held.overWaiting !== next.overWaiting
      )
        show({ task, by: "pointer", ...next })
    }

    /** Scrolls the timeline, or the page, while the pointer rests near an edge. */
    const drift = () => {
      const { x, y } = pointer.current
      const box = latest.current.options.scroller?.()
      const area = box?.getBoundingClientRect()
      const pull = (near: number, from: number, to: number) =>
        near < from + EDGE
          ? (near - from - EDGE) / 5
          : near > to - EDGE
            ? (near - to + EDGE) / 5
            : 0
      const inside =
        area !== undefined &&
        x >= area.left &&
        x <= area.right &&
        y >= area.top - EDGE &&
        y <= area.bottom + EDGE
      if (box && area && inside) {
        const sideways = box.scrollWidth > box.clientWidth + 1
        box.scrollBy({
          left: sideways ? pull(x, area.left, area.right) : 0,
          top: sideways ? 0 : pull(y, area.top, area.bottom),
          behavior: "instant",
        })
      }
      window.scrollBy({ top: pull(y, 0, window.innerHeight) / 2, behavior: "instant" })
      follow()
      frame = requestAnimationFrame(drift)
    }

    const lift = () => {
      lifted = true
      document.documentElement.dataset["moving"] = ""
      latest.current.options.onLift?.()
      follow()
      frame = requestAnimationFrame(drift)
    }

    const release = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["moving"]
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("touchmove", onTouch)
      window.removeEventListener("contextmenu", onMenu)
    }

    const finish = (put: boolean) => {
      release()
      if (!lifted) return
      const held = latest.current.move
      const from = ghost.current?.getBoundingClientRect()
      const changed = put && held !== null && drop(held)
      if (!changed) {
        show(null)
        latest.current.options.onCancel?.(task)
      }
      const { settle } = latest.current.options
      if (from !== undefined && settle !== null) settleFrom(task.id, from, settle)
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, true), 0)
    }

    const onMove = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      pointer.current = { x: moved.clientX, y: moved.clientY }
      if (lifted) return
      const far = Math.hypot(moved.clientX - origin.x, moved.clientY - origin.y) > DRAG_DISTANCE
      if (!far) return
      if (touch && !onHandle) release()
      else lift()
    }
    const onUp = (up: PointerEvent) => {
      if (up.pointerId === pointerId) finish(true)
    }
    const onCancel = (gone: PointerEvent) => {
      if (gone.pointerId === pointerId) finish(false)
    }
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !lifted) return
      key.preventDefault()
      key.stopPropagation()
      finish(false)
    }
    const onTouch = (moved: TouchEvent) => {
      if (lifted) moved.preventDefault()
    }
    const onMenu = (menu: Event) => {
      if (touch) menu.preventDefault()
    }

    pointer.current = origin
    if (touch && !onHandle) hold = setTimeout(lift, HOLD_MS)
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("touchmove", onTouch, { passive: false })
    window.addEventListener("contextmenu", onMenu)
  }

  return {
    move,
    step,
    putDown,
    cancel,
    /** For the element that shows a task and can be dragged. */
    taskProps: (task: Task) => ({
      "data-task": task.id,
      "data-held": move?.task.id === task.id ? move.by : undefined,
      onPointerDown: (event: ReactPointerEvent) => press(event, task),
    }),
    /** For the button that picks a task up without dragging. */
    gripProps: (task: Task) => ({
      type: "button" as const,
      "data-grip": "",
      "data-move": task.id,
      "aria-label": `Move ${task.title}`,
      onClick: () => pickUp(task),
    }),
    /** For the element that follows the pointer. */
    ghostRef: (element: HTMLElement | null) => {
      ghost.current = element
      drawGhost()
    },
  }
}

export type Mover = ReturnType<typeof useMove>
