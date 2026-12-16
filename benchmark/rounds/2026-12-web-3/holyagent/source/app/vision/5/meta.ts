import {
  IconBrain,
  IconCoffee,
  IconHeartbeat,
  IconMail,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"

import { DAY_END, DAY_START, formatClock, type Category } from "../../tide/data"

/** Pixels of stream height for one minute: a 30 minute pebble is 72 px tall. */
export const PX_PER_MIN = 2.4
/** Total height of the stream, from DAY_START to DAY_END. */
export const STREAM_HEIGHT = (DAY_END - DAY_START) * PX_PER_MIN
/** Space kept between two pebbles that touch in time, in pixels. */
export const PEBBLE_GAP = 3

/** The pebble color a category is drawn in; the tone classes live in tones.module.css. */
export type Tone = "sky" | "butter" | "peach" | "rose" | "mint"

export const CATEGORY_TONE: Readonly<Record<Category, Tone>> = {
  deep: "sky",
  admin: "butter",
  meeting: "peach",
  personal: "rose",
  health: "mint",
}

export const CATEGORY_ICON: Readonly<Record<Category, Icon>> = {
  deep: IconBrain,
  admin: IconMail,
  meeting: IconUsers,
  personal: IconCoffee,
  health: IconHeartbeat,
}

/** Id of the visually hidden sentence that explains how to move a pebble with the keyboard. */
export const PEBBLE_HINT_ID = "pebble-keyboard-hint"

/** "9:30 – 11:00 AM", with the suffix said once when both ends share it. */
export function formatRange(start: number, minutes: number): string {
  const from = formatClock(start)
  const to = formatClock(start + minutes)
  return from.endsWith(to.slice(-2)) ? `${from.slice(0, -3)} – ${to}` : `${from} – ${to}`
}

/** "9:30 to 11:00 AM", for announcements. */
export function spokenRange(start: number, minutes: number): string {
  const from = formatClock(start)
  const to = formatClock(start + minutes)
  return from.endsWith(to.slice(-2)) ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`
}

/** "9 AM" for the hour rows of the stream. */
export function hourLabel(minutes: number): string {
  return formatClock(minutes).replace(":00", "")
}

/** Top of a task on the stream, in pixels. */
export function streamTop(start: number): number {
  return (start - DAY_START) * PX_PER_MIN
}

/** A stable small number for an id, so a pebble keeps its shape and its tilt. */
export function hashId(id: string): number {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  }
  return hash
}

const WEEKDAYS: Readonly<Record<string, string>> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
}

export function fullWeekday(short: string): string {
  return WEEKDAYS[short] ?? short
}

/** Joins names as "A", "A and B" or "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ""
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}
