import { useEffect, useState, useSyncExternalStore } from "react"

/** Whether the window is narrower than a width, for a choice made when something is pressed. */
export const isNarrower = (width: number) =>
  window.matchMedia(`(max-width: ${width - 0.02}px)`).matches

const onResize = (changed: () => void) => {
  window.addEventListener("resize", changed)
  return () => window.removeEventListener("resize", changed)
}

/** Whether the window is narrower than a width, followed as it changes. */
export const useNarrower = (width: number) =>
  useSyncExternalStore(
    onResize,
    () => isNarrower(width),
    () => false,
  )

/**
 * The part of a vision that is open, kept in the address after the `#`, so a reload or a shared
 * link opens the same part.
 */
export const useView = <View extends string>(views: ReadonlyArray<View>, first: View) => {
  const read = () => views.find((view) => `#${view}` === window.location.hash) ?? first
  const [view, setView] = useState<View>(read)
  useEffect(() => {
    const follow = () => setView(read())
    window.addEventListener("hashchange", follow)
    return () => window.removeEventListener("hashchange", follow)
  })
  const open = (next: View) => {
    window.history.replaceState(null, "", next === first ? window.location.pathname : `#${next}`)
    setView(next)
  }
  return [view, open] as const
}
