/**
 * The shortest wait worth telling the model about, in milliseconds. A shorter one changes nothing
 * the model would do, and the line would only add to every call.
 */
export const ELAPSED_MS = 5 * 60_000

const MINUTE = 60_000

const counted = (count: number, unit: string): string => `${count} ${unit}${count === 1 ? "" : "s"}`

/** A length of time in words, in its two largest units: `7 minutes`, `3 hours 5 minutes`. */
export const spanText = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE)
  const units = [
    counted(Math.floor(minutes / 1440), "day"),
    counted(Math.floor(minutes / 60) % 24, "hour"),
    counted(minutes % 60, "minute"),
  ]
  const first = units.findIndex((text) => !text.startsWith("0 "))
  return first === -1
    ? units[2]!
    : units
        .slice(first, first + 2)
        .filter((text) => !text.startsWith("0 "))
        .join(" ")
}

const two = (value: number): string => String(value).padStart(2, "0")

/** A moment on this machine's clock, with its distance from UTC: `2026-12-27 14:33 (UTC-03:00)`. */
export const clockText = (at: number): string => {
  const date = new Date(at)
  const offset = -date.getTimezoneOffset()
  const from = Math.abs(offset)
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())} (UTC${offset < 0 ? "-" : "+"}${two(Math.floor(from / 60))}:${two(from % 60)})`
}

/**
 * The line for a message that comes a while after the model's last reply, or undefined when less
 * than {@link ELAPSED_MS} passed or the last reply is not known.
 */
export const pauseLine = (repliedAt: number | undefined, now: number): string | undefined =>
  repliedAt === undefined || !(now - repliedAt >= ELAPSED_MS)
    ? undefined
    : `it is ${clockText(now)}, ${spanText(now - repliedAt)} after your last reply. What you saw before then may have changed.`

/** The line for a call that ran for a while, or undefined when it took less than {@link ELAPSED_MS}. */
export const longCallLine = (startedAt: number | undefined, now: number): string | undefined =>
  startedAt === undefined || !(now - startedAt >= ELAPSED_MS)
    ? undefined
    : `this call took ${spanText(now - startedAt)}, and it is now ${clockText(now)}.`
