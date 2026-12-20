/** Formatting shared by the visions. Each vision still chooses its own voice. */

/** "09:30" for 570. */
export function clock24(minutes: number): string {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60) % 24
  const mins = whole % 60
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`
}

/** "9:30 am" for 570, "noon" style left to the caller. */
export function clock12(minutes: number): string {
  const whole = Math.round(minutes)
  const hours24 = Math.floor(whole / 60) % 24
  const mins = whole % 60
  const suffix = hours24 < 12 ? "am" : "pm"
  const hours = hours24 % 12 === 0 ? 12 : hours24 % 12
  return mins === 0 ? `${hours} ${suffix}` : `${hours}:${String(mins).padStart(2, "0")} ${suffix}`
}

/** "1 h 30 min", "45 min", "2 h" for a number of minutes. */
export function durationShort(minutes: number): string {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  if (hours === 0) return `${mins} min`
  if (mins === 0) return `${hours} h`
  return `${hours} h ${mins} min`
}

/** "1 hour 30 minutes", for screen readers and prose. */
export function durationLong(minutes: number): string {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (mins > 0 || hours === 0) parts.push(`${mins} ${mins === 1 ? "minute" : "minutes"}`)
  return parts.join(" ")
}

/** "25:04" (minutes:seconds) or "1:05:04" for a number of milliseconds. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const ss = String(secs).padStart(2, "0")
  return hours > 0 ? `${hours}:${String(mins).padStart(2, "0")}:${ss}` : `${mins}:${ss}`
}

/** "one", "two" … "twelve", then digits. */
export function numberWord(value: number): string {
  const words = [
    "no",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
  ]
  return words[value] ?? String(value)
}

/** "December 14" for a date. */
export function monthDay(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric" })
}
