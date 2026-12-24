"use client"

import { useSyncExternalStore } from "react"

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify)
  return () => window.removeEventListener("hashchange", notify)
}

/** The view that shows, kept in the address (`#week`) so that a reload or a link opens it again. */
export const useView = <View extends string>(views: ReadonlyArray<View>, first: View) => {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash.slice(1),
    () => "",
  )
  const show = (view: View) => {
    history.replaceState(null, "", view === first ? location.pathname : `#${view}`)
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }
  return [views.find((view) => view === hash) ?? first, show] as const
}
