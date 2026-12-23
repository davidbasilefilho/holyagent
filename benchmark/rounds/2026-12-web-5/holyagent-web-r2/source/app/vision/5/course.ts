import { DAY_END, DAY_START } from "../../lib/data"

/** The course of the stream: a line that winds down the page, with the day's hours along it. */
export interface Course {
  readonly width: number
  readonly height: number
  readonly path: string
  /** Where a minute of the day lies, and which way the stream runs there. */
  readonly at: (minutes: number) => Spot
  /** The minute nearest to a point, and how far the point is from the water. */
  readonly near: (x: number, y: number) => { readonly minutes: number; readonly distance: number }
}

export interface Spot {
  readonly x: number
  readonly y: number
  /** The direction of the stream, as a unit vector. */
  readonly dx: number
  readonly dy: number
}

interface Shape {
  readonly width: number
  /** How many times the stream crosses the page. */
  readonly rows: number
  /** The distance from one crossing to the next. */
  readonly pitch: number
  readonly top: number
  readonly bottom: number
  /** The room left beside a bend for its hour. */
  readonly margin: number
}

const STEP = 3
const round = (value: number) => Math.round(value * 10) / 10

/** Lays a course out: straight-ish crossings joined by half circles, measured along its length. */
export const createCourse = ({ width, rows, pitch, top, bottom, margin }: Shape): Course => {
  const bend = pitch / 2
  const left = margin + bend
  const right = width - margin - bend
  const points: Array<{ x: number; y: number }> = []
  for (let row = 0; row < rows; row += 1) {
    const forward = row % 2 === 0
    const y = top + row * pitch
    const steps = Math.max(1, Math.round((right - left) / STEP))
    for (let step = 0; step <= steps; step += 1) {
      const share = step / steps
      const x = forward ? left + share * (right - left) : right - share * (right - left)
      // A slight swell, level at both ends so it runs into the bends without a kink.
      points.push({ x, y: y - Math.sin(share * Math.PI) ** 2 * 9 })
    }
    if (row === rows - 1) break
    const turns = Math.round((Math.PI * bend) / STEP)
    for (let step = 1; step < turns; step += 1) {
      const angle = (step / turns) * Math.PI
      points.push({
        x: forward ? right + Math.sin(angle) * bend : left - Math.sin(angle) * bend,
        y: y + bend - Math.cos(angle) * bend,
      })
    }
  }

  const lengths = [0]
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    if (a === undefined || b === undefined) continue
    lengths.push((lengths[index - 1] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y))
  }
  const total = lengths.at(-1) ?? 1
  const day = DAY_END - DAY_START

  const at = (minutes: number): Spot => {
    const wanted = Math.max(0, Math.min(1, (minutes - DAY_START) / day)) * total
    const found = lengths.findIndex((length) => length >= wanted)
    const index = Math.max(1, found === -1 ? points.length - 1 : found)
    const a = points[index - 1] ?? { x: 0, y: 0 }
    const b = points[index] ?? a
    const step = (lengths[index] ?? 0) - (lengths[index - 1] ?? 0) || 1
    const share = (wanted - (lengths[index - 1] ?? 0)) / step
    return {
      x: round(a.x + (b.x - a.x) * share),
      y: round(a.y + (b.y - a.y) * share),
      dx: (b.x - a.x) / step,
      dy: (b.y - a.y) / step,
    }
  }

  const near = (x: number, y: number) => {
    let index = 0
    let distance = Infinity
    points.forEach((point, candidate) => {
      const away = Math.hypot(point.x - x, point.y - y)
      if (away < distance) {
        distance = away
        index = candidate
      }
    })
    return { minutes: DAY_START + ((lengths[index] ?? 0) / total) * day, distance }
  }

  return {
    width,
    height: top + (rows - 1) * pitch + bottom,
    path: `M${points.map((point) => `${round(point.x)},${round(point.y)}`).join("L")}`,
    at,
    near,
  }
}

/** The stream beside the other panels, and the longer, narrower one of a phone. */
export const WIDE = createCourse({
  width: 452,
  rows: 5,
  pitch: 138,
  top: 62,
  bottom: 78,
  margin: 44,
})
export const NARROW = createCourse({
  width: 343,
  rows: 9,
  pitch: 134,
  top: 62,
  bottom: 84,
  margin: 40,
})

/** The breadth of a pebble: its area is in proportion to the time its task takes. */
export const breadthOf = (minutes: number) => Math.min(112, 8.4 * Math.sqrt(minutes))
