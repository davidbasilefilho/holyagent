"use client"

import { createContext, use, type RefObject } from "react"

export type ScreenId = "day" | "focus" | "week"

/** What the Pocket's screens ask of the device around them: dialogs, undo, announcements, screen changes. */
export interface PocketUi {
  readonly portal: RefObject<HTMLDivElement | null>
  openNew(): void
  openEdit(taskId: string): void
  removeTask(taskId: string): void
  toggleDone(taskId: string): void
  unschedule(taskId: string): void
  startFocus(taskId: string): void
  pauseFocus(): void
  resumeFocus(): void
  stopFocus(): void
  announce(message: string): void
  showScreen(screen: ScreenId): void
}

export const PocketContext = createContext<PocketUi | null>(null)

export function usePocket(): PocketUi {
  const ui = use(PocketContext)
  if (ui === null) throw new Error("usePocket must be used inside the Pocket")
  return ui
}

/** A category's short code as the LCD prints it. */
export const CATEGORY_CODE = { focus: "DEEP", meet: "MEET", admin: "ADMN", life: "LIFE" } as const

/** `05:07` or `1:05:07`, rounded down to the second, as separate characters for fixed-width cells. */
export function timerChars(ms: number): string[] {
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mm = String(minutes).padStart(2, "0")
  const ss = String(seconds).padStart(2, "0")
  return [...(hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`)]
}

/** `PT1H5M7S`: a duration for a `<time dateTime>`. */
export function isoDuration(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `PT${hours > 0 ? `${hours}H` : ""}${minutes}M${seconds}S`
}

/** `PT90M` from minutes. */
export function isoMinutes(minutes: number): string {
  return `PT${Math.round(minutes)}M`
}

/** `09:30`: a time of day for `<time dateTime>`, from minutes since midnight. */
export function isoClock(minute: number): string {
  const whole = Math.max(0, Math.min(24 * 60 - 1, Math.floor(minute)))
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`
}
