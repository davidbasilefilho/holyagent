"use client"

import { useLayoutEffect, useRef, type RefObject } from "react"

interface Seen {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
  readonly clone: HTMLElement
}

/** One firm step: quick, decisive, no bounce. */
const EASE = "cubic-bezier(0.7, 0, 0.25, 1)"
const STEP_MS = 260
const LIFT_MS = 320

/**
 * The board's movement. Children of `container` marked `data-flip="<id>"` slide from where they
 * were to where they are now when the board changes (one firm step up), and a row that leaves
 * the board lifts off: a still copy of it rises out of its slot inside `overlay` and is gone.
 * Runs only when `signature` changes; does nothing while `still`.
 */
export function useFlip(
  container: RefObject<HTMLElement | null>,
  overlay: RefObject<HTMLElement | null>,
  signature: string,
  still: boolean,
): void {
  const seen = useRef<{ width: number; items: Map<string, Seen> } | null>(null)

  useLayoutEffect(() => {
    const root = container.current
    const layer = overlay.current
    if (!root || !layer) return
    const base = root.getBoundingClientRect()
    const nodes = root.querySelectorAll<HTMLElement>("[data-flip]")
    const items = new Map<string, Seen & { node: HTMLElement }>()
    for (const node of nodes) {
      const id = node.dataset.flip
      if (!id) continue
      const rect = node.getBoundingClientRect()
      const clone = node.cloneNode(true) as HTMLElement
      clone.removeAttribute("data-flip")
      for (const inner of clone.querySelectorAll("[id]")) inner.removeAttribute("id")
      items.set(id, {
        top: rect.top - base.top,
        left: rect.left - base.left,
        width: rect.width,
        height: rect.height,
        clone,
        node,
      })
    }
    const before = seen.current
    const width = window.innerWidth
    if (before && before.width === width && !still) {
      for (const [id, now] of items) {
        const was = before.items.get(id)
        if (!was) continue
        const dy = was.top - now.top
        if (Math.abs(dy) < 1) continue
        now.node.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
          duration: STEP_MS,
          easing: EASE,
        })
      }
      for (const [id, was] of before.items) {
        if (items.has(id)) continue
        const ghost = was.clone
        ghost.setAttribute("aria-hidden", "true")
        ghost.inert = true
        Object.assign(ghost.style, {
          position: "absolute",
          top: `${was.top}px`,
          left: `${was.left}px`,
          width: `${was.width}px`,
          height: `${was.height}px`,
          margin: "0",
        })
        layer.append(ghost)
        const lift = ghost.animate(
          [
            { transform: "translateY(0)", clipPath: "inset(0 0 0 0)" },
            // The copy rises through the top edge of its own slot while the rows below close up.
            { transform: `translateY(${-was.height}px)`, clipPath: `inset(${was.height}px 0 0 0)` },
          ],
          { duration: LIFT_MS, easing: EASE, fill: "forwards" },
        )
        lift.onfinish = () => ghost.remove()
        lift.oncancel = () => ghost.remove()
      }
    }
    seen.current = {
      width,
      items: new Map([...items].map(([id, { node: _node, ...rest }]) => [id, rest])),
    }
  }, [container, overlay, signature, still])
}
