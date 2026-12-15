"use client"

import { useSyncExternalStore } from "react"

/** Client-only hooks shared by the visions: a ticking clock and media queries. */

interface Ticker {
  now: number
  listeners: Set<() => void>
  timer: ReturnType<typeof setInterval> | null
}

const tickers = new Map<number, Ticker>()

function tickerFor(intervalMs: number): Ticker {
  let ticker = tickers.get(intervalMs)
  if (!ticker) {
    ticker = { now: Date.now(), listeners: new Set(), timer: null }
    tickers.set(intervalMs, ticker)
  }
  return ticker
}

/**
 * The current epoch time in ms, refreshed every `intervalMs`. It is `null`
 * during the server render and hydration, so nothing time-dependent is
 * baked into the static HTML; render a placeholder for `null`.
 */
export function useNow(intervalMs = 1000): number | null {
  return useSyncExternalStore(
    (listener) => {
      const ticker = tickerFor(intervalMs)
      ticker.listeners.add(listener)
      if (ticker.timer === null) {
        ticker.now = Date.now()
        ticker.timer = setInterval(() => {
          ticker.now = Date.now()
          for (const l of ticker.listeners) l()
        }, intervalMs)
      }
      return () => {
        ticker.listeners.delete(listener)
        if (ticker.listeners.size === 0 && ticker.timer !== null) {
          clearInterval(ticker.timer)
          ticker.timer = null
        }
      }
    },
    () => tickerFor(intervalMs).now,
    () => null,
  )
}

/** Whether a media query matches; `false` on the server. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export function useReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)")
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}
