import type { Range } from "../../tide/plan"

/** Half the width of the water, and of the pale banks with the water between them. */
export const WATER = 24
export const BANK = 42

const SIDE = 46
const TOP = 48
const BOTTOM = 62
/** The least and the most room between one bend of the stream and the next. */
const GAP = { least: 112, most: 150 }
/** The least length of an hour, so the smallest pebble fits in its quarter. */
const HOUR = 128
const LEAD = 20

interface Point {
  readonly x: number
  readonly y: number
}

export interface Box extends Point {
  readonly w: number
  readonly h: number
}

/** The stream of a day: where every minute lies on it. */
export interface Course {
  readonly width: number
  readonly height: number
  /** The whole stream as a path, with a little water before the first hour and after the last. */
  readonly path: string
  /** How far along that path a minute lies. */
  readonly along: (minute: number) => number
  readonly pointAt: (minute: number, further?: number) => Point
  /** A point beside the stream at a minute: above it, or outside its bend. */
  readonly beside: (minute: number, distance: number) => Point
  readonly stretch: (from: number, to: number) => string
  readonly minuteNear: (point: Point) => number
}

const draw = (points: ReadonlyArray<Point>) =>
  points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join("")

/** Lays the hours along rows that run right, bend, run back left and so on down the space. */
export const courseOf = (
  size: { readonly width: number; readonly height: number },
  range: Range,
): Course => {
  const { width } = size
  const minutes = range.to - range.from
  const lengthOf = (rows: number, gap: number) =>
    rows * Math.max(60, width - SIDE * 2 - gap) + ((rows - 1) * Math.PI * gap) / 2
  // At least as many rows as fill the height, and more when the hours would get too short.
  let rows = Math.max(2, Math.floor((size.height - TOP - BOTTOM) / GAP.most) + 1)
  while (lengthOf(rows, GAP.least) < (minutes / 60) * HOUR) rows += 1
  const room = (size.height - TOP - BOTTOM) / (rows - 1)
  const gap = Math.max(GAP.least, Math.min(GAP.most, room))
  const radius = gap / 2
  const left = SIDE + radius
  const right = Math.max(left + 60, width - SIDE - radius)

  const points: Array<Point> = []
  for (let row = 0; row < rows; row += 1) {
    const forward = row % 2 === 0
    const steps = Math.ceil((right - left) / 6)
    for (let step = 0; step <= steps; step += 1) {
      const share = forward ? step / steps : 1 - step / steps
      // A slow swell, level at both ends, keeps the rows soft and parallel.
      const swell = 9 * Math.sin(2 * Math.PI * share) * Math.sin(Math.PI * share)
      points.push({ x: left + (right - left) * share, y: TOP + row * gap + swell })
    }
    if (row === rows - 1) break
    const side = forward ? 1 : -1
    for (let step = 1; step < 28; step += 1) {
      const angle = (Math.PI * step) / 28
      points.push({
        x: (forward ? right : left) + side * radius * Math.sin(angle),
        y: TOP + row * gap + radius * (1 - Math.cos(angle)),
      })
    }
  }

  const lengths = [0]
  for (const [index, point] of points.entries()) {
    const before = points[index - 1]
    if (before === undefined) continue
    lengths.push((lengths[index - 1] ?? 0) + Math.hypot(point.x - before.x, point.y - before.y))
  }
  const total = lengths.at(-1) ?? 1
  const lengthAt = (minute: number) =>
    Math.max(0, Math.min(total, ((minute - range.from) / minutes) * total))

  /** The point at a length, with the direction the water flows there. */
  const at = (length: number) => {
    const next = Math.max(
      1,
      lengths.findIndex((entry) => entry >= length),
    )
    const from = points[next - 1] ?? { x: 0, y: 0 }
    const to = points[next] ?? from
    const start = lengths[next - 1] ?? 0
    const reach = (lengths[next] ?? start) - start || 1
    const share = (length - start) / reach
    return {
      x: from.x + (to.x - from.x) * share,
      y: from.y + (to.y - from.y) * share,
      flow: { x: (to.x - from.x) / reach, y: (to.y - from.y) / reach },
    }
  }

  const first = points[0] ?? { x: 0, y: 0 }
  const last = points.at(-1) ?? first
  const onwards = rows % 2 === 1 ? LEAD : -LEAD
  return {
    width,
    height: TOP + BOTTOM + (rows - 1) * gap,
    path: draw([{ x: first.x - LEAD, y: first.y }, ...points, { x: last.x + onwards, y: last.y }]),
    along: (minute) => LEAD + lengthAt(minute),
    pointAt: (minute, further = 0) => {
      const { x, y } = at(Math.min(total, lengthAt(minute) + further))
      return { x, y }
    },
    beside: (minute, distance) => {
      const { x, y, flow } = at(lengthAt(minute))
      if (Math.abs(flow.x) > 0.6) return { x, y: y - distance }
      const outside = x > width / 2 ? 1 : -1
      return { x: x + outside * Math.abs(flow.y) * distance, y: y - flow.x * outside * distance }
    },
    stretch: (from, to) => {
      const [start, end] = [lengthAt(from), lengthAt(to)]
      const inner = points.filter((_, index) => {
        const length = lengths[index] ?? 0
        return length > start && length < end
      })
      return draw([at(start), ...inner, at(end)])
    },
    minuteNear: ({ x, y }) => {
      let nearest = 0
      let least = Number.POSITIVE_INFINITY
      for (const [index, point] of points.entries()) {
        const distance = Math.hypot(point.x - x, point.y - y)
        if (distance >= least) continue
        least = distance
        nearest = index
      }
      return range.from + ((lengths[nearest] ?? 0) / total) * minutes
    },
  }
}

/** The width of a pebble: a longer task is a larger one. */
export const sizeOf = (minutes: number) => Math.round(Math.min(88, 9.4 * minutes ** 0.45))

/** Where a pebble lies: its near edge at the start of its time, and its middle that far on. */
export const restOf = (course: Course, start: number, minutes: number) =>
  course.pointAt(start, sizeOf(minutes) / 2 - 4)

const LETTER = 6.8
const LINE = 16

/** How many lines a title takes in a width, and how wide its longest line is. */
const wrap = (title: string, width: number) => {
  let lines = 1
  let line = 0
  let widest = 0
  for (const word of title.split(" ")) {
    const length = word.length * LETTER
    if (line > 0 && line + LETTER + length > width) {
      lines += 1
      line = length
    } else line += (line > 0 ? LETTER : 0) + length
    widest = Math.max(widest, line)
  }
  return { lines: Math.min(3, lines), widest: Math.min(width, widest), whole: lines <= 3 }
}

const overlap = (one: Box, other: Box) =>
  Math.max(0, Math.min(one.x + one.w, other.x + other.w) - Math.max(one.x, other.x)) *
  Math.max(0, Math.min(one.y + one.h, other.y + other.h) - Math.max(one.y, other.y))

export interface Labelled extends Point {
  readonly size: number
  readonly title: string
}

/**
 * Finds a place for the card with each pebble's title: under it when there is room, and otherwise
 * over or beside it, wherever the card covers the least of the other pebbles, cards and hours.
 */
export const placeCards = (
  pebbles: ReadonlyArray<Labelled>,
  marks: ReadonlyArray<Box>,
  { width, height }: Pick<Course, "width" | "height">,
): ReadonlyArray<Box> => {
  const stones = pebbles.map(({ x, y, size }) => ({
    x: x - size / 2,
    y: y - size / 2,
    w: size,
    h: size,
  }))
  const cards: Array<Box> = []
  for (const [index, { x, y, size, title }] of pebbles.entries()) {
    const reach = size / 2
    let best: Box | null = null
    let least = Number.POSITIVE_INFINITY
    for (const [narrower, room] of [134, 112, 92, 74].entries()) {
      const { lines, widest, whole } = wrap(title, room)
      const w = Math.ceil(widest) + 16
      const h = lines * LINE + 6
      const spots = [
        [x - w / 2, y + reach + 2, 0],
        [x - w * 0.25, y + reach + 2, 30],
        [x - w * 0.75, y + reach + 2, 30],
        [x - w / 2, y - reach - 2 - h, 160],
        [x - w * 0.25, y - reach - 2 - h, 190],
        [x - w * 0.75, y - reach - 2 - h, 190],
        [x + reach + 3, y - h / 2, 220],
        [x - reach - 3 - w, y - h / 2, 220],
        [x + reach * 0.7 + 3, y + reach * 0.7, 120],
        [x - reach * 0.7 - 3 - w, y + reach * 0.7, 120],
      ] as const
      for (const [left, top, dislike] of spots) {
        const box = { x: left, y: top, w, h }
        const outside = w * h - overlap(box, { x: 2, y: 2, w: width - 4, h: height - 4 })
        const cost =
          dislike +
          narrower * 40 +
          (whole ? 0 : 600) +
          outside * 20 +
          stones.reduce((sum, stone, at) => sum + (at === index ? 0 : overlap(box, stone) * 4), 0) +
          cards.reduce((sum, card) => sum + overlap(box, card) * 8, 0) +
          marks.reduce((sum, mark) => sum + overlap(box, mark) * 3, 0)
        if (cost >= least) continue
        least = cost
        best = box
      }
    }
    if (best !== null) cards.push(best)
  }
  return cards
}
