import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"

import { prefersCalm } from "./use-drag"

const CHANGED = "tide:view"

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify)
  window.addEventListener(CHANGED, notify)
  return () => {
    window.removeEventListener("hashchange", notify)
    window.removeEventListener(CHANGED, notify)
  }
}

const readHash = () => window.location.hash.slice(1)

const quiet = () => undefined

/** Runs a change of view as a view transition where the browser has them and motion is welcome. */
const transition = (update: () => void) => {
  if (prefersCalm() || !("startViewTransition" in document)) {
    update()
    return
  }
  const change = document.startViewTransition(() => flushSync(update))
  // A transition that the next one cuts short rejects, which is no error.
  change.ready.catch(quiet)
  change.finished.catch(quiet)
  change.updateCallbackDone.catch(quiet)
}

/**
 * Which view of a vision is open, kept in the address so a reload or a shared link opens it again.
 * The first of `views` is the one an address without a view opens.
 */
export const useView = <View extends string>(views: readonly [View, ...ReadonlyArray<View>]) => {
  const hash = useSyncExternalStore(subscribe, readHash, () => "")
  const view = views.find((item) => item === hash) ?? views[0]
  const show = (next: View, animate = true) => {
    if (next === view) return
    const update = () => {
      const { pathname, search } = window.location
      window.history.replaceState(
        null,
        "",
        next === views[0] ? `${pathname}${search}` : `${pathname}${search}#${next}`,
      )
      window.dispatchEvent(new Event(CHANGED))
    }
    if (animate) transition(update)
    else update()
  }
  return [view, show] as const
}
