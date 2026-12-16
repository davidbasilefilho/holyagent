import { useSyncExternalStore, type RefObject } from "react"

/**
 * Whether the element is at least `minWidth` wide. It follows the element, not the window, so the
 * layout that CSS container queries pick and the one the components assume always agree. The
 * server and the first client render say `false`, which is the phone layout.
 */
export function useWide(ref: RefObject<HTMLElement | null>, minWidth = 768): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const element = ref.current
      if (!element) return () => {}
      const observer = new ResizeObserver(onChange)
      observer.observe(element)
      return () => observer.disconnect()
    },
    () => (ref.current ? ref.current.clientWidth >= minWidth : false),
    () => false,
  )
}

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
  readonly day: number
  readonly month: string
  readonly year: number
}

function subscribeDay(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 60_000)
  return () => window.clearInterval(id)
}

function dayKey(): string {
  const date = new Date()
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getDay()}`
}

/** Today's date, or `null` on the server, where the static page cannot know it. */
export function useToday(): Today | null {
  const key = useSyncExternalStore(subscribeDay, dayKey, () => null)
  if (key === null) return null
  const [year = 0, month = 0, day = 1, weekday = 0] = key.split("-").map(Number)
  return {
    weekday: WEEKDAYS[weekday] ?? "",
    day,
    month: MONTHS[month] ?? "",
    year,
  }
}
