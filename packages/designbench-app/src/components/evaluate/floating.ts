import { useState } from "react"
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react"

/** Where a floating bar sits, as a share of the free room: 0 is the left or top edge, 1 the other. */
export interface Place {
  readonly x: number
  readonly y: number
}

/** The space kept between a floating piece and the window's edge, in CSS pixels. */
const EDGE = 12
/** How far the pointer travels before a press on the handle is a drag. */
const DRAG_PX = 4
/** How far each arrow key moves the bar, in CSS pixels. */
const NUDGES: Readonly<Record<string, Place>> = {
  ArrowLeft: { x: -24, y: 0 },
  ArrowRight: { x: 24, y: 0 },
  ArrowUp: { x: 0, y: -24 },
  ArrowDown: { x: 0, y: 24 },
}

const held = (share: number): number => Math.min(1, Math.max(0, share))

/**
 * The place reached from `from` by moving `dx` and `dy` pixels, when the bar can travel `room`
 * pixels each way. It never leaves the window.
 *
 * @example
 *   moved({ x: 0, y: 1 }, { x: 50, y: 0 }, { x: 100, y: 400 }) // { x: 0.5, y: 1 }
 */
export const moved = (from: Place, by: Place, room: Place): Place => ({
  x: held(from.x + (room.x > 0 ? by.x / room.x : 0)),
  y: held(from.y + (room.y > 0 ? by.y / room.y : 0)),
})

/** The style that puts the bar at `place`: it stays inside the window at any size of either. */
export const barStyle = ({ x, y }: Place): CSSProperties => ({
  left: `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${x})`,
  top: `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${y})`,
  // Its own width: a box placed from the left would otherwise get only the room to its right.
  width: "max-content",
  transform: `translate(${-x * 100}%, ${-y * 100}%)`,
})

/**
 * The style that puts a card beside a bar of `height` pixels at `place`: under it in the upper half
 * of the window and over it in the lower half, no taller than the room there.
 */
export const cardStyle = ({ x, y }: Place, height: number): CSSProperties => {
  const clear = EDGE + height + 8
  const free = `(100% - ${EDGE * 2 + height}px)`
  const below = y < 0.5
  const from = below ? y : 1 - y
  return {
    left: `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${x})`,
    [below ? "top" : "bottom"]: `calc(${clear}px + ${free} * ${from})`,
    maxHeight: `calc(100% - ${clear + EDGE}px - ${free} * ${from})`,
    transform: `translateX(${-x * 100}%)`,
    transformOrigin: below ? "top" : "bottom",
  }
}

/** How far the bar of `handle` can travel each way, from the sizes on the screen now. */
const roomOf = (handle: HTMLElement): Place => {
  const bar = handle.closest<HTMLElement>("[role=toolbar]")
  const around = bar?.offsetParent
  if (!bar || !around) return { x: 0, y: 0 }
  return {
    x: around.clientWidth - bar.offsetWidth - EDGE * 2,
    y: around.clientHeight - bar.offsetHeight - EDGE * 2,
  }
}

/**
 * A toolbar a person moves by its handle: spread `handle` on a button inside it and put
 * `barStyle(place)` on the toolbar, whose parent is the window. A press that does not move calls
 * `onPress`; the arrow keys move the toolbar too.
 */
export const useFloating = (start: Place, onPress: () => void) => {
  const [place, setPlace] = useState(start)
  const [grab, setGrab] = useState<
    { readonly at: Place; readonly from: Place; readonly dragged: boolean } | undefined
  >(undefined)

  const handle = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      // The design under the bar is a frame: without the capture it would take the drag over.
      event.currentTarget.setPointerCapture(event.pointerId)
      setGrab({ at: { x: event.clientX, y: event.clientY }, from: place, dragged: false })
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (grab === undefined || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const by = { x: event.clientX - grab.at.x, y: event.clientY - grab.at.y }
      if (!grab.dragged && Math.hypot(by.x, by.y) < DRAG_PX) return
      setGrab({ ...grab, dragged: true })
      setPlace(moved(grab.from, by, roomOf(event.currentTarget)))
    },
    onPointerCancel: () => setGrab(undefined),
    onClick: () => {
      setGrab(undefined)
      if (grab?.dragged !== true) onPress()
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const by = NUDGES[event.key]
      if (by === undefined) return
      event.preventDefault()
      setPlace(moved(place, by, roomOf(event.currentTarget)))
    },
  }
  return { place, handle }
}
