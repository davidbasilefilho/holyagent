"use client"

import { useSyncExternalStore } from "react"

const MINUTES_PER_DAY = 24 * 60

/** Minutes since local midnight of an epoch time, with a fraction for seconds. */
export function minuteOfDay(epochMs: number): number {
  const date = new Date(epochMs)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60 + date.getMilliseconds() / 60_000
}

/** `9:05`, `14:30`: a time of day in 24-hour form, from minutes since midnight. */
export function formatClock(minutes: number): string {
  const whole = Math.round(minutes)
  const wrapped = ((whole % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const hours = Math.floor(wrapped / 60)
  const rest = wrapped % 60
  return `${hours}:${String(rest).padStart(2, "0")}`
}

/** `09:05`: like {@link formatClock} with a padded hour, for monospaced layouts. */
export function formatClockPadded(minutes: number): string {
  return formatClock(minutes).padStart(5, "0")
}

/** `9 am`, `12 pm`, `6 pm`: an hour label, for hour rules. */
export function formatHour(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24
  const suffix = wrapped < 12 ? "am" : "pm"
  const twelve = wrapped % 12 === 0 ? 12 : wrapped % 12
  return `${twelve} ${suffix}`
}

/** `9:30 to 11:00`: a span of time, for screen readers and labels. */
export function formatSpan(start: number, duration: number): string {
  return `${formatClock(start)} to ${formatClock(start + duration)}`
}

/** `45m`, `1h`, `1h 30m`: a duration in minutes. */
export function formatDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h ${rest}m`
}

/** `45 minutes`, `1 hour 30 minutes`: a duration spelled out, for screen readers. */
export function formatDurationLong(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (rest > 0 || hours === 0) parts.push(`${rest} ${rest === 1 ? "minute" : "minutes"}`)
  return parts.join(" ")
}

/** `24:59`, `1:02:03`: a timer readout of a duration in ms, rounded down to the second. */
export function formatTimer(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0")
  const ss = String(seconds).padStart(2, "0")
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/** `24 minutes 5 seconds`: a timer readout spelled out, for screen readers. */
export function formatTimerLong(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ${seconds} ${seconds === 1 ? "second" : "seconds"}`
}

/** The span of the day a timeline shows, in minutes since midnight. */
export interface TimelineWindow {
  readonly start: number
  readonly end: number
}

/** The default window: 7:00 to 22:00. */
export const DEFAULT_WINDOW: TimelineWindow = { start: 7 * 60, end: 22 * 60 }

/**
 * The window a timeline shows: 7:00 to 22:00, widened by whole hours so that the current time, when known,
 * is always on it with an hour to spare.
 */
export function timelineWindow(nowMinute: number | null): TimelineWindow {
  if (nowMinute === null) return DEFAULT_WINDOW
  const start = Math.max(0, Math.min(DEFAULT_WINDOW.start, Math.floor(nowMinute / 60) * 60 - 60))
  const end = Math.min(MINUTES_PER_DAY, Math.max(DEFAULT_WINDOW.end, Math.ceil(nowMinute / 60) * 60 + 60))
  return { start, end }
}

/** The whole hours in a window, for hour rules: `[7, 8, …, 22]`. */
export function windowHours(window: TimelineWindow): number[] {
  const hours: number[] = []
  for (let minute = Math.ceil(window.start / 60) * 60; minute <= window.end; minute += 60) hours.push(minute / 60)
  return hours
}

// ---------------------------------------------------------------------------------------------------------
// A shared clock. Before hydration (and in the static HTML) it reads `null`, so that nothing depending on the
// time of day is prerendered; components render a neutral state until the first client snapshot.

let nowValue = 0
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function subscribeNow(listener: () => void): () => void {
  listeners.add(listener)
  if (timer === null) {
    nowValue = Date.now()
    timer = setInterval(() => {
      nowValue = Date.now()
      for (const notify of listeners) notify()
    }, 250)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }
}

function getNow(): number {
  if (nowValue === 0) nowValue = Date.now()
  return nowValue
}

function getServerNow(): null {
  return null
}

/** The current epoch time in ms, updated four times a second; `null` until the page has hydrated. */
export function useNow(): number | null {
  return useSyncExternalStore<number | null>(subscribeNow, getNow, getServerNow)
}

// ---------------------------------------------------------------------------------------------------------

function subscribeNothing(): () => void {
  return () => {}
}

/** `true` once the page has hydrated in the browser, `false` in the static HTML. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

function subscribeReducedMotion(listener: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}

/** Whether the person asked for reduced motion, for motion driven from script. CSS should use the media query. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  )
}

/** The Monday that starts last week, as a local date, from today. */
export function lastWeekMonday(today: Date): Date {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const weekday = (monday.getDay() + 6) % 7
  monday.setDate(monday.getDate() - weekday - 7)
  return monday
}

/** `Dec 7`: a short date. */
export function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/** `Dec 7 – 13` or `Nov 30 – Dec 6`: last week's range, from today. */
export function lastWeekRange(today: Date): string {
  const monday = lastWeekMonday(today)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const sameMonth = monday.getMonth() === sunday.getMonth()
  const end = sameMonth ? String(sunday.getDate()) : formatShortDate(sunday)
  return `${formatShortDate(monday)} – ${end}`
}

/** `Tuesday, December 15`: today's date in words. */
export function formatLongDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
}
