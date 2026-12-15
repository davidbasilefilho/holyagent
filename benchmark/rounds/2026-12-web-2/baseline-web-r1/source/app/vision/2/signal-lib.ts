import type { CSSProperties } from "react"

import { DAY_END, DAY_START, type TagId } from "../../../lib/tide"

/** Shared constants and helpers of the Signal vision. */

/** Pixels per minute on the tape: 150 px per hour. */
export const PX = 2.5
export const TAPE_W = (DAY_END - DAY_START) * PX
export const LANE_H = 58

export const xOf = (minute: number) => (minute - DAY_START) * PX

/** Signal hues for tags, all AA on the dark panels. */
export const TAG_COLOR: Readonly<Record<TagId, string>> = {
  deep: "#f0b44c",
  meet: "#9db1ff",
  admin: "#b9c4bc",
  learn: "#cfa6ff",
  life: "#84d991",
}

/** Inline style that hands a tag's color to CSS as `--tag`. */
export function tagVar(tag: TagId): CSSProperties {
  return { "--tag": TAG_COLOR[tag] } as CSSProperties
}

/** Three-letter channel codes. */
export const TAG_CODE: Readonly<Record<TagId, string>> = {
  deep: "DEP",
  meet: "MTG",
  admin: "ADM",
  learn: "LRN",
  life: "PER",
}

const TAG_WORDS: Readonly<Record<string, TagId>> = {
  deep: "deep",
  work: "deep",
  focus: "deep",
  meet: "meet",
  meeting: "meet",
  meetings: "meet",
  mtg: "meet",
  admin: "admin",
  adm: "admin",
  learn: "learn",
  learning: "learn",
  read: "learn",
  life: "life",
  personal: "life",
  per: "life",
}

export interface ParsedCommand {
  readonly title: string
  readonly tag: TagId | null
  readonly durationMin: number | null
  readonly startMin: number | null
}

/**
 * Parses a command line such as "Write tests 45m #deep @14:30":
 * `45m`, `1h`, `1h30`, `1.5h` set the duration, `#tag` the tag and `@hh:mm` a start time.
 */
export function parseCommand(input: string): ParsedCommand {
  const words: string[] = []
  let tag: TagId | null = null
  let durationMin: number | null = null
  let startMin: number | null = null
  for (const token of input.trim().split(/\s+/)) {
    if (!token) continue
    const lower = token.toLowerCase()
    const tagMatch = /^#([a-z]+)$/.exec(lower)
    if (tagMatch?.[1] && TAG_WORDS[tagMatch[1]]) {
      tag = TAG_WORDS[tagMatch[1]] ?? null
      continue
    }
    const minutes = /^(\d{1,3})(m|min|mins)$/.exec(lower)
    if (minutes?.[1]) {
      durationMin = Number(minutes[1])
      continue
    }
    const hours = /^(\d+(?:\.\d+)?)h$/.exec(lower)
    if (hours?.[1]) {
      durationMin = Math.round(Number(hours[1]) * 60)
      continue
    }
    const both = /^(\d+)h(\d{1,2})m?$/.exec(lower)
    if (both?.[1] && both[2]) {
      durationMin = Number(both[1]) * 60 + Number(both[2])
      continue
    }
    const at = /^@(\d{1,2}):?(\d{2})$/.exec(lower)
    if (at?.[1] && at[2]) {
      const value = Number(at[1]) * 60 + Number(at[2])
      if (value >= DAY_START && value < DAY_END) {
        startMin = value
        continue
      }
    }
    words.push(token)
  }
  return {
    title: words.join(" "),
    tag,
    durationMin: durationMin !== null && durationMin >= 5 ? Math.min(durationMin, 480) : null,
    startMin,
  }
}

/** Minutes of focus in each hour of the day for a list of blocks (24 entries). */
export function minutesByHour(blocks: readonly { startMin: number; endMin: number }[]): number[] {
  const hours = Array.from({ length: 24 }, () => 0)
  for (const block of blocks) {
    for (let m = block.startMin; m < block.endMin; m++) {
      const h = Math.floor(m / 60)
      hours[h] = (hours[h] ?? 0) + 1
    }
  }
  return hours
}

/** "HH:MM" for a time input. */
export function toTimeValue(minute: number): string {
  const h = Math.floor(minute / 60)
  const m = Math.round(minute % 60)
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

export function fromTimeValue(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value)
  if (!match?.[1] || !match[2]) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
