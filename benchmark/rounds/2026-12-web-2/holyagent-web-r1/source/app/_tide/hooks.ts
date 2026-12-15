"use client"

/** Small client hooks the visions share: a ticking clock and the reduced-motion preference. */

import { useSyncExternalStore } from "react"

let clockNow = 0
const clockListeners = new Set<() => void>()
let clockTimeout: ReturnType<typeof setTimeout> | undefined
let clockInterval: ReturnType<typeof setInterval> | undefined

function tick() {
  clockNow = Date.now()
  for (const listener of clockListeners) listener()
}

function startClock() {
  clockNow = Date.now()
  // Align ticks to whole seconds so countdowns change together with the wall clock.
  clockTimeout = setTimeout(
    () => {
      clockTimeout = undefined
      tick()
      clockInterval = setInterval(tick, 1000)
    },
    1000 - (Date.now() % 1000),
  )
}

function stopClock() {
  clearTimeout(clockTimeout)
  clearInterval(clockInterval)
  clockTimeout = undefined
  clockInterval = undefined
}

function subscribeClock(listener: () => void): () => void {
  if (clockListeners.size === 0) startClock()
  clockListeners.add(listener)
  return () => {
    clockListeners.delete(listener)
    if (clockListeners.size === 0) stopClock()
  }
}

function getClock(): number | null {
  return clockNow === 0 ? null : clockNow
}

function getServerClock(): number | null {
  return null
}

/**
 * The current time in epoch milliseconds, updated every second. It is null while the page
 * is prerendered and during hydration, so render a neutral state until it arrives.
 */
export function useNow(): number | null {
  return useSyncExternalStore(subscribeClock, getClock, getServerClock)
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"

function subscribeReducedMotion(listener: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}

/** True when the person asked for reduced motion; false on the server. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  )
}
