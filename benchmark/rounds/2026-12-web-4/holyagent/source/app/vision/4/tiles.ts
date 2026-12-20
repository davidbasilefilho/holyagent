import { DAY_END, DAY_START, type Task, type TaskKind } from "../../tide/data"
import { formatClock, formatDuration, numberWords, overlaps } from "../../tide/time"

/** One tile is a quarter-hour; one row of the grid is an hour of four tiles. */
export const TILE_MINUTES = 15
export const COLUMNS = 4
export const ROWS = (DAY_END - DAY_START) / 60
export const TILE_COUNT = ROWS * COLUMNS

/** The tiles a task of `minutes` takes: every started quarter-hour counts as a tile. */
export function tileCount(minutes: number): number {
  return Math.max(1, Math.ceil(minutes / TILE_MINUTES))
}

/** The grid tile a start time falls in, counted from 07:00. */
export function tileAt(start: number): number {
  return Math.floor((start - DAY_START) / TILE_MINUTES)
}

/** The start time of a grid tile. */
export function startOfTile(tile: number): number {
  return DAY_START + tile * TILE_MINUTES
}

/** One row's run of a block: `offset` is the index, within the task, of the run's first tile. */
export interface Segment {
  readonly row: number
  readonly col: number
  readonly span: number
  readonly offset: number
}

/**
 * Splits a run of `count` tiles beginning at grid tile `first` into rows of four, the way words wrap
 * in a line of text. Tiles outside the grid are dropped.
 */
export function segments(first: number, count: number, limit = TILE_COUNT): Segment[] {
  const runs: Segment[] = []
  let tile = Math.max(0, first)
  const end = Math.min(limit, first + count)
  while (tile < end) {
    const row = Math.floor(tile / COLUMNS)
    const col = tile % COLUMNS
    const span = Math.min(COLUMNS - col, end - tile)
    runs.push({ row, col, span, offset: tile - first })
    tile += span
  }
  return runs
}

/** How full tile `index` of a task is, from 0 to 1, after `spentMinutes` of focus. */
export function tileFill(minutes: number, spentMinutes: number, index: number): number {
  const from = index * TILE_MINUTES
  const length = Math.min(TILE_MINUTES, minutes - from)
  if (length <= 0) return 0
  return Math.min(1, Math.max(0, (spentMinutes - from) / length))
}

/** Tiles completely filled by focus. */
export function filledTiles(minutes: number, spentMinutes: number): number {
  const count = tileCount(minutes)
  let filled = 0
  for (let index = 0; index < count; index += 1) {
    if (tileFill(minutes, spentMinutes, index) >= 1) filled += 1
  }
  return filled
}

export const KIND_LABEL: Record<TaskKind, string> = {
  deep: "Deep work",
  admin: "Admin",
  meeting: "Meeting",
  personal: "Personal",
  errand: "Errand",
  health: "Health",
}

/** "three of six left" style counts, written plainly. */
export function leftText(left: number, total: number): string {
  if (left === 0) return `all ${numberWords(total)} filled`
  return `${numberWords(left)} of ${numberWords(total)} left`
}

/** "one tile" or "six tiles". */
export function tilesText(count: number): string {
  return `${numberWords(count)} ${count === 1 ? "tile" : "tiles"}`
}

/** Sentence-case first letter, for counts that open a line. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The span a task covers on the grid: its tiles, so the end is rounded up to the quarter-hour. */
export function rangeText(start: number, minutes: number): string {
  return `${formatClock(start)} to ${formatClock(start + tileCount(minutes) * TILE_MINUTES)}`
}

/** Focus time for a sentence: whole minutes, or "less than a minute" rather than "0 min". */
export function focusedText(minutes: number): string {
  return minutes < 0.5 ? "less than a minute" : formatDuration(minutes)
}

/** The latest start that still ends by 23:00. */
export function lastStart(minutes: number): number {
  const latest = DAY_END - tileCount(minutes) * TILE_MINUTES
  return Math.max(DAY_START, latest)
}

/** Keeps a start on the quarter-hour grid and inside the day. */
export function clampStart(start: number, minutes: number): number {
  const snapped = Math.round(start / TILE_MINUTES) * TILE_MINUTES
  return Math.min(lastStart(minutes), Math.max(DAY_START, snapped))
}

/** The first scheduled task (other than `id`) that a span would overlap, or null. */
export function clashWith(
  tasks: readonly Task[],
  id: string | null,
  start: number,
  minutes: number,
): Task | null {
  const span = tileCount(minutes) * TILE_MINUTES
  return (
    tasks.find(
      (task) =>
        task.id !== id &&
        task.start !== null &&
        overlaps(start, span, task.start, tileCount(task.minutes) * TILE_MINUTES),
    ) ?? null
  )
}

/** The free start nearest to `desired`, searching both ways in quarter-hours; null if none fits. */
export function nearestFree(
  tasks: readonly Task[],
  id: string,
  minutes: number,
  desired: number,
): number | null {
  const first = clampStart(desired, minutes)
  const last = lastStart(minutes)
  for (let step = 0; step <= TILE_COUNT; step += 1) {
    for (const candidate of [first + step * TILE_MINUTES, first - step * TILE_MINUTES]) {
      if (candidate < DAY_START || candidate > last) continue
      if (clashWith(tasks, id, candidate, minutes) === null) return candidate
    }
  }
  return null
}

/** The first free start at or after `from`; falls back to the free start nearest to it. */
export function firstFreeFrom(
  tasks: readonly Task[],
  id: string,
  minutes: number,
  from: number,
): number | null {
  const last = lastStart(minutes)
  for (let start = clampStart(from, minutes); start <= last; start += TILE_MINUTES) {
    if (clashWith(tasks, id, start, minutes) === null) return start
  }
  return nearestFree(tasks, id, minutes, from)
}

/** Where "the next free slot" starts looking: now, during the day, or else 09:00. */
export function lookFrom(nowMinutes: number): number {
  return nowMinutes >= DAY_START && nowMinutes < DAY_END
    ? Math.ceil(nowMinutes / TILE_MINUTES) * TILE_MINUTES
    : 9 * 60
}

/** Every quarter-hour start from 07:00 to 22:45, for the start-time picker. */
export const START_OPTIONS: readonly number[] = Array.from(
  { length: TILE_COUNT },
  (_, index) => DAY_START + index * TILE_MINUTES,
)
