"use client"

import { useSyncExternalStore } from "react"

interface ClockSource {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => number
}

const sources = new Map<number, ClockSource>()

/** One shared ticking source per interval, so every component on that interval ticks together. */
function clockSource(intervalMs: number): ClockSource {
  const existing = sources.get(intervalMs)
  if (existing !== undefined) return existing
  const listeners = new Set<() => void>()
  let value = Date.now()
  let timer: ReturnType<typeof setInterval> | null = null
  const source: ClockSource = {
    subscribe(listener) {
      listeners.add(listener)
      if (timer === null) {
        value = Date.now()
        timer = setInterval(() => {
          value = Date.now()
          for (const notify of listeners) notify()
        }, intervalMs)
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && timer !== null) {
          clearInterval(timer)
          timer = null
        }
      }
    },
    getSnapshot: () => value,
  }
  sources.set(intervalMs, source)
  return source
}

const serverNow = () => null

/**
 * The current epoch time, refreshed every `intervalMs`. It is null during the static render and
 * hydration, so markup never depends on the build machine's clock; draw the present moment only
 * once it is a number.
 */
export function useNow(intervalMs = 1000): number | null {
  const source = clockSource(intervalMs)
  return useSyncExternalStore<number | null>(source.subscribe, source.getSnapshot, serverNow)
}

/** Minutes after local midnight at `epochMs`, with the seconds as a fraction. */
export function minutesOfDay(epochMs: number): number {
  const date = new Date(epochMs)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

const REDUCED = "(prefers-reduced-motion: reduce)"

function subscribeReduced(listener: () => void) {
  const query = window.matchMedia(REDUCED)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}

const reducedSnapshot = () => window.matchMedia(REDUCED).matches
const reducedServer = () => false

/** Whether the person asked for reduced motion; false during the static render. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, reducedSnapshot, reducedServer)
}
