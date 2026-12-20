"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { minutesOfDay } from "../../tide/clock"
import { DAY_START, type Task } from "../../tide/data"
import type { Tide } from "../../tide/store"
import {
  COLUMNS,
  ROWS,
  TILE_MINUTES,
  clampStart,
  clashWith,
  firstFreeFrom,
  lastStart,
  lookFrom,
  nearestFree,
  rangeText,
  startOfTile,
} from "./tiles"

/** Where a moving block would land. */
export type DropTarget =
  | { readonly kind: "grid"; readonly start: number; readonly clash: Task | null }
  | { readonly kind: "tray" }
  | { readonly kind: "none" }

export interface Ghost {
  readonly x: number
  readonly y: number
}

export interface Move {
  readonly id: string
  readonly mode: "pointer" | "keyboard"
  readonly target: DropTarget
  /** Where the floating copy starts, for a pointer drag. */
  readonly ghost: Ghost | null
}

interface PointerSession {
  readonly id: string
  readonly pointerId: number
  readonly x0: number
  readonly y0: number
  /** Which tile of the task the pointer holds. */
  readonly grab: number
  readonly grabX: number
  readonly grabY: number
  pitch: number
  /** Where the pointer last was, for a drag that starts after a hold. */
  lastX: number
  lastY: number
  /** Touch and pen drags wait for a press-and-hold so a swipe can still scroll the page. */
  held: boolean
  active: boolean
  target: DropTarget
}

/** How long a finger rests on a block before the block lifts, and how far it may stray meanwhile. */
const HOLD_MS = 350
const HOLD_SLOP = 8

interface Options {
  readonly tide: Tide
  readonly gridRef: RefObject<HTMLDivElement | null>
  readonly trayRef: RefObject<HTMLElement | null>
  readonly announce: (message: string) => void
  /** Called after a block lands on the grid, to play its pop and restore focus. */
  readonly onLaid: (id: string, viaKeyboard: boolean) => void
  readonly onTray: (id: string, viaKeyboard: boolean) => void
}

const NONE: DropTarget = { kind: "none" }

function sameTarget(a: DropTarget, b: DropTarget): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === "grid" && b.kind === "grid") return a.start === b.start && a.clash === b.clash
  return true
}

function inside(rect: DOMRect, x: number, y: number, margin = 0): boolean {
  return (
    x >= rect.left - margin &&
    x <= rect.right + margin &&
    y >= rect.top - margin &&
    y <= rect.bottom + margin
  )
}

/** The distance between two neighbouring tiles of the grid, measured from the page. */
function measurePitch(grid: HTMLElement | null): number {
  const tiles = grid?.querySelectorAll<HTMLElement>("[data-tile]")
  const first = tiles?.[0]?.getBoundingClientRect()
  const second = tiles?.[1]?.getBoundingClientRect()
  if (first === undefined || second === undefined) return 36
  return Math.max(8, second.left - first.left)
}

/**
 * Moving blocks between the tray and the grid: by pointer drag (one path for mouse, touch and pen)
 * or by keyboard (pick up, arrow keys in quarter-hours and hours, Enter lays, Escape cancels).
 */
export function useMover({ tide, gridRef, trayRef, announce, onLaid, onTray }: Options) {
  const [move, setMove] = useState<Move | null>(null)
  const moveRef = useRef<Move | null>(null)
  const tasksRef = useRef(tide.tasks)
  const session = useRef<PointerSession | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const suppressClick = useRef(false)
  const detach = useRef<(() => void) | null>(null)

  useEffect(() => {
    tasksRef.current = tide.tasks
  })

  useEffect(() => () => detach.current?.(), [])

  const update = (next: Move | null) => {
    moveRef.current = next
    setMove(next)
  }

  const find = (id: string) => tasksRef.current.find((task) => task.id === id) ?? null

  const gridTarget = (task: Task, start: number): DropTarget => {
    const clamped = clampStart(start, task.minutes)
    return {
      kind: "grid",
      start: clamped,
      clash: clashWith(tasksRef.current, task.id, clamped, task.minutes),
    }
  }

  /** The next free start from now (or 09:00 outside the day), for a task leaving the tray. */
  const suggestedStart = (task: Task): number => {
    const from = lookFrom(minutesOfDay(Date.now()))
    return (
      firstFreeFrom(tasksRef.current, task.id, task.minutes, from) ?? clampStart(from, task.minutes)
    )
  }

  const commit = (task: Task, target: DropTarget, viaKeyboard: boolean) => {
    update(null)
    if (target.kind === "grid") {
      if (task.start === target.start) {
        announce(`${task.title} stays at ${rangeText(target.start, task.minutes)}.`)
        return
      }
      tide.schedule(task.id, target.start)
      announce(`Laid ${task.title} at ${rangeText(target.start, task.minutes)}.`)
      onLaid(task.id, viaKeyboard)
    } else if (target.kind === "tray") {
      if (task.start === null) {
        if (viaKeyboard) announce(`${task.title} stays in the tray.`)
        return
      }
      tide.schedule(task.id, null)
      announce(`${task.title} is back in the tray.`)
      onTray(task.id, viaKeyboard)
    } else if (viaKeyboard) {
      announce("Move cancelled.")
    }
  }

  const cancel = (announceIt: boolean) => {
    const current = moveRef.current
    detach.current?.()
    session.current = null
    update(null)
    if (announceIt && current !== null) {
      const task = find(current.id)
      if (task !== null) {
        announce(
          task.start === null
            ? `Move cancelled. ${task.title} stays in the tray.`
            : `Move cancelled. ${task.title} stays at ${rangeText(task.start, task.minutes)}.`,
        )
      }
    }
  }

  const hitTest = (x: number, y: number, s: PointerSession): DropTarget => {
    const task = find(s.id)
    if (task === null) return NONE
    const tray = trayRef.current?.getBoundingClientRect()
    if (tray !== undefined && inside(tray, x, y)) {
      return task.start === null ? NONE : { kind: "tray" }
    }
    const grid = gridRef.current?.getBoundingClientRect()
    if (grid === undefined || !inside(grid, x, y, s.pitch / 2)) return NONE
    const col = Math.min(COLUMNS - 1, Math.max(0, Math.floor((x - grid.left) / s.pitch)))
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor((y - grid.top) / s.pitch)))
    const desired = startOfTile(row * COLUMNS + col - s.grab)
    const start = nearestFree(tasksRef.current, task.id, task.minutes, desired)
    return start === null ? NONE : { kind: "grid", start, clash: null }
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>, task: Task) => {
    if (event.button !== 0 || moveRef.current !== null) return
    const origin = event.target instanceof Element ? event.target : null
    const cell = origin?.closest<HTMLElement>("[data-k]")
    const grab = cell ? Number(cell.dataset.k ?? 0) : 0
    const pitch = measurePitch(gridRef.current)
    origin?.closest<HTMLElement>("[data-seg]")?.setPointerCapture(event.pointerId)
    const touchLike = event.pointerType !== "mouse"
    const s: PointerSession = {
      id: task.id,
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      grab,
      grabX: ((grab % COLUMNS) + 0.5) * pitch,
      grabY: (Math.floor(grab / COLUMNS) + 0.5) * pitch,
      pitch,
      lastX: event.clientX,
      lastY: event.clientY,
      held: !touchLike,
      active: false,
      target: NONE,
    }
    session.current = s
    let holdTimer: number | undefined

    // After the hold the block lifts under the finger, and moving it no longer scrolls the page.
    const lift = () => {
      if (session.current !== s) return
      s.held = true
      s.active = true
      s.target = hitTest(s.lastX, s.lastY, s)
      update({
        id: s.id,
        mode: "pointer",
        target: s.target,
        ghost: { x: s.lastX - s.grabX, y: s.lastY - s.grabY },
      })
    }
    if (touchLike) holdTimer = window.setTimeout(lift, HOLD_MS)

    const handleMove = (ev: PointerEvent) => {
      if (session.current !== s || ev.pointerId !== s.pointerId) return
      // The button came up somewhere we never heard about: end the drag rather than follow a ghost.
      if (ev.buttons === 0) {
        cancel(false)
        return
      }
      s.lastX = ev.clientX
      s.lastY = ev.clientY
      if (!s.held) {
        // Moving before the hold is up is a swipe: leave it to the page to scroll.
        if (Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0) > HOLD_SLOP) {
          detach.current?.()
          session.current = null
        }
        return
      }
      const x = ev.clientX - s.grabX
      const y = ev.clientY - s.grabY
      if (!s.active) {
        if (Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0) < 6) return
        s.active = true
        update({ id: s.id, mode: "pointer", target: NONE, ghost: { x, y } })
      }
      ev.preventDefault()
      const ghost = ghostRef.current
      if (ghost !== null) ghost.style.transform = `translate(${x}px, ${y}px) rotate(-2deg)`
      const target = hitTest(ev.clientX, ev.clientY, s)
      if (!sameTarget(target, s.target)) {
        s.target = target
        const current = moveRef.current
        if (current !== null) update({ ...current, target })
      }
    }

    const handleUp = (ev: PointerEvent) => {
      if (session.current !== s || ev.pointerId !== s.pointerId) return
      detach.current?.()
      session.current = null
      if (!s.active) return
      suppressClick.current = true
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
      const current = find(s.id)
      if (current === null) {
        update(null)
        return
      }
      commit(current, s.target, false)
    }

    const handleCancel = (ev: PointerEvent) => {
      if (session.current?.pointerId !== ev.pointerId) return
      cancel(false)
    }

    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && session.current?.active) {
        ev.preventDefault()
        cancel(false)
      }
    }

    // Once a held block is lifted the finger drags it, so the page must not scroll under it; and a
    // long press must not open the browser's context menu.
    const handleTouchMove = (ev: TouchEvent) => {
      if (session.current === s && s.active && ev.cancelable) ev.preventDefault()
    }
    const handleMenu = (ev: Event) => {
      if (session.current === s && touchLike) ev.preventDefault()
    }

    detach.current?.()
    window.addEventListener("pointermove", handleMove, { passive: false })
    window.addEventListener("pointerup", handleUp)
    window.addEventListener("pointercancel", handleCancel)
    window.addEventListener("keydown", handleKey)
    window.addEventListener("touchmove", handleTouchMove, { passive: false })
    window.addEventListener("contextmenu", handleMenu)
    detach.current = () => {
      window.clearTimeout(holdTimer)
      window.removeEventListener("pointermove", handleMove)
      window.removeEventListener("pointerup", handleUp)
      window.removeEventListener("pointercancel", handleCancel)
      window.removeEventListener("keydown", handleKey)
      window.removeEventListener("touchmove", handleTouchMove)
      window.removeEventListener("contextmenu", handleMenu)
      detach.current = null
    }
  }

  /** Clicks that end a drag do not count as clicks. */
  const consumeClick = (): boolean => {
    if (!suppressClick.current) return false
    suppressClick.current = false
    return true
  }

  const describe = (task: Task, target: DropTarget): string => {
    if (target.kind === "tray") return `Over the tray. Enter puts ${task.title} back in the tray.`
    if (target.kind === "grid") {
      const where = rangeText(target.start, task.minutes)
      return target.clash === null
        ? where
        : `${where}, overlaps ${target.clash.title}. It cannot be laid here.`
    }
    return ""
  }

  const pickUp = (task: Task) => {
    const target = gridTarget(task, task.start ?? suggestedStart(task))
    update({ id: task.id, mode: "keyboard", target, ghost: null })
    announce(
      `Picked up ${task.title}, ${describe(task, target)}. Left and right arrows move a quarter-hour, up and down an hour. Press T for the tray, Enter to lay it, Escape to cancel.`,
    )
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>, task: Task) => {
    const current = moveRef.current
    if (current === null || current.mode !== "keyboard" || current.id !== task.id) {
      if ((event.key === "Enter" || event.key === " ") && current === null) {
        event.preventDefault()
        if (!event.repeat) pickUp(task)
      }
      return
    }
    const { target } = current
    const step = (delta: number) => {
      event.preventDefault()
      let next: DropTarget
      if (target.kind === "grid") {
        const start = target.start + delta
        if (start < DAY_START) {
          next = { kind: "tray" }
        } else if (start > lastStart(task.minutes)) {
          announce(`The day ends at 23:00. ${describe(task, target)}.`)
          return
        } else {
          next = gridTarget(task, start)
        }
      } else if (delta > 0) {
        next = gridTarget(task, task.start ?? suggestedStart(task))
      } else {
        return
      }
      update({ ...current, target: next })
      announce(describe(task, next))
    }
    switch (event.key) {
      case "ArrowLeft":
        step(-TILE_MINUTES)
        break
      case "ArrowRight":
        step(TILE_MINUTES)
        break
      case "ArrowUp":
        step(-60)
        break
      case "ArrowDown":
        step(60)
        break
      case "t":
      case "T":
      case "Backspace":
      case "Delete": {
        event.preventDefault()
        const next: DropTarget = { kind: "tray" }
        update({ ...current, target: next })
        announce(describe(task, next))
        break
      }
      case "Enter":
      case " ": {
        event.preventDefault()
        if (event.repeat) break
        if (target.kind === "grid" && target.clash !== null) {
          announce(`It overlaps ${target.clash.title}. Move it to a free stretch first.`)
          break
        }
        commit(task, target, true)
        break
      }
      case "Escape":
        event.preventDefault()
        cancel(true)
        break
      default:
        break
    }
  }

  /** Leaving a picked-up block with Tab or a click elsewhere cancels the move. */
  const onBlur = (task: Task) => {
    const current = moveRef.current
    if (current !== null && current.mode === "keyboard" && current.id === task.id) cancel(true)
  }

  return { move, ghostRef, onPointerDown, onKeyDown, onBlur, consumeClick }
}
