import type { Task } from "./model"

const two = (value: number) => String(value).padStart(2, "0")

/** Minutes from midnight as "09:15". */
export const clockTime = (minutes: number) =>
  `${two(Math.floor(minutes / 60))}:${two(Math.floor(minutes % 60))}`

export const timeSpan = (start: number, minutes: number) =>
  `${clockTime(start)}–${clockTime(start + minutes)}`

/** A length in minutes as "45 min", "2 h" or "1 h 30". */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${two(rest)}`
}

/** The same length in words, for names a screen reader says. */
export const spokenDuration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const parts = [
    ...(hours > 0 ? [`${hours} ${hours === 1 ? "hour" : "hours"}`] : []),
    ...(rest > 0 || hours === 0 ? [`${rest} ${rest === 1 ? "minute" : "minutes"}`] : []),
  ]
  return parts.join(" ")
}

/** Seconds as "78:05"; time past the plan reads as "+2:10". */
export const countdown = (seconds: number) => {
  const whole = Math.abs(Math.ceil(seconds))
  const text = `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
  return seconds < 0 && whole > 0 ? `+${text}` : text
}

export const remainingSeconds = (task: Task) => task.minutes * 60 - task.focused

/** How much of the planned length has been focused, from 0 to 1. */
export const progressOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

/** Reads a time of day as a person types it: "9", "14:30", "1430" or "2pm". */
export const parseTime = (text: string) => {
  const match = /^(\d{1,2}?)(?:[:.h]?(\d{2}))?\s*(am|pm)?$/i.exec(text.trim())
  if (match === null) return null
  const half = match[3]?.toLowerCase()
  const hours = Number(match[1])
  const minutes = Number(match[2] ?? 0)
  if (minutes > 59 || hours > 24 || (half !== undefined && (hours === 0 || hours > 12))) return null
  const shifted = half === undefined ? hours : (hours % 12) + (half === "pm" ? 12 : 0)
  return shifted * 60 + minutes
}
