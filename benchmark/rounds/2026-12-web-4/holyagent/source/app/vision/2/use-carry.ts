"use client"

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react"

import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { findFreeSlot, formatClockPadded } from "../../tide/time"
import { clampStart, clashes, lastStart } from "./format"

/**
 * Where a carried task would land: a departure time on the board, back on the platform, or
 * nowhere (a pointer over neither, where releasing cancels the move).
 */
export type Zone =
  | { readonly kind: "board"; readonly time: number }
  | { readonly kind: "platform" }
  | { readonly kind: "none" }

export interface Carry {
  readonly id: string
  readonly mode: "pointer" | "keyboard"
  readonly origin: Zone
  readonly target: Zone
}

interface Anchor {
  readonly y: number
  readonly time: number
}

interface Session {
  readonly id: string
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  x: number
  y: number
  dragging: boolean
  anchors: readonly Anchor[]
  minutes: number
  frame: number
}

interface Options {
  readonly tasks: readonly Task[]
  readonly schedule: (id: string, start: number | null) => void
  readonly announce: (text: string) => void
  readonly focusLater: (selector: string) => void
  /** The board's list of rows; its rows carry `data-row`, `data-id` and `data-start`. */
  readonly listRef: RefObject<HTMLElement | null>
  readonly platformRef: RefObject<HTMLElement | null>
  /** Minutes after midnight now, or null before the clock is known. */
  readonly nowMinutes: number | null
}

const START_DISTANCE = 5
const EDGE = 72

const sameZone = (a: Zone, b: Zone) =>
  a.kind === b.kind && (a.kind !== "board" || (b.kind === "board" && a.time === b.time))

/** How far above and below the rows still counts as the board: the column heads and the margin. */
const BOARD_SLACK_TOP = 48
const BOARD_SLACK_BOTTOM = 16

const contains = (rect: DOMRect, x: number, y: number, above: number, below: number) =>
  x >= rect.left && x <= rect.right && y >= rect.top - above && y <= rect.bottom + below

/** Maps a height in the board list to a departure time between the rows around it. */
function timeAt(anchors: readonly Anchor[], y: number, minutes: number): number {
  const first = anchors[0]
  const last = anchors.at(-1)
  if (first === undefined || last === undefined) return DAY_START
  if (y <= first.y) return clampStart(first.time, minutes)
  if (y >= last.y) return clampStart(last.time, minutes)
  for (let index = 1; index < anchors.length; index += 1) {
    const below = anchors[index]
    const above = anchors[index - 1]
    if (below === undefined || above === undefined || y > below.y) continue
    const span = below.y - above.y
    const share = span <= 0 ? 0 : (y - above.y) / span
    return clampStart(above.time + (below.time - above.time) * share, minutes)
  }
  return clampStart(last.time, minutes)
}

export const handleSelector = (id: string) => `[data-handle="${id}"]`

/**
 * Moving tasks between the awaiting platform and the board, by pointer drag (one path for mouse,
 * touch and pen, with pointer capture) and by keyboard (pick up, arrows, drop), with each step
 * announced. Returns the current carry, the handle props for a task and a ref for the drag ghost.
 */
export function useCarry({
  tasks,
  schedule,
  announce,
  focusLater,
  listRef,
  platformRef,
  nowMinutes,
}: Options) {
  const [carry, setCarryState] = useState<Carry | null>(null)
  const live = useRef<Carry | null>(null)
  const session = useRef<Session | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)

  const setCarry = (next: Carry | null) => {
    live.current = next
    setCarryState(next)
  }

  const titleOf = (id: string) => tasks.find((task) => task.id === id)?.title ?? "Task"

  const describe = (id: string, zone: Zone) => {
    if (zone.kind === "none") return "Not a drop zone."
    if (zone.kind === "platform") return "Awaiting platform."
    const task = tasks.find((item) => item.id === id)
    const clash = task === undefined ? [] : clashes(tasks, id, zone.time, task.minutes)
    const first = clash[0]
    const past =
      task !== undefined && nowMinutes !== null && zone.time + task.minutes <= nowMinutes
        ? " That slot has passed, so it would be missed."
        : ""
    return first === undefined
      ? `${formatClockPadded(zone.time)}, clear.${past}`
      : `${formatClockPadded(zone.time)}, clashes with ${first.title}.${past}`
  }

  /** Where a task picked up from the platform first lands: the next free slot from now. */
  const firstSlot = (task: Task) => {
    const from = Math.max(DAY_START, Math.ceil((nowMinutes ?? DAY_START) / 15) * 15)
    const slot = findFreeSlot(tasks, task.minutes, Math.min(from, lastStart(task.minutes)), DAY_END)
    return clampStart(slot, task.minutes)
  }

  const commit = (current: Carry) => {
    setCarry(null)
    const task = tasks.find((item) => item.id === current.id)
    if (task === undefined) return
    const { target } = current
    if (target.kind === "none") {
      announce(`Not a drop zone. ${task.title} stays where it was.`)
    } else if (target.kind === "board") {
      if (task.start !== target.time) schedule(task.id, target.time)
      announce(`${task.title} departs ${describe(task.id, target)}`)
    } else {
      if (task.start !== null) schedule(task.id, null)
      announce(`${task.title} waits on the awaiting platform.`)
    }
    focusLater(handleSelector(task.id))
  }

  const cancel = () => {
    const current = live.current
    setCarry(null)
    if (current !== null) {
      announce(`Move cancelled. ${titleOf(current.id)} stays where it was.`)
    }
  }

  // Keep the keyboard preview in view as it moves through the board.
  useEffect(() => {
    if (carry === null || carry.mode !== "keyboard") return
    const marker = document.querySelector<HTMLElement>("[data-carry-marker]")
    const platform = platformRef.current
    const target = carry.target.kind === "board" ? marker : platform
    target?.scrollIntoView({ block: "nearest" })
  }, [carry, platformRef])

  // ---- Pointer ----

  const measure = (id: string, minutes: number): Anchor[] => {
    const list = listRef.current
    if (list === null) return []
    const top = list.getBoundingClientRect().top
    const anchors: Anchor[] = [{ y: 0, time: DAY_START }]
    for (const row of list.querySelectorAll<HTMLElement>("[data-row]")) {
      const start = Number(row.dataset.start)
      if (row.dataset.id === id || !Number.isFinite(start)) continue
      const rect = row.getBoundingClientRect()
      anchors.push({ y: rect.top - top + rect.height / 2, time: start })
    }
    anchors.push({ y: list.getBoundingClientRect().height, time: lastStart(minutes) })
    return anchors
  }

  const zoneAt = (s: Session): Zone => {
    const platform = platformRef.current?.getBoundingClientRect()
    if (platform !== undefined && contains(platform, s.x, s.y, 0, 0)) return { kind: "platform" }
    const board = listRef.current?.getBoundingClientRect()
    if (board === undefined || !contains(board, s.x, s.y, BOARD_SLACK_TOP, BOARD_SLACK_BOTTOM)) {
      return { kind: "none" }
    }
    return { kind: "board", time: timeAt(s.anchors, s.y - board.top, s.minutes) }
  }

  const placeGhost = (s: Session) => {
    const ghost = ghostRef.current
    if (ghost !== null) ghost.style.transform = `translate3d(${s.x + 14}px, ${s.y - 22}px, 0)`
  }

  const track = (s: Session) => {
    placeGhost(s)
    const current = live.current
    if (current === null) return
    const target = zoneAt(s)
    if (!sameZone(target, current.target)) setCarry({ ...current, target })
  }

  const scrollLoop = () => {
    const s = session.current
    if (s === null || !s.dragging) return
    const height = window.innerHeight
    let speed = 0
    if (s.y < EDGE) speed = -Math.ceil((EDGE - s.y) / 6)
    else if (s.y > height - EDGE) speed = Math.ceil((s.y - (height - EDGE)) / 6)
    if (speed !== 0) {
      window.scrollBy(0, speed)
      track(s)
    }
    s.frame = requestAnimationFrame(scrollLoop)
  }

  const endPointer = (drop: boolean) => {
    const s = session.current
    session.current = null
    if (s === null) return
    cancelAnimationFrame(s.frame)
    if (!s.dragging) return
    const current = live.current
    if (current === null) return
    if (drop) commit(current)
    else cancel()
  }

  // Escape cancels a pointer drag. One listener lives exactly as long as the drag; it reaches the
  // current `endPointer` through a ref, so a re-render mid-drag can never orphan it.
  const endPointerRef = useRef(endPointer)
  useEffect(() => {
    endPointerRef.current = endPointer
  })
  const pointerDragging = carry?.mode === "pointer"
  useEffect(() => {
    if (!pointerDragging) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      endPointerRef.current(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pointerDragging])

  const handleProps = (task: Task) => {
    const origin: Zone =
      task.start === null ? { kind: "platform" } : { kind: "board", time: task.start }
    return {
      "data-handle": task.id,
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 || live.current !== null) return
        event.currentTarget.setPointerCapture(event.pointerId)
        session.current = {
          id: task.id,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          x: event.clientX,
          y: event.clientY,
          dragging: false,
          anchors: [],
          minutes: task.minutes,
          frame: 0,
        }
      },
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        const s = session.current
        if (s === null || s.pointerId !== event.pointerId) return
        s.x = event.clientX
        s.y = event.clientY
        if (!s.dragging) {
          if (Math.hypot(s.x - s.startX, s.y - s.startY) < START_DISTANCE) return
          s.dragging = true
          s.anchors = measure(task.id, task.minutes)
          setCarry({ id: task.id, mode: "pointer", origin, target: zoneAt(s) })
          announce(`Dragging ${task.title}. Release to drop, Escape cancels.`)
          s.frame = requestAnimationFrame(scrollLoop)
          return
        }
        track(s)
      },
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        if (session.current?.pointerId !== event.pointerId) return
        endPointer(true)
      },
      onPointerCancel: () => endPointer(false),
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        // A click from assistive technology (no pointer movement, detail 0) picks the task up.
        // A second one drops it where the arrows put it.
        if (event.detail !== 0) return
        const current = live.current
        if (current === null) pickUp(task)
        else if (current.id === task.id && current.mode === "keyboard") commit(current)
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        // A held Enter or Space must not pick a task up and drop it again; arrows may repeat.
        if (event.repeat && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault()
          return
        }
        const current = live.current
        if (current === null || current.id !== task.id) {
          if (current === null && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault()
            pickUp(task)
          }
          return
        }
        if (current.mode !== "keyboard") return
        const step = event.shiftKey ? 60 : 15
        const boardTime = (zone: Zone) =>
          zone.kind === "board"
            ? zone.time
            : current.origin.kind === "board"
              ? current.origin.time
              : firstSlot(task)
        const move = (target: Zone) => {
          if (sameZone(target, current.target)) {
            announce(describe(task.id, target))
            return
          }
          setCarry({ ...current, target })
          announce(describe(task.id, target))
        }
        switch (event.key) {
          case "ArrowUp":
          case "ArrowDown": {
            event.preventDefault()
            const delta = event.key === "ArrowUp" ? -step : step
            const base = boardTime(current.target)
            const time =
              current.target.kind === "board" ? clampStart(base + delta, task.minutes) : base
            move({ kind: "board", time })
            break
          }
          case "ArrowRight":
            event.preventDefault()
            move({ kind: "platform" })
            break
          case "ArrowLeft":
            event.preventDefault()
            move({ kind: "board", time: boardTime(current.target) })
            break
          case "Enter":
          case " ":
            event.preventDefault()
            commit(current)
            break
          case "Escape":
            event.preventDefault()
            event.stopPropagation()
            cancel()
            break
          case "Tab":
            cancel()
            break
          default:
            break
        }
      },
      onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => {
        // Space activates a button on key up; the pick-up and drop already ran on key down.
        if (event.key === " ") event.preventDefault()
      },
      onBlur: () => {
        const current = live.current
        if (current !== null && current.mode === "keyboard" && current.id === task.id) cancel()
      },
    }
  }

  const pickUp = (task: Task) => {
    const origin: Zone =
      task.start === null ? { kind: "platform" } : { kind: "board", time: task.start }
    const target: Zone = origin.kind === "board" ? origin : { kind: "board", time: firstSlot(task) }
    setCarry({ id: task.id, mode: "keyboard", origin, target })
    announce(
      `Picked up ${task.title}. ${describe(task.id, target)} Up and Down arrows move it 15 minutes, ` +
        "Shift moves an hour, Right arrow returns it to the platform, Left arrow puts it on the " +
        "board, Enter drops, Escape cancels.",
    )
  }

  /** Attaches the drag ghost and puts it under the pointer straight away. */
  const attachGhost = (element: HTMLDivElement | null) => {
    ghostRef.current = element
    const s = session.current
    if (element !== null && s !== null) placeGhost(s)
  }

  return { carry, handleProps, attachGhost }
}
