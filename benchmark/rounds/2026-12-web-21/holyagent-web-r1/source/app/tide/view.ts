import { useSyncExternalStore } from "react"

import { changeView } from "./motion"

const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener("hashchange", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("hashchange", listener)
  }
}

const readHash = () => window.location.hash.slice(1)

/** The view a vision shows, kept in the address so a reload or a copied link opens it again. */
export const useView = <const View extends string>(views: ReadonlyArray<View>, first: View) => {
  const hash = useSyncExternalStore(subscribe, readHash, () => "")
  const view = views.find((entry) => entry === hash) ?? first
  const show = (next: View, animated = true) => {
    if (next === view) return
    const update = () => {
      const address = next === first ? window.location.pathname : `#${next}`
      window.history.replaceState(window.history.state, "", address)
      for (const listener of listeners) listener()
    }
    if (animated) changeView(update)
    else update()
  }
  return [view, show] as const
}

const queries = new Map<string, MediaQueryList>()

const queryOf = (query: string) => {
  const known = queries.get(query) ?? window.matchMedia(query)
  queries.set(query, known)
  return known
}

/** Whether the window matches a media query, such as a width. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (listener) => {
      const list = queryOf(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    () => queryOf(query).matches,
    () => false,
  )
