/**
 * How Mosaic reads the shared day: every task is a run of quarter-hour tiles, each tile focused
 * (solid), in progress (filling), or planned (hatched); the grid is rows of one hour, four tiles.
 */

import type { CSSProperties } from "react"

import { QUARTER, type Task } from "../../../lib/tide/data"
import { clock24, numberWord } from "../../../lib/tide/format"
import { focusedMs, type Timer } from "../../../lib/tide/store"

/** One quarter-hour in milliseconds. */
export const TILE_MS = QUARTER * 60_000

/** The six task hues. Each keeps ink text above 4.5:1; `tint` is the pale stripe of the hatch. */
export const HUES = [
  { name: "tomato", solid: "#ff7a5c", tint: "#ffd9cf" },
  { name: "marigold", solid: "#ffc233", tint: "#ffecbd" },
  { name: "mint", solid: "#3fd69a", tint: "#c4f2de" },
  { name: "sky", solid: "#55b8ff", tint: "#cfe9ff" },
  { name: "lilac", solid: "#b89dff", tint: "#e8deff" },
  { name: "bubblegum", solid: "#ff8fcf", tint: "#ffdbef" },
] as const

function hash(text: string): number {
  let value = 0
  for (let index = 0; index < text.length; index++) {
    value = (value * 31 + text.charCodeAt(index)) | 0
  }
  return Math.abs(value)
}

/** A stable hue for a task id: sequential ids walk the six hues, anything else is hashed. */
export function hueIndex(key: string): number {
  const match = /^t(\d+)$/.exec(key)
  const value = match ? Number(match[1]) - 1 : hash(key)
  return ((value % HUES.length) + HUES.length) % HUES.length
}

/** The CSS custom properties that paint a block in its hue. */
export function hueStyle(index: number): CSSProperties {
  const hue = HUES[index] ?? HUES[0]
  return { "--hue": hue.solid, "--tint": hue.tint } as CSSProperties
}

export type TileKind = "focused" | "progress" | "planned"

export interface TileRun {
  /** One entry per quarter-hour of the task. */
  readonly kinds: readonly TileKind[]
  /** How full the tile in progress is, 0 to 1. */
  readonly level: number
  readonly total: number
  /** Whole tiles already focused. */
  readonly focused: number
  /** Tiles still to go, counting a part-filled one. */
  readonly left: number
}

/** Splits focused minutes over tiles: whole tiles solid, the next one part-filled, the rest hatched. */
export function tileRun(totalTiles: number, focusedMinutes: number, running = false): TileRun {
  const exact = Math.min(totalTiles, focusedMinutes / QUARTER)
  // A whisker of rounding never leaves a tile looking unfinished.
  const full = Math.min(totalTiles, Math.floor(exact + 1e-6))
  const level = full < totalTiles ? exact - full : 0
  const kinds: TileKind[] = []
  for (let index = 0; index < totalTiles; index++) {
    if (index < full) kinds.push("focused")
    else if (index === full && (level > 0.001 || running)) kinds.push("progress")
    else kinds.push("planned")
  }
  return { kinds, level, total: totalTiles, focused: full, left: totalTiles - full }
}

/** The tiles of a task of today, with any running session counted in. */
export function taskTiles(task: Task, timer: Timer | null, now: number | null): TileRun {
  const ms = now === null ? task.focusedMs : focusedMs(task, timer, now)
  const running = timer?.taskId === task.id
  return tileRun(task.duration / QUARTER, ms / 60_000, running && !task.done)
}

/** The hours the grid shows: the waking day, stretched to hold every block and the present. */
export function gridRange(
  tasks: readonly Task[],
  nowMinute: number | null,
  wholeDay: boolean,
): { from: number; to: number } {
  if (wholeDay) return { from: 0, to: 24 }
  let from = 7
  let to = 24
  for (const task of tasks) {
    if (task.start === null) continue
    from = Math.min(from, Math.floor(task.start / 60))
    to = Math.max(to, Math.ceil((task.start + task.duration) / 60))
  }
  if (nowMinute !== null) from = Math.min(from, Math.floor(nowMinute / 60))
  return { from, to: Math.min(24, to) }
}

export interface Segment {
  /** Zero-based row within the grid. */
  readonly row: number
  /** Zero-based column, 0 to 3. */
  readonly col: number
  readonly length: number
}

/** Breaks a run of tiles into the pieces each row holds, like a word wrapping across lines. */
export function segments(firstTile: number, count: number): Segment[] {
  const pieces: Segment[] = []
  let tile = firstTile
  let left = count
  while (left > 0) {
    const col = ((tile % 4) + 4) % 4
    const length = Math.min(left, 4 - col)
    pieces.push({ row: Math.floor(tile / 4), col, length })
    tile += length
    left -= length
  }
  return pieces
}

/** The piece that carries the label: the widest, the first of equals. */
export function labelSegment(pieces: readonly Segment[]): number {
  let best = 0
  pieces.forEach((piece, index) => {
    if (piece.length > (pieces[best]?.length ?? 0)) best = index
  })
  return best
}

/** "14:30 to 15:15". */
export function span(start: number, duration: number): string {
  return `${clock24(start)} to ${clock24(start + duration)}`
}

/** "Three", with a capital, for the start of a sentence. */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "three of six", or "no tiles" style words for a count out of a total. */
export function ofWords(count: number, total: number): string {
  return `${count === 0 ? "none" : numberWord(count)} of ${numberWord(total)}`
}

/** "one tile", "six tiles". */
export function tilesWord(count: number): string {
  return `${numberWord(count)} ${count === 1 ? "tile" : "tiles"}`
}
