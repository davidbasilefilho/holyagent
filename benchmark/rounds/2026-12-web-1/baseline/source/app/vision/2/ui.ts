"use client"

import { createContext, use, type CSSProperties } from "react"

import type { Category } from "../../../lib/tide"

/** Short codes for track headers and clip tags, like channel names on a mixing desk. */
export const CATEGORY_CODE: Readonly<Record<Category, string>> = {
  focus: "DEEP",
  meet: "MEET",
  admin: "ADMN",
  life: "LIFE",
}

/** Where the task editor was opened from and what it edits. */
export type EditorTarget =
  | { readonly mode: "create"; readonly start?: number | null; readonly category?: Category }
  | { readonly mode: "edit"; readonly id: string }

/** The console's UI commands: selection, the editor, and task actions that also announce themselves. */
export interface ConsoleUI {
  readonly selectedId: string | null
  select(id: string | null): void
  openEditor(target: EditorTarget): void
  removeTask(id: string): void
  toggleDone(id: string): void
  scheduleNext(id: string): void
  unschedule(id: string): void
  startFocus(id: string): void
  pauseFocus(): void
  resumeFocus(): void
  stopFocus(): void
  announce(message: string): void
}

export const ConsoleContext = createContext<ConsoleUI | null>(null)

export function useConsoleUI(): ConsoleUI {
  const ui = use(ConsoleContext)
  if (ui === null) throw new Error("useConsoleUI must be used inside the Console")
  return ui
}

/** Joins class names, skipping empty ones. */
export function cx(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}

/** Inline CSS custom properties, typed loosely for React's `style`. */
export function vars(values: Readonly<Record<string, string | number>>): CSSProperties {
  return values as CSSProperties
}

function pad(value: number): string {
  return String(value).padStart(2, "0")
}

/** `00:12:05`: a fixed-width transport readout, so digits never shift. */
export function hms(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

/** `14:05:09`: the wall clock of an epoch time, for the transport. */
export function wallClock(epochMs: number): string {
  const date = new Date(epochMs)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** `07`: a two-digit hour for the ruler. */
export function hourCode(hour: number): string {
  return pad(((hour % 24) + 24) % 24)
}

/** The id of the arrangement heading, which takes focus when a focused element disappears. */
export const ARRANGE_HEADING_ID = "tide-console-arrangement"
