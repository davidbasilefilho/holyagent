import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, SLOT, type Task } from "./data"
import { conflictOf, firstFree, type Tide } from "./store"
import { clampStart, clock, snap } from "./time"

// Scheduling a task, the same in every vision: a drag with the pointer (at once with a mouse, after
// a short hold with a finger, so a list still scrolls) or a preview moved with the arrow keys. A
// vision says where on its own surface a point falls, and how a dropped task settles.

interface PlacingOptions {
  readonly tide: Tide
  /** The minute of the day under a point, or null when the point is off the day. */
  readonly minuteAt: (x: number, y: number) => number | null
  /** Whether a point is over the place where unscheduled tasks wait. */
  readonly overTray: (x: number, y: number) => boolean
  /** The areas that scroll while a task is dragged near their edge. */
  readonly scrollers?: () => ReadonlyArray<HTMLElement | null>
  /** Called when a drag or a keyboard move begins, so a hidden day can be shown. */
  readonly onBegin?: () => void
  /** Whether a waiting task hangs from the pointer by its start or by its middle. */
  readonly hang?: "start" | "middle"
  /** How far down the ghost the pointer may hold it, for ghosts taller than a row. */
  readonly hold?: number
  /** How a dropped task moves from the pointer to its place. */
  readonly settle: { readonly duration: number; readonly easing: string }
}

interface Raw {
  readonly taskId: string
  readonly mode: "drag" | "keys"
  readonly start: number | null
  readonly overTray: boolean
}

interface Gesture {
  readonly task: Task
  readonly grab: number
  readonly downX: number
  readonly downY: number
  /** Where in the ghost the pointer holds it. */
  readonly holdX: number
  readonly holdY: number
  x: number
  y: number
  active: boolean
  readonly touch: boolean
  timer?: ReturnType<typeof setTimeout>
}

const HOLD_MS = 220
const EDGE = 56

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Moves the keyboard to a task once the page has caught up. */
export const focusTask = (id: string) =>
  requestAnimationFrame(() => document.getElementById(`task-${id}`)?.focus())

/** Whether the keyboard has already gone elsewhere, so a closing `data-popup` must not call it back. */
export const focusMovedOn = () => {
  const at = document.activeElement
  return at !== null && at !== document.body && at.closest("[data-popup]") === null
}

export const usePlacing = (options: PlacingOptions) => {
  const { tide } = options
  const [raw, setRaw] = useState<Raw | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const ghost = useRef<HTMLElement | null>(null)

  const resolve = (held: Gesture): Raw => {
    const overTray = options.overTray(held.x, held.y)
    const minute = overTray ? null : options.minuteAt(held.x, held.y)
    return {
      taskId: held.task.id,
      mode: "drag",
      overTray,
      start: minute === null ? null : clampStart(snap(minute - held.grab), held.task.duration),
    }
  }

  const show = (next: Raw) =>
    setRaw((current) =>
      current !== null &&
      current.taskId === next.taskId &&
      current.mode === next.mode &&
      current.start === next.start &&
      current.overTray === next.overTray
        ? current
        : next,
    )

  const moveGhost = () => {
    const held = gesture.current
    if (held === null || ghost.current === null) return
    ghost.current.style.translate = `${held.x - held.holdX}px ${held.y - held.holdY}px`
  }

  const activate = (held: Gesture) => {
    held.active = true
    window.getSelection()?.removeAllRanges()
    if (held.touch) navigator.vibrate?.(8)
    options.onBegin?.()
    show(resolve(held))
  }

  const release = () => {
    if (gesture.current?.timer !== undefined) clearTimeout(gesture.current.timer)
    gesture.current = null
  }

  /** Slides the task from where the pointer let go to where it now lives. */
  const settle = (id: string, x: number, y: number) =>
    requestAnimationFrame(() => {
      const block = document.querySelector(`[data-block="${CSS.escape(id)}"]`)
      if (!(block instanceof HTMLElement || block instanceof SVGElement) || prefersStill()) return
      const box = block.getBoundingClientRect()
      if (box.width === 0) return
      block.animate(
        [{ translate: `${x - box.left}px ${y - box.top}px` }, { translate: "0px 0px" }],
        options.settle,
      )
    })

  const onMove = useEffectEvent((event: PointerEvent) => {
    const held = gesture.current
    if (held === null) return
    held.x = event.clientX
    held.y = event.clientY
    const distance = Math.hypot(held.x - held.downX, held.y - held.downY)
    if (!held.active) {
      if (held.touch) {
        if (distance > 10) release()
        return
      }
      if (distance < 5) return
      activate(held)
    }
    moveGhost()
    show(resolve(held))
  })

  const onUp = useEffectEvent((event: PointerEvent) => {
    const held = gesture.current
    if (held === null) return
    const wasActive = held.active
    release()
    if (!wasActive) return
    // The click that follows a drag is the end of the drag, not a press on what lies below.
    const swallow = (click: MouseEvent) => {
      click.preventDefault()
      click.stopPropagation()
    }
    window.addEventListener("click", swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60)
    if (event.type === "pointercancel") return setRaw(null)
    const drop = resolve(held)
    setRaw(null)
    const fits =
      drop.start !== null &&
      conflictOf(tide.tasks, held.task.id, drop.start, held.task.duration) === undefined
    if (drop.overTray) tide.unplace(held.task.id)
    else if (drop.start !== null) tide.place(held.task.id, drop.start)
    if (fits || drop.overTray) settle(held.task.id, held.x - held.holdX, held.y - held.holdY)
    focusTask(held.task.id)
  })

  const onKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape" || gesture.current === null) return
    event.preventDefault()
    release()
    setRaw(null)
  })

  /** While a task is placed with the keys, a press on the day moves the preview there. */
  const onClick = useEffectEvent((event: MouseEvent) => {
    if (raw?.mode !== "keys" || !(event.target instanceof Element)) return
    if (event.target.closest("button, a, input, [role=dialog]") !== null) return
    const minute = options.minuteAt(event.clientX, event.clientY)
    const task = tide.tasks.find((candidate) => candidate.id === raw.taskId)
    if (minute === null || task === undefined) return
    setRaw({ ...raw, start: clampStart(snap(minute - SLOT / 2), task.duration) })
  })

  const onTouchMove = useEffectEvent((event: TouchEvent) => {
    if (gesture.current?.active === true && event.cancelable) event.preventDefault()
  })

  const onContextMenu = useEffectEvent((event: Event) => {
    if (gesture.current?.touch === true) event.preventDefault()
  })

  const step = useEffectEvent(() => {
    const held = gesture.current
    if (held === null || !held.active) return
    let scrolled = false
    for (const area of options.scrollers?.() ?? []) {
      if (area === null) continue
      const box = area.getBoundingClientRect()
      if (held.x < box.left || held.x > box.right || held.y < box.top || held.y > box.bottom)
        continue
      const before = [area.scrollLeft, area.scrollTop]
      area.scrollBy(edge(held.x, box.left, box.right), edge(held.y, box.top, box.bottom))
      scrolled ||= before[0] !== area.scrollLeft || before[1] !== area.scrollTop
    }
    const page = window.scrollY
    window.scrollBy(0, edge(held.y, 0, window.innerHeight))
    if (scrolled || page !== window.scrollY) show(resolve(held))
  })

  useEffect(() => {
    const move = (event: PointerEvent) => onMove(event)
    const up = (event: PointerEvent) => onUp(event)
    const key = (event: globalThis.KeyboardEvent) => onKey(event)
    const click = (event: MouseEvent) => onClick(event)
    const touch = (event: TouchEvent) => onTouchMove(event)
    const menu = (event: Event) => onContextMenu(event)
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
    window.addEventListener("keydown", key)
    window.addEventListener("click", click)
    window.addEventListener("touchmove", touch, { passive: false })
    window.addEventListener("contextmenu", menu)
    return () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      window.removeEventListener("keydown", key)
      window.removeEventListener("click", click)
      window.removeEventListener("touchmove", touch)
      window.removeEventListener("contextmenu", menu)
    }
  }, [])

  const dragging = raw?.mode === "drag"
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    const loop = () => {
      step()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    document.documentElement.classList.add("tide-dragging")
    return () => {
      cancelAnimationFrame(frame)
      document.documentElement.classList.remove("tide-dragging")
    }
  }, [dragging])

  // A task that was finished or removed meanwhile is no longer being placed.
  const task = tide.tasks.find((candidate) => candidate.id === raw?.taskId)
  const placement =
    raw === null || task === undefined || task.done
      ? null
      : {
          ...raw,
          task,
          conflict:
            raw.start === null
              ? undefined
              : conflictOf(tide.tasks, task.id, raw.start, task.duration),
        }

  const begin = (target: Task) => {
    options.onBegin?.()
    tide.select(target.id)
    setRaw({
      taskId: target.id,
      mode: "keys",
      overTray: false,
      start:
        target.start ?? firstFree(tide.tasks, target.id, target.duration, tide.now) ?? DAY_START,
    })
  }

  const nudge = (minutes: number) => {
    if (placement === null || placement.start === null) return
    setRaw({
      ...placement,
      start: clampStart(placement.start + minutes, placement.task.duration),
    })
  }

  const cancel = () => {
    if (raw === null) return
    setRaw(null)
    focusTask(raw.taskId)
  }

  const commit = () => {
    if (placement === null || placement.start === null) return
    tide.place(placement.task.id, placement.start)
    if (placement.conflict !== undefined) return
    setRaw(null)
    focusTask(placement.task.id)
  }

  return {
    placement,
    dragging,
    begin,
    nudge,
    cancel,
    commit,
    ghostRef: (element: HTMLElement | null) => {
      ghost.current = element
      moveGhost()
    },
    /** What makes an element a handle to drag its task by. */
    handle: (target: Task) => ({
      onPointerDown: (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
        if (event.button !== 0 || target.done || !event.isPrimary) return
        if (event.target instanceof Element && event.target.closest("[data-no-drag]") !== null)
          return
        const source =
          event.currentTarget.closest("[data-drag-box]") ??
          event.currentTarget.querySelector("[data-drag-box]") ??
          event.currentTarget
        const box = source.getBoundingClientRect()
        const minute = target.start === null ? null : options.minuteAt(event.clientX, event.clientY)
        const held: Gesture = {
          task: target,
          grab:
            minute === null || target.start === null
              ? options.hang === "middle"
                ? target.duration / 2
                : 0
              : minute - target.start,
          downX: event.clientX,
          downY: event.clientY,
          holdX: Math.min(event.clientX - box.left, 120),
          holdY: Math.min(event.clientY - box.top, options.hold ?? 40),
          x: event.clientX,
          y: event.clientY,
          active: false,
          touch: event.pointerType === "touch",
        }
        if (held.touch)
          held.timer = setTimeout(() => {
            if (gesture.current === held) activate(held)
          }, HOLD_MS)
        gesture.current = held
      },
      onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
    }),
  }
}

export type Placing = ReturnType<typeof usePlacing>
export type Placement = NonNullable<Placing["placement"]>

/** How far to scroll this frame when a point is near an edge; faster the closer it is. */
const edge = (point: number, low: number, high: number) => {
  if (point < low + EDGE) return -Math.ceil((low + EDGE - point) / 5)
  if (point > high - EDGE) return Math.ceil((point - high + EDGE) / 5)
  return 0
}

/** What a preview says: its time, and what is in the way. */
export const placementText = (placement: Placement) =>
  placement.start === null
    ? "Off the day"
    : `${clock(placement.start)} to ${clock(placement.start + placement.task.duration)}${
        placement.conflict === undefined ? "" : `, overlaps ${placement.conflict.title}`
      }`

/**
 * The preview of a task that is being placed with the keyboard: a slider over the hours of the day.
 * The arrows move it a quarter of an hour, Page Up and Page Down an hour, Enter places the task and
 * Escape gives up.
 */
export function PlaceSlider({
  placing,
  placement,
  className,
  style,
  rowStep = SLOT,
  children,
}: {
  readonly placing: Placing
  readonly placement: Placement
  readonly className?: string | undefined
  readonly style?: CSSProperties
  /** What the up and down arrows move it by: an hour where each hour is a row. */
  readonly rowStep?: number
  readonly children?: ReactNode
}) {
  const element = useRef<HTMLDivElement>(null)
  useEffect(() => {
    element.current?.focus({ preventScroll: true })
  }, [placement.taskId])
  useEffect(() => {
    element.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersStill() ? "auto" : "smooth",
    })
  }, [placement.start])

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Readonly<Record<string, number>> = {
      ArrowUp: -rowStep,
      ArrowLeft: -SLOT,
      ArrowDown: rowStep,
      ArrowRight: SLOT,
      PageUp: -60,
      PageDown: 60,
      Home: -DAY_END,
      End: DAY_END,
    }
    const move = moves[event.key]
    if (move !== undefined) placing.nudge(move)
    else if (event.key === "Enter" || event.key === " ") placing.commit()
    else if (event.key === "Escape") placing.cancel()
    else return
    event.preventDefault()
  }

  return (
    <div
      ref={element}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a range input cannot hold the preview
      role="slider"
      tabIndex={0}
      aria-label={`Start time for ${placement.task.title}. Arrow keys move it, Enter places it, Escape cancels.`}
      aria-valuemin={DAY_START}
      aria-valuemax={DAY_END - placement.task.duration}
      aria-valuenow={placement.start ?? DAY_START}
      aria-valuetext={placementText(placement)}
      className={className}
      style={style}
      data-conflict={placement.conflict === undefined ? undefined : ""}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  )
}
