import { useSyncExternalStore } from "react"

import { DAY_END, OPENING } from "./data"

/**
 * The clock of the example day, in seconds after midnight. It starts at the opening moment when
 * the first component listens and stops at midnight. `?speed=60` in the address makes a minute of
 * the day pass every second, to see a whole focus session in a short while.
 */

const LIMIT = DAY_END * 60

let origin: number | undefined
let speed = 1
let current = OPENING
let timer: number | undefined
const listeners = new Set<() => void>()

const read = () =>
  origin === undefined
    ? OPENING
    : Math.min(LIMIT, OPENING + ((performance.now() - origin) / 1000) * speed)

const tick = () => {
  // Whole seconds only, so a reading changes once a second and never drifts between components.
  const next = Math.floor(read())
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (timer === undefined) {
    if (origin === undefined) {
      origin = performance.now()
      const wanted = Number(new URLSearchParams(window.location.search).get("speed"))
      speed = Number.isFinite(wanted) && wanted > 0 ? Math.min(wanted, 600) : 1
    }
    timer = window.setInterval(tick, 250)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.clearInterval(timer)
      timer = undefined
    }
  }
}

/** The current second of the example day, for event handlers. */
export const readClock = () => Math.floor(read())

/** The current second of the example day, updated as it changes. */
export const useClock = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => OPENING,
  )
