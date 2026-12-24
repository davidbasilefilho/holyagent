import { CATEGORIES, type Category, CATEGORY_NAMES, MAX_DURATION, STEP } from "./data"
import type { TaskDraft } from "./planner"

const TIME = /\s(?:at|@)\s?(\d{1,2})(?::(\d{2}))?(?=\s|$)/i
const TAG = /\s#(\w+)/
/** The length ends the phrase and needs its unit, so that a title may hold numbers. */
const HOURS = /\s(\d+(?:\.\d+)?)\s?h(?:ours?)?(?:\s?(\d+)\s?(?:m(?:in(?:utes)?)?)?)?\s*$/i
const MINUTES = /\s(\d+)\s?m(?:in(?:utes)?)?\s*$/i

const categoryOf = (tag: string | undefined): Category =>
  CATEGORIES.find(
    (category) =>
      tag !== undefined && CATEGORY_NAMES[category].toLowerCase().startsWith(tag.toLowerCase()),
  ) ?? "admin"

const quarter = (minutes: number) => Math.round(minutes / STEP) * STEP

/** Reads a clock time, `14:30` or `9`, as minutes after midnight on a quarter hour. */
export const parseTime = (hour: string | undefined, minute: string | undefined) =>
  quarter(Number(hour ?? 0) * 60 + Number(minute ?? 0))

/** Reads a typed phrase, `Call Mum 15m at 14:30 #home`, as a task. Only the title is required. */
export const parsePhrase = (phrase: string): TaskDraft => {
  const tag = TAG.exec(phrase)
  const untagged = phrase.replace(TAG, "")
  const time = TIME.exec(untagged)
  const timeless = untagged.replace(TIME, "")
  const inHours = HOURS.exec(timeless)
  const inMinutes = MINUTES.exec(timeless)
  const minutes =
    inHours !== null
      ? Number(inHours[1]) * 60 + Number(inHours[2] ?? 0)
      : inMinutes !== null
        ? Number(inMinutes[1])
        : 30
  return {
    title: timeless.slice(0, (inHours ?? inMinutes)?.index).trim(),
    category: categoryOf(tag?.[1]),
    duration: Math.min(MAX_DURATION, Math.max(STEP, quarter(minutes))),
    start: time === null ? null : parseTime(time[1], time[2]),
  }
}
