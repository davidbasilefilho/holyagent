"use client"

import { createContext, type RefObject, useContext } from "react"

import type { PlacementApi, TideActions, TideState } from "../../../lib/tide"

export interface Pop {
  readonly id: string
  readonly xp: number
  readonly n: number
}

export interface QuestApi {
  readonly state: TideState
  readonly actions: TideActions
  readonly placement: PlacementApi
  readonly instructionsId: string
  readonly portalRef: RefObject<HTMLDivElement | null>
  readonly trackRef: RefObject<HTMLDivElement | null>
  readonly contentRef: RefObject<HTMLDivElement | null>
  readonly announce: (message: string) => void
  /** The quest that just finished, for the "+XP" pop and the flash. */
  readonly pop: Pop | null
  readonly clearPop: (n: number) => void
  /** The quest that was just dropped on the track, for its little bounce. */
  readonly placed: string | null
  readonly clearPlaced: () => void
  readonly menuFor: string | null
  readonly setMenuFor: (id: string | null) => void
  readonly create: () => void
  readonly edit: (id: string) => void
  readonly complete: (id: string) => void
  readonly remove: (id: string) => void
  readonly startFocus: (id: string) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
  readonly backToBoard: (id: string) => void
  readonly addToTrack: (id: string) => void
  readonly jumpToNow: (behavior?: ScrollBehavior) => void
}

export const QuestContext = createContext<QuestApi | null>(null)

export function useQuest(): QuestApi {
  const api = useContext(QuestContext)
  if (!api) throw new Error("useQuest must be used inside the quest log")
  return api
}
