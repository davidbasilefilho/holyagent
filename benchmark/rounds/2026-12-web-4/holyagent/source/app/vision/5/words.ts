import type { TaskKind } from "../../tide/data"
import { numberWords, speakDuration } from "../../tide/time"

/** The kinds as the edit form names them. */
export const KIND_LABEL: Record<TaskKind, string> = {
  deep: "Deep work",
  admin: "Admin",
  meeting: "Meeting",
  personal: "Personal",
  errand: "Errand",
  health: "Health",
}

/** The kinds as a margin note names them: "45 minutes of exercise". */
const KIND_NOUN: Record<TaskKind, string> = {
  deep: "deep work",
  admin: "admin",
  meeting: "meetings",
  personal: "personal time",
  errand: "errands",
  health: "exercise",
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function hoursInWords(hours: number): string {
  return hours === 1 ? "an hour" : `${numberWords(hours)} hours`
}

/**
 * A length as a margin note says it, hours in words and minutes in figures, so the numerals sit in
 * the sentence: "45 minutes", "an hour and a half", "two hours and 15 minutes".
 */
export function durationPhrase(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} ${rest === 1 ? "minute" : "minutes"}`
  if (rest === 0) return hoursInWords(hours)
  if (rest === 30)
    return hours === 1 ? "an hour and a half" : `${numberWords(hours)} and a half hours`
  return `${hoursInWords(hours)} and ${rest} ${rest === 1 ? "minute" : "minutes"}`
}

/** A stretch of milliseconds as a screen reader hears it: under a minute is not "0 minutes". */
export function speakSpan(ms: number): string {
  if (ms < 60_000) return "less than a minute"
  return speakDuration(Math.round(ms / 60_000))
}

/** A length entirely in words, for the letter: "five hours and ten minutes". */
export function durationWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const restWords = `${numberWords(rest)} ${rest === 1 ? "minute" : "minutes"}`
  if (hours === 0) return restWords
  if (rest === 0) return hoursInWords(hours)
  if (rest === 30 && hours === 1) return "an hour and a half"
  return `${hoursInWords(hours)} and ${restWords}`
}

/** "an hour and a half of deep work". */
export function kindPhrase(minutes: number, kind: TaskKind): string {
  return `${durationPhrase(minutes)} of ${KIND_NOUN[kind]}`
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
  "twenty-first",
  "twenty-second",
  "twenty-third",
  "twenty-fourth",
  "twenty-fifth",
  "twenty-sixth",
  "twenty-seventh",
  "twenty-eighth",
  "twenty-ninth",
  "thirtieth",
  "thirty-first",
]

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

/** The longest date `longDate` writes, kept invisible under it so the line never changes height. */
export const LONGEST_DATE = "Wednesday, the twenty-seventh of September"

/** "Sunday, the twentieth of December", as a diarist heads the page. Call only after hydration. */
export function longDate(epochMs: number): string {
  const date = new Date(epochMs)
  const weekday = WEEKDAYS[date.getDay()] ?? ""
  const month = MONTHS[date.getMonth()] ?? ""
  return `${weekday}, the ${ORDINALS[date.getDate()] ?? String(date.getDate())} of ${month}`
}
