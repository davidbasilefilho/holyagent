"use client"

import { createContext, use } from "react"

import type { Task } from "../../../lib/tide"

/** What the Almanac's parts can ask of the page around them. */
export interface AlmanacUi {
  /** Class names that carry the Almanac's palette and fonts, for popups portalled out of the root. */
  readonly theme: string
  openAdd(start?: number | null): void
  openEdit(id: string): void
  /** Removes a task and offers to undo it in a toast. */
  remove(id: string): void
  /** Says something politely to screen readers. */
  announce(message: string): void
  begin(task: Task): void
  pause(): void
  resume(): void
  stop(): void
  toggleDone(task: Task): void
  /** Puts a task in the first free slot from now on, or takes it off the day. */
  scheduleNext(task: Task): void
  unschedule(task: Task): void
}

export const UiContext = createContext<AlmanacUi | null>(null)

export function useUi(): AlmanacUi {
  const ui = use(UiContext)
  if (ui === null) throw new Error("useUi must be used inside the Almanac")
  return ui
}
