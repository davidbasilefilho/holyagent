"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { SLOT } from "./data"
import type { Planner } from "./planner"

interface Point {
  readonly x: number
  readonly y: number
}

interface Options {
  readonly planner: Planner
  /** The element that stands for the day. */
  readonly surface: RefObject<HTMLElement | null>
  /** The minute under a point of the surface, or null where there is none. */
  readonly minuteAt: (point: Point, box: DOMRect) => number | null
  /** The element that scrolls under a drag held near its edge, and which way it scrolls. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Minutes the up and down keys move a preview by, where a row holds more than one slot. */
  readonly rowStep?: number
  /** Dropping a scheduled task here takes it off the timeline. */
  readonly tray?: RefObject<HTMLElement | null>
  /** Which part of a task from the list sits under the pointer. */
  readonly anchor?: "start" | "middle"
  /** Runs when a pointer lifts a task, for example to bring the timeline into view on a phone. */
  readonly onLift?: () => void
}

interface Drag {
  readonly taskId: string
  readonly pointerId: number
  readonly from: Point
  readonly touch: boolean
  /** Minutes from the start of the task to the point it is held at. */
  readonly grip: number
  readonly scheduled: boolean
  point: Point
  lifted: boolean
}

/** A mouse lifts a task once it moved this far, in pixels. */
const SLACK = 5
/** A finger lifts a task once it rested this long, so a swipe still scrolls. */
const HOLD_MS = 220
/** How near the edge of the scroller a drag starts to scroll it. */
const EDGE = 56

const inside = ({ x, y }: Point, box: DOMRect | undefined) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** Moves the keyboard focus to a task once it is drawn in its new place. */
export const focusOnTask = (id: string) => {
  requestAnimationFrame(() => {
    const places = [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)]
    places.find((element) => element.checkVisibility())?.focus()
  })
}

/**
 * Lets a task be put on the timeline: dragged with a mouse or a finger, pointed at once it is
 * picked up, or moved with the arrow keys. The planner holds the preview; the vision draws it.
 */
export const usePlacing = ({
  planner,
  surface,
  minuteAt,
  scroller,
  axis = "y",
  rowStep = SLOT,
  tray,
  anchor = "start",
  onLift,
}: Options) => {
  const { dispatch, placing, tasks } = planner
  const ghost = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [lifted, setLifted] = useState<string | null>(null)
  const [overTray, setOverTray] = useState(false)
  const options = useRef({ minuteAt, tasks, onLift })
  useLayoutEffect(() => {
    options.current = { minuteAt, tasks, onLift }
  })

  const moveGhost = () => {
    if (ghost.current !== null && drag.current !== null)
      ghost.current.style.translate = `${drag.current.point.x}px ${drag.current.point.y}px`
  }
  useLayoutEffect(moveGhost, [lifted])

  useEffect(() => {
    let hold: ReturnType<typeof setTimeout> | undefined
    let frame = 0

    const minuteOf = (point: Point) => {
      const box = surface.current?.getBoundingClientRect()
      const view = scroller?.current?.getBoundingClientRect() ?? box
      return box !== undefined && inside(point, view) ? options.current.minuteAt(point, box) : null
    }
    const aim = () => {
      if (drag.current === null) return
      const minute = minuteOf(drag.current.point)
      dispatch({ type: "aim", wanted: minute === null ? null : minute - drag.current.grip })
    }
    const scroll = () => {
      const element = scroller?.current
      if (element && drag.current?.lifted === true) {
        const box = element.getBoundingClientRect()
        const { point } = drag.current
        if (inside(point, box)) {
          const [position, low, high] =
            axis === "y" ? [point.y, box.top, box.bottom] : [point.x, box.left, box.right]
          const push =
            position < low + EDGE
              ? position - low - EDGE
              : position > high - EDGE
                ? position - high + EDGE
                : 0
          if (push !== 0) {
            element.scrollBy({ [axis === "y" ? "top" : "left"]: push / 5, behavior: "instant" })
            aim()
          }
        }
      }
      frame = requestAnimationFrame(scroll)
    }
    const lift = () => {
      if (drag.current === null) return
      drag.current.lifted = true
      document.documentElement.dataset["dragging"] = ""
      setLifted(drag.current.taskId)
      dispatch({ type: "begin", id: drag.current.taskId, held: true })
      options.current.onLift?.()
      aim()
      frame = requestAnimationFrame(scroll)
    }
    const end = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      drag.current = null
      setLifted(null)
      setOverTray(false)
    }
    const down = (event: PointerEvent) => {
      if (drag.current === null || event.pointerId !== drag.current.pointerId) return
      if (drag.current.touch) hold = setTimeout(lift, HOLD_MS)
    }
    const move = (event: PointerEvent) => {
      const held = drag.current
      if (held === null || event.pointerId !== held.pointerId) return
      held.point = { x: event.clientX, y: event.clientY }
      if (!held.lifted) {
        const far = Math.hypot(held.point.x - held.from.x, held.point.y - held.from.y) > SLACK
        if (far && held.touch) end()
        else if (far) lift()
        return
      }
      moveGhost()
      aim()
      setOverTray(
        held.scheduled && inside(held.point, tray?.current?.getBoundingClientRect() ?? undefined),
      )
    }
    const up = (event: PointerEvent) => {
      const held = drag.current
      if (held === null || event.pointerId !== held.pointerId) return
      if (held.lifted) {
        const home =
          held.scheduled && inside(held.point, tray?.current?.getBoundingClientRect() ?? undefined)
        dispatch(home ? { type: "unschedule", id: held.taskId } : { type: "commit" })
        // The press that ends a drag is not a click on what it started from.
        const swallow = (click: MouseEvent) => {
          click.preventDefault()
          click.stopPropagation()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
      }
      end()
    }
    const abandon = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return
      if (drag.current?.lifted === true) dispatch({ type: "cancel" })
      if (drag.current !== null) end()
    }
    // Once a finger holds a task the page must not scroll with it.
    const still = (event: TouchEvent) => {
      if (drag.current?.lifted === true) event.preventDefault()
    }
    const noMenu = (event: Event) => {
      if (drag.current?.touch === true) event.preventDefault()
    }
    window.addEventListener("pointerdown", down)
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", abandon)
    window.addEventListener("keydown", abandon)
    window.addEventListener("contextmenu", noMenu, { capture: true })
    window.addEventListener("touchmove", still, { passive: false })
    return () => {
      end()
      window.removeEventListener("pointerdown", down)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", abandon)
      window.removeEventListener("keydown", abandon)
      window.removeEventListener("contextmenu", noMenu, { capture: true })
      window.removeEventListener("touchmove", still)
    }
  }, [axis, dispatch, scroller, surface, tray])

  // Picked up without a drag: the arrow keys move the preview and pointing at the day aims it.
  const loose = placing !== null && !placing.held
  useEffect(() => {
    if (!loose) return undefined
    const element = surface.current
    const steps: Readonly<Record<string, number>> = {
      ArrowUp: -rowStep,
      ArrowLeft: -SLOT,
      ArrowDown: rowStep,
      ArrowRight: SLOT,
      PageUp: -60,
      PageDown: 60,
    }
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("[role=dialog], input") !== null)
        return
      if (event.key === "Escape") dispatch({ type: "cancel" })
      const delta = steps[event.key]
      if (delta === undefined) return
      event.preventDefault()
      dispatch({ type: "nudge", delta })
    }
    const aim = (event: MouseEvent) => {
      const box = element?.getBoundingClientRect()
      const point = { x: event.clientX, y: event.clientY }
      const minute = box === undefined ? null : options.current.minuteAt(point, box)
      if (minute !== null) dispatch({ type: "aim", wanted: minute - SLOT / 2 })
      return minute
    }
    const hover = (event: PointerEvent) => {
      if (event.pointerType === "mouse") aim(event)
    }
    const click = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-placing-bar]") !== null)
        return
      if (aim(event) === null) return
      event.preventDefault()
      event.stopPropagation()
      // A finger covers what it aims at, so it aims first and the bar places.
      if (!(event instanceof PointerEvent) || event.pointerType !== "touch")
        dispatch({ type: "commit" })
    }
    window.addEventListener("keydown", key)
    element?.addEventListener("pointermove", hover)
    element?.addEventListener("click", click, { capture: true })
    return () => {
      window.removeEventListener("keydown", key)
      element?.removeEventListener("pointermove", hover)
      element?.removeEventListener("click", click, { capture: true })
    }
  }, [dispatch, loose, rowStep, surface])

  // The preview moved with the keyboard stays in view.
  const start = loose ? placing.start : null
  useEffect(() => {
    if (start !== null)
      document
        .querySelector("[data-preview]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [start])

  /** What an element needs to be the handle of a task. */
  const grab = (taskId: string) => (event: PointerEvent | ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    const control =
      event.target instanceof Element ? event.target.closest("button, a, input") : null
    if (control !== null && control !== event.currentTarget && !control.matches("[data-task]"))
      return
    const task = tasks.find(({ id }) => id === taskId)
    if (task === undefined) return
    const point = { x: event.clientX, y: event.clientY }
    const box = surface.current?.getBoundingClientRect()
    const minute = box === undefined || task.start === null ? null : minuteAt(point, box)
    drag.current = {
      taskId,
      pointerId: event.pointerId,
      from: point,
      point,
      touch: event.pointerType !== "mouse",
      grip:
        minute === null || task.start === null
          ? anchor === "middle"
            ? task.duration / 2
            : SLOT / 2
          : Math.min(task.duration, Math.max(0, minute - task.start)),
      scheduled: task.start !== null,
      lifted: false,
    }
  }

  return { grab, ghost, lifted, overTray }
}
