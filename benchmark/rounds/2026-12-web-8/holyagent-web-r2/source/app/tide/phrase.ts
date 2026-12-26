import { CATEGORIES, type Category, DAY_END, DAY_START } from "./data"
import type { Draft } from "./store"

const LENGTH =
  /(?:^|\s)(?:(\d+)\s?h(?:ours?)?\s?(\d+)?\s?(?:m(?:in)?)?|(\d+)\s?m(?:in(?:utes)?)?)(?=\s|$)/i
const TIME = /(?:^|\s)(?:at\s+|@\s?)?(\d{1,2}):(\d{2})(?=\s|$)/i
const TAG = /(?:^|\s)#(\w+)(?=\s|$)/

const quarter = (minutes: number) => Math.round(minutes / 15) * 15

/** Takes a time such as `14:30` out of a phrase. */
export const readTime = (phrase: string) => {
  const match = TIME.exec(phrase)
  const minutes = match === null ? Number.NaN : Number(match[1]) * 60 + Number(match[2])
  return minutes >= DAY_START && minutes < DAY_END
    ? { at: quarter(minutes), rest: phrase.replace(TIME, " ").trim() }
    : { at: null, rest: phrase.trim() }
}

/** Reads a task from a short phrase: `Call mum 45m #home`. Without a length it takes 30 minutes. */
export const readTask = (phrase: string): Draft => {
  const spoken = LENGTH.exec(phrase)
  const minutes =
    spoken === null
      ? 30
      : spoken[3] === undefined
        ? Number(spoken[1]) * 60 + Number(spoken[2] ?? 0)
        : Number(spoken[3])
  const tag = TAG.exec(phrase)?.[1]?.toLowerCase()
  const category: Category = CATEGORIES.find((name) => name === tag) ?? "deep"
  return {
    title: phrase.replace(LENGTH, " ").replace(TAG, " ").replace(/\s+/g, " ").trim(),
    category,
    duration: Math.min(240, Math.max(15, quarter(minutes))),
  }
}
