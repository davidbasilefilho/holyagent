"use client"

import { useSyncExternalStore } from "react"

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

export interface Today {
  readonly weekday: string
  /** "16 December" */
  readonly day: string
}

function subscribe(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 60_000)
  return () => window.clearInterval(id)
}

/** The local date as a string, so a change of day re-renders and nothing else does. */
function currentDay(): string {
  const date = new Date()
  return `${date.getDay()}-${date.getDate()}-${date.getMonth()}`
}

/** Today's weekday and date; `null` while rendering on the server, so the export never guesses. */
export function useToday(): Today | null {
  const key = useSyncExternalStore(subscribe, currentDay, () => null)
  if (key === null) return null
  const [weekday = 0, day = 1, month = 0] = key.split("-").map(Number)
  return { weekday: WEEKDAYS[weekday] ?? "", day: `${day} ${MONTHS[month] ?? ""}` }
}
