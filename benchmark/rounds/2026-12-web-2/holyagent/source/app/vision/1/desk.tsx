"use client"

import {
  createContext,
  useContext,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

import type { KeyboardPlacement } from "../../_tide/drag"
import type { Tide } from "../../_tide/store"

/** What every notice and ledger entry needs from the Today view: state and actions. */
export interface Desk {
  readonly tide: Tide
  /** The current time, null until the page has hydrated. */
  readonly now: number | null
  /** Speaks a sentence through the page's live region. */
  readonly announce: (message: string) => void
  /** The task being dragged with a pointer, if any. */
  readonly draggingId: string | null
  /** The task being moved with the keyboard, if any. */
  readonly placement: KeyboardPlacement | null
  readonly dragProps: (taskId: string) => {
    readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  }
  readonly beginPlacement: (taskId: string, minute: number) => void
  readonly placementKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => boolean
  readonly cancelPlacement: () => void
  /** Starts, pauses or resumes focus on a task, whichever fits the timer's state. */
  readonly toggleFocus: (taskId: string) => void
  readonly onEdit: (taskId: string) => void
  readonly onRemove: (taskId: string) => void
  readonly returnToMargin: (taskId: string) => void
  /** The minute a keyboard move of an unscheduled task starts from. */
  readonly defaultMinute: number
}

export const DeskContext = createContext<Desk | null>(null)

export function useDesk(): Desk {
  const desk = useContext(DeskContext)
  if (desk === null) throw new Error("useDesk must be used inside the Today view.")
  return desk
}
