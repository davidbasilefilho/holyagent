"use client"

import { useSyncExternalStore } from "react"

const CHANGED = "tide:view"

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener)
  window.addEventListener(CHANGED, listener)
  return () => {
    window.removeEventListener("hashchange", listener)
    window.removeEventListener(CHANGED, listener)
  }
}

/** The view that is open, kept in the address so a reload or a copied link opens the same one. */
export const useView = <View extends string>(views: ReadonlyArray<View>, initial: View) => {
  const view = useSyncExternalStore(
    subscribe,
    () => views.find((name) => `#${name}` === window.location.hash) ?? initial,
    () => initial,
  )
  const open = (next: View) => {
    if (next === view) return
    const { pathname, search } = window.location
    window.history.replaceState(
      window.history.state,
      "",
      next === initial ? `${pathname}${search}` : `${pathname}${search}#${next}`,
    )
    window.dispatchEvent(new Event(CHANGED))
  }
  return [view, open] as const
}
