"use client"

import { type RefObject, useLayoutEffect, useRef, useSyncExternalStore } from "react"
import { flushSync } from "react-dom"

/** Whether the reader asked for less motion. */
export const prefersCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** How a button scrolls: smoothly, or at once for a reader who asked for less motion. */
export const glide = (): ScrollBehavior => (prefersCalm() ? "instant" : "smooth")

const viewListeners = new Set<() => void>()

const listenForView = (listener: () => void) => {
  viewListeners.add(listener)
  window.addEventListener("hashchange", listener)
  return () => {
    viewListeners.delete(listener)
    window.removeEventListener("hashchange", listener)
  }
}

/** The open view of a vision, kept in the address so a reload or a shared link opens the same one. */
export const useView = <View extends string>(views: ReadonlyArray<View>, first: View) => {
  const hash = useSyncExternalStore(
    listenForView,
    () => window.location.hash.slice(1),
    () => "",
  )
  const view = views.find((entry) => entry === hash) ?? first
  /** Opens a view, with the vision's view transition unless it has to happen at once. */
  const setView = (next: View, at: "smooth" | "once" = "smooth") => {
    if (next === view) return
    const forward = views.indexOf(next) > views.indexOf(view)
    const { pathname, search } = window.location
    const change = () => {
      window.history.replaceState(null, "", next === first ? pathname + search : `#${next}`)
      for (const listener of viewListeners) listener()
    }
    const calm = prefersCalm()
    if (at === "once" || calm || !("startViewTransition" in document)) return change()
    document.documentElement.dataset["way"] = forward ? "forward" : "back"
    const transition = document.startViewTransition(() => flushSync(change))
    // A transition cut short by the next one rejects; the view itself has changed all the same.
    transition.ready.catch(() => undefined)
    transition.finished.catch(() => undefined)
  }
  return [view, setView] as const
}

/** Whether a media query holds; `false` in the static page. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )

/** Slides the tasks of a list to their new places when one joins or leaves it. */
export const useShuffle = (
  list: RefObject<HTMLElement | null>,
  /** Changes whenever the list's order or members do. */
  order: string,
  options: KeyframeAnimationOptions,
  /** Where a task that joins the list comes from; without it, it is simply there. */
  arrival?: Keyframe,
) => {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  const latest = useRef({ options, arrival })
  useLayoutEffect(() => {
    latest.current = { options, arrival }
  })
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    const calm = prefersCalm()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-task]") ?? []) {
      // A list in a view that is not open has no places to remember.
      if (item.offsetParent === null) continue
      const id = item.dataset["task"] ?? ""
      const now = { x: item.offsetLeft, y: item.offsetTop }
      const was = before.get(id)
      after.set(id, now)
      if (calm || (was?.x === now.x && was.y === now.y)) continue
      const from =
        was === undefined
          ? before.size > 0 && latest.current.arrival
          : { transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }
      if (from) item.animate([from, {}], latest.current.options)
    }
    places.current = after
  }, [list, order])
}
