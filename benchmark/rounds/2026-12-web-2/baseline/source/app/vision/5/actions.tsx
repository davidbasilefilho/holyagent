"use client"

import { createContext, useContext } from "react"

export type ShoreTab = "today" | "focus" | "week"

/** Actions the views of Shoreline share: the task sheet, removal with undo and navigation. */
export interface ShoreActions {
  /** Opens the task sheet: `taskId` to edit, or `null` to add (optionally at `start`). */
  openEditor(taskId: string | null, start?: number | null): void
  /** Removes a task and offers to undo it. */
  removeTask(id: string): void
  goTo(tab: ShoreTab): void
}

export const ShoreContext = createContext<ShoreActions | null>(null)

export function useShore(): ShoreActions {
  const actions = useContext(ShoreContext)
  if (!actions) throw new Error("useShore() needs Shoreline above it.")
  return actions
}
