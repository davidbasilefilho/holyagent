"use client"

import { createContext, use } from "react"

/** The poster's own actions on top of the store: they open dialogs, announce and offer undo. */
export interface PosterUI {
  openNew(): void
  openEdit(id: string): void
  startFocus(id: string): void
  pauseFocus(): void
  resumeFocus(): void
  stopFocus(): void
  openTakeover(): void
  toggleDone(id: string): void
  removeTask(id: string): void
  scheduleNext(id: string): void
  unschedule(id: string): void
  announce(message: string): void
}

export const PosterUIContext = createContext<PosterUI | null>(null)

export function usePosterUI(): PosterUI {
  const ui = use(PosterUIContext)
  if (ui === null) throw new Error("usePosterUI must be used inside the poster root")
  return ui
}

/** Joins class names, skipping empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
