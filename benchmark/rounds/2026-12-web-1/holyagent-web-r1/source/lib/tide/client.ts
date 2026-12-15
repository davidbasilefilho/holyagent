"use client"

import { useCallback, useState, useSyncExternalStore } from "react"

/**
 * Client-only values. The pages are prerendered by the static export, so anything that depends on
 * the clock or the device returns a stable server value first and the real one after hydration,
 * which keeps hydration free of mismatches.
 */

/* A shared one-second clock, aligned to the start of each second. */

const clockListeners = new Set<() => void>()
let clockNow = 0
let clockHandle: ReturnType<typeof setTimeout> | undefined

function clockTick() {
  clockNow = Date.now()
  for (const listener of clockListeners) listener()
  clockHandle = setTimeout(clockTick, 1000 - (clockNow % 1000))
}

function subscribeClock(listener: () => void) {
  clockListeners.add(listener)
  if (clockListeners.size === 1) {
    clockNow = Date.now()
    clockHandle = setTimeout(clockTick, 1000 - (clockNow % 1000))
  }
  return () => {
    clockListeners.delete(listener)
    if (clockListeners.size === 0 && clockHandle !== undefined) {
      clearTimeout(clockHandle)
      clockHandle = undefined
    }
  }
}

function getClock() {
  if (clockNow === 0) clockNow = Date.now()
  return clockNow
}

function getServerClock() {
  return null
}

/** The current time in epoch milliseconds, updated every second; null until hydrated. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribeClock, getClock, getServerClock)
}

/* Media queries. */

function subscribeMedia(query: string) {
  return (listener: () => void) => {
    const list = window.matchMedia(query)
    list.addEventListener("change", listener)
    return () => list.removeEventListener("change", listener)
  }
}

/** Whether a media query matches; `serverValue` until hydrated. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  const subscribe = useCallback((listener: () => void) => subscribeMedia(query)(listener), [query])
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  )
}

/** True when the user asks for reduced motion. Prefer CSS media queries where they suffice. */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)", false)
}

/* A polite live region for announcing changes to screen readers. */

/**
 * Returns the current message and a function to announce a new one. Render the message in an
 * element with `role="status"` (or `aria-live="polite"`) that is always in the DOM, visually hidden.
 * Announcing the same text twice still reads it again.
 */
export function useAnnouncer(): readonly [message: string, announce: (text: string) => void] {
  const [message, setMessage] = useState("")
  const announce = useCallback((text: string) => {
    setMessage((previous) => (previous === text ? `${text} ` : text))
  }, [])
  return [message, announce] as const
}
