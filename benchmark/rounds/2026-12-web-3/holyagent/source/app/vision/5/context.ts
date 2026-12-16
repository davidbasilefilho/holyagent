"use client"

import { createContext, use, type RefObject } from "react"

import type { Task } from "../../tide/data"
import type { Tide } from "../../tide/use-tide"

/** What a pebble animates with after a change: a pop on arrival, a settle on a drop, a nudge when refused. */
export interface Flash {
  readonly id: string
  readonly kind: "pop" | "settle" | "nudge"
}

/** Everything the panes share: the data, the actions that also announce, and the dialogs. */
export interface PebbleApi {
  readonly tide: Tide
  readonly announce: (text: string) => void
  /** The element popups render into, so they inherit the vision's colors and fonts. */
  readonly portal: RefObject<HTMLElement | null>
  readonly openEditor: (task: Task | null, origin: HTMLElement | null) => void
  readonly askRemove: (task: Task, origin: HTMLElement | null) => void
  readonly toggleDone: (task: Task) => void
  readonly startFocus: (task: Task) => void
  readonly pauseFocus: () => void
  readonly resumeFocus: () => void
  readonly stopFocus: () => void
  readonly unschedule: (task: Task) => void
  readonly flash: Flash | null
  readonly setFlash: (flash: Flash | null) => void
}

export const PebbleContext = createContext<PebbleApi | null>(null)

export function usePebble(): PebbleApi {
  const api = use(PebbleContext)
  if (api === null) throw new Error("usePebble needs the PebbleApp provider")
  return api
}
