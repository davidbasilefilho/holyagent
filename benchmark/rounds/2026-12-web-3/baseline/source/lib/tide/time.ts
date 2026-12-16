"use client"

import { useSyncExternalStore } from "react"

import { MINUTES_IN_DAY, SNAP } from "./data"

/* ------------------------------------------------------------------------------------------------
 * A shared clock. One interval serves every subscriber; it only runs while someone is listening.
 * ---------------------------------------------------------------------------------------------- */

const listeners = new Set<() => void>()
let interval: ReturnType<typeof setInterval> | undefined

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (interval === undefined) {
    interval = setInterval(() => {
      for (const notify of listeners) notify()
    }, 250)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && interval !== undefined) {
      clearInterval(interval)
      interval = undefined
    }
  }
}

const serverSnapshot = () => null

/**
 * The current time in milliseconds, rounded down to `granularity` (default one second), or `null`
 * while rendering on the server and hydrating. Render a stable placeholder for `null` so the
 * static HTML and the first client render agree.
 */
export function useNow(granularity: "second" | "minute" = "second"): number | null {
  const step = granularity === "second" ? 1000 : 60_000
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / step) * step,
    serverSnapshot,
  )
}

/** Minutes since local midnight for an epoch time, with fractions. */
export function minuteOfDay(epochMs: number): number {
  const date = new Date(epochMs)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

/** Minutes since local midnight right now. Call it from event handlers, not while rendering. */
export function nowMinute(): number {
  return minuteOfDay(Date.now())
}

/* ------------------------------------------------------------------------------------------------
 * Formatting.
 * ---------------------------------------------------------------------------------------------- */

const pad = (value: number) => String(value).padStart(2, "0")

/** `570` → `"09:30"`. 24-hour clock. */
export function formatClock(minute: number): string {
  const whole = Math.round(minute)
  const wrapped = ((whole % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`
}

/** `570` → `"9:30 am"`. 12-hour clock, for visions that prefer it. */
export function formatClock12(minute: number): string {
  const whole = Math.round(minute)
  const wrapped = ((whole % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY
  const hours = Math.floor(wrapped / 60)
  const suffix = hours < 12 ? "am" : "pm"
  const twelve = hours % 12 === 0 ? 12 : hours % 12
  return `${twelve}:${pad(wrapped % 60)} ${suffix}`
}

/** `90` → `"1 h 30 min"`, `45` → `"45 min"`, `120` → `"2 h"`. */
export function formatDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

/** `90` → `"1h 30m"`: the compact form of `formatDuration`. */
export function formatDurationShort(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h ${rest}m`
}

/** Milliseconds as a countdown: `"24:59"`, or `"1:02:03"` past an hour. Negative values get a `+`. */
export function formatTimer(ms: number): string {
  const over = ms < 0
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const body = hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
  return over ? `+${body}` : body
}

/** Milliseconds as words for screen readers: `"24 minutes 59 seconds"`. */
export function speakTimer(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const parts: string[] = []
  if (hours) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`)
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`)
  if (seconds || parts.length === 0) parts.push(`${seconds} second${seconds === 1 ? "" : "s"}`)
  return parts.join(" ")
}

/** Rounds to the nearest snap step and keeps a block of `duration` inside the day. */
export function snapMinute(minute: number, duration: number, step: number = SNAP): number {
  const snapped = Math.round(minute / step) * step
  return Math.min(Math.max(snapped, 0), MINUTES_IN_DAY - duration)
}
