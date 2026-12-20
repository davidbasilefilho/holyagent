/**
 * The reading voice of the daybook: numbers, lengths, times and dates written out the way they
 * would be in a sentence, so figures sit inside the prose instead of standing apart as data.
 */

import { clock24 } from "../../../lib/tide/format"

const ONES = [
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
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
] as const

const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]

/** "twenty-two" for 22; digits from a hundred up. Zero reads as "no". */
export function words(value: number): string {
  const n = Math.round(value)
  if (n < 0 || n > 99) return String(n)
  if (n < 20) return ONES[n] ?? String(n)
  const tens = TENS[Math.floor(n / 10)] ?? ""
  const ones = n % 10
  return ones === 0 ? tens : `${tens}-${ONES[ones] ?? ""}`
}

/** The same, starting a sentence. */
export function Words(value: number): string {
  const text = words(value)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const ORDINALS = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
] as const

/** "twenty-third" for 23 (days of the month). */
export function ordinal(value: number): string {
  if (value <= 20) return ORDINALS[value] ?? String(value)
  if (value === 30) return "thirtieth"
  const tens = value < 30 ? "twenty" : "thirty"
  return `${tens}-${ORDINALS[value % 10] ?? ""}`
}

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
] as const

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

/** "the twentieth of December". */
export function dateWords(date: Date, withMonth = true): string {
  const day = `the ${ordinal(date.getDate())}`
  return withMonth ? `${day} of ${MONTHS[date.getMonth()] ?? ""}` : day
}

export function weekdayOf(date: Date): string {
  return WEEKDAYS[date.getDay()] ?? ""
}

/** "the thirteenth to the nineteenth of December", or across a month end. */
export function spanWords(first: Date, last: Date): string {
  const sameMonth = first.getMonth() === last.getMonth()
  return `${weekdayOf(first)} ${dateWords(first, !sameMonth)} to ${weekdayOf(last)} ${dateWords(last)}`
}

/** A whole number of quarter-hours, read aloud. `unit` false drops "hours" for "four of them". */
function quarters(count: number, unit: boolean): string {
  const hours = Math.floor(count / 4)
  const rest = count % 4
  const part = ["", "a quarter", "a half", "three quarters"][rest] ?? ""
  if (hours === 0) {
    return ["no time", "a quarter of an hour", "half an hour", "three quarters of an hour"][rest] ?? ""
  }
  if (hours === 1 && unit) {
    return rest === 0 ? "an hour" : `an hour and ${part}`
  }
  const whole = words(hours)
  if (!unit) return rest === 0 ? whole : `${whole} and ${part}`
  const adjective = rest === 3 ? "three-quarter" : part
  return rest === 0 ? `${whole} hours` : `${whole} and ${adjective} hours`
}

/** The planned length of a task, exact: "three quarters of an hour", "an hour and a half". */
export function lengthWords(minutes: number): string {
  if (minutes % 15 === 0) return quarters(minutes / 15, true)
  return minutesWords(minutes)
}

/** "fifty minutes", "a minute". */
export function minutesWords(minutes: number): string {
  const n = Math.round(minutes)
  if (n === 1) return "a minute"
  return `${words(n)} minutes`
}

/**
 * An amount of time rounded to quarter-hours, honest about the rounding:
 * "nearly four hours", "a little over two and a half hours". Under an hour reads in minutes.
 */
export function hoursWords(minutes: number, unit = true): string {
  if (minutes < 60) return minutesWords(minutes)
  // Without the unit ("nearly four of them") the figure reads in half-hours, to stay speakable.
  const step = unit ? 15 : 30
  const count = Math.round(minutes / step)
  const diff = minutes - count * step
  const qualifier = diff < -2 ? "nearly " : diff > 2 ? "a little over " : ""
  return `${qualifier}${quarters(count * (step / 15), unit)}`
}

/** Time left on the timer, in words: "twenty-two minutes", "an hour and ten minutes". */
export function leftWords(ms: number): string {
  if (ms <= 0) return "no time"
  if (ms < 60_000) {
    const seconds = Math.ceil(ms / 1000)
    return seconds <= 1 ? "a second" : `${words(seconds)} seconds`
  }
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return minutesWords(minutes)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const head = hours === 1 ? "an hour" : `${words(hours)} hours`
  return rest === 0 ? head : `${head} and ${minutesWords(rest)}`
}

function hourName(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  return words(h % 12 === 0 ? 12 : h % 12)
}

/** "a quarter past two", "twenty to five", "noon", rounded to five minutes. */
export function timeWords(minute: number): string {
  const rounded = Math.round(minute / 5) * 5
  const hour = Math.floor(rounded / 60) % 24
  const mins = rounded % 60
  if (mins === 0) {
    if (hour === 0) return "midnight"
    if (hour === 12) return "noon"
    return `${hourName(hour)} o’clock`
  }
  if (mins === 15) return `a quarter past ${hourName(hour)}`
  if (mins === 30) return `half past ${hourName(hour)}`
  if (mins === 45) return `a quarter to ${hourName(hour + 1)}`
  if (mins < 30) return `${words(mins)} past ${hourName(hour)}`
  return `${words(60 - mins)} to ${hourName(hour + 1)}`
}

/** "It is just after twenty past two." */
export function presentWords(minute: number): string {
  const whole = Math.floor(minute)
  const diff = whole - Math.round(whole / 5) * 5
  const qualifier = diff > 0 ? "just after " : diff < 0 ? "nearly " : ""
  return `${qualifier}${timeWords(whole)}`
}

/** The margin's clock: "14:15". */
export function clock(minute: number): string {
  return clock24(minute)
}

/** "14:15 to 15:00", for announcements. */
export function span(start: number, duration: number): string {
  return `${clock24(start)} to ${clock24(start + duration)}`
}

/** Lower-case roman numerals for the foot list: "iv". */
export function roman(value: number): string {
  const table: readonly (readonly [number, string])[] = [
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ]
  let rest = value
  let out = ""
  for (const [amount, glyph] of table) {
    while (rest >= amount) {
      out += glyph
      rest -= amount
    }
  }
  return out
}

/** "‘A’", "‘A’ and ‘B’", "‘A’, ‘B’ and ‘C’". */
export function titles(list: readonly string[]): string {
  const quoted = list.map((title) => `‘${title}’`)
  if (quoted.length <= 1) return quoted.join("")
  return `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1) ?? ""}`
}

/** Week table figures: "5:30" hours and minutes. */
export function hm(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return `${h}:${String(m).padStart(2, "0")}`
}
