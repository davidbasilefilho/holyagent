"use client"

import { useSyncExternalStore } from "react"

import { parseTime } from "./format"

const SECOND = 1000

/**
 * The page's clock. It reads the device's time in the browser only, so a page built yesterday shows
 * today. For a look at another moment, `?now=14:20` starts the day there and `?speed=60` lets a
 * minute pass every second.
 */
const createClock = () => {
  const real = Date.now()
  const query = new URLSearchParams(window.location.search)
  const speed = Math.min(600, Math.max(1, Number(query.get("speed") ?? 1) || 1))
  const wanted = parseTime(query.get("now") ?? "")
  const origin =
    wanted === null ? real : new Date(real).setHours(Math.floor(wanted / 60), wanted % 60, 0, 0)
  const read = () => Math.floor((origin + (Date.now() - real) * speed) / SECOND) * SECOND

  let current = read()
  let timer: number | undefined
  const listeners = new Set<() => void>()
  const tick = () => {
    window.clearTimeout(timer)
    const next = read()
    if (next !== current) {
      current = next
      for (const listener of listeners) listener()
    }
    timer = window.setTimeout(tick, SECOND - (Date.now() % SECOND) + 5)
  }
  return {
    get: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      if (listeners.size === 1) {
        document.addEventListener("visibilitychange", tick)
        timer = window.setTimeout(tick, SECOND - (Date.now() % SECOND) + 5)
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size > 0) return
        document.removeEventListener("visibilitychange", tick)
        window.clearTimeout(timer)
      }
    },
  }
}

let shared: ReturnType<typeof createClock> | undefined
const clock = () => (shared ??= createClock())

/** The present moment in milliseconds, renewed each second; null until the browser has taken over. */
export const useClock = () =>
  useSyncExternalStore(
    (listener) => clock().subscribe(listener),
    () => clock().get(),
    () => null,
  )

/** The time of day in minutes from midnight, with seconds as a fraction. */
export const minutesOfDay = (ms: number) => {
  const date = new Date(ms)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}
