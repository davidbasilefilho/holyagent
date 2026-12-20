/**
 * The page geometry of the daybook. Each task is a line of text written at its time; the blank
 * space before a line is proportional to the free time before it (with a floor so lines never
 * touch and a cap so a long afternoon does not run off the page). The page is a strip of
 * segments, each mapping a span of minutes onto its own height, so a minute can be found on the
 * page (the present mark, an insertion rule) without measuring, and a pointer's height can be
 * turned back into a minute by reading the segments' boxes.
 */

import { DAY_MINUTES, type Task } from "../../../lib/tide/data"

/** Pixels of white space per free minute. */
export const PX_PER_MINUTE = 1.1
/** The least space between two lines that follow each other without a pause. */
export const GAP_FLOOR = 10
/** The most space a single pause may take. */
export const GAP_CAP = 176

export type Scheduled = Task & { readonly start: number }

export interface GapSegment {
  readonly kind: "gap"
  readonly key: string
  readonly from: number
  readonly to: number
  readonly px: number
}

export interface LineSegment {
  readonly kind: "line"
  readonly key: string
  readonly from: number
  readonly to: number
  readonly task: Scheduled
}

export type Segment = GapSegment | LineSegment

export interface Entry {
  readonly gap: GapSegment
  readonly line: LineSegment
}

export interface Page {
  readonly entries: readonly Entry[]
  readonly tail: GapSegment
  readonly from: number
  readonly to: number
}

export function gapPx(minutes: number): number {
  return Math.round(Math.min(GAP_CAP, GAP_FLOOR + Math.max(0, minutes) * PX_PER_MINUTE))
}

function ceilHour(minute: number): number {
  return Math.ceil(minute / 60) * 60
}

/**
 * Lays out the day. `now` and `extra` (a span being placed) are always kept inside the page, with
 * a little paper before the first line and an hour or so after the last.
 */
export function buildPage(
  scheduled: readonly Scheduled[],
  now: number | null,
  extra: { start: number; duration: number } | null,
): Page {
  const starts = scheduled.map((task) => task.start)
  const ends = scheduled.map((task) => task.start + task.duration)
  if (now !== null) {
    starts.push(now)
    ends.push(now)
  }
  if (extra) {
    starts.push(extra.start)
    ends.push(extra.start + extra.duration)
  }
  const earliest = starts.length > 0 ? Math.min(...starts) : 9 * 60
  const latest = ends.length > 0 ? Math.max(...ends) : 17 * 60
  const from = Math.max(0, Math.floor((earliest - 30) / 15) * 15)
  const to = Math.min(DAY_MINUTES, Math.max(Math.ceil((latest + 75) / 15) * 15, from + 4 * 60))

  const entries: Entry[] = []
  let cursor = from
  for (const task of scheduled) {
    const gapTo = Math.max(cursor, task.start)
    entries.push({
      gap: {
        kind: "gap",
        key: `gap-${task.id}`,
        from: cursor,
        to: gapTo,
        px: gapPx(gapTo - cursor),
      },
      line: {
        kind: "line",
        key: `line-${task.id}`,
        from: task.start,
        to: task.start + task.duration,
        task,
      },
    })
    cursor = Math.max(cursor, task.start + task.duration)
  }
  const tailTo = Math.max(cursor, to)
  const empty = scheduled.length === 0
  return {
    entries,
    tail: {
      kind: "gap",
      key: "tail",
      from: cursor,
      to: tailTo,
      px: empty ? 300 : gapPx(tailTo - cursor),
    },
    from,
    to: tailTo,
  }
}

export interface Location {
  readonly key: string
  /** 0–100, the height within the segment. */
  readonly pct: number
}

/** Where a minute falls on the page. Gaps win over lines at a shared boundary. */
export function locate(page: Page, minute: number): Location | null {
  const segments: Segment[] = []
  for (const entry of page.entries) segments.push(entry.gap, entry.line)
  segments.push(page.tail)
  for (const segment of segments) {
    const span = segment.to - segment.from
    if (span <= 0) {
      if (minute === segment.from && segment.kind === "gap" && segment.key === "tail") {
        return { key: segment.key, pct: 0 }
      }
      continue
    }
    if (minute >= segment.from && minute < segment.to) {
      return { key: segment.key, pct: ((minute - segment.from) / span) * 100 }
    }
  }
  if (minute >= page.tail.to) return { key: page.tail.key, pct: 100 }
  return null
}

/** The whole hours inside a gap that have room for a light mark in the margin. */
export function hourMarks(gap: GapSegment): { hour: number; pct: number }[] {
  const span = gap.to - gap.from
  if (span <= 0) return []
  const marks: { hour: number; pct: number }[] = []
  const pxPerMinute = gap.px / span
  if (pxPerMinute * 60 < 22) return marks
  for (let minute = ceilHour(gap.from + 1); minute < gap.to; minute += 60) {
    const y = (minute - gap.from) * pxPerMinute
    if (y < 16 || gap.px - y < 16) continue
    marks.push({ hour: (minute / 60) % 24, pct: (y / gap.px) * 100 })
  }
  return marks
}

/**
 * The minute under a viewport height, read from the segments' boxes (`data-from`, `data-to`).
 * Above the page reads as its first minute and below it as its last.
 */
export function minuteAt(container: HTMLElement, clientY: number): number | null {
  const nodes = container.querySelectorAll<HTMLElement>("[data-from]")
  let last: { to: number } | null = null
  for (const node of nodes) {
    const from = Number(node.dataset.from)
    const to = Number(node.dataset.to)
    const rect = node.getBoundingClientRect()
    if (last === null && clientY < rect.top) return from
    if (clientY >= rect.top && clientY < rect.bottom) {
      const share = rect.height > 0 ? (clientY - rect.top) / rect.height : 0
      return from + share * (to - from)
    }
    last = { to }
  }
  return last ? last.to : null
}
