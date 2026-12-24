"use client"

import { useSyncExternalStore } from "react"

// One clock for the page, read in the browser only: the export is built long before a visit.

let current = 0
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

const tick = () => {
  current = Date.now()
  for (const listener of listeners) listener()
}

const restart = () => {
  clearInterval(timer)
  timer = setInterval(tick, 1000)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (listeners.size === 1) restart()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) clearInterval(timer)
  }
}

const read = () => {
  if (current === 0) current = Date.now()
  return current
}

/** Sets the clock to this instant and counts whole seconds from it, as a timer that starts needs. */
export const syncClock = () => {
  tick()
  if (listeners.size > 0) restart()
  return current
}

/** The current moment, updated each second, or 0 in the exported page before the browser runs it. */
export const useNow = () => useSyncExternalStore(subscribe, read, () => 0)
