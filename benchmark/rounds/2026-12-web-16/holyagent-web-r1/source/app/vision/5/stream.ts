import { DAY_END, DAY_START } from "../../tide/data"

/**
 * The course of the stream: six runs across the page, joined by half circles, so eighteen hours fit
 * in one view with room for a pebble at every quarter of an hour.
 */
const RUNS = 6
const RUN_GAP = 114
const RADIUS = RUN_GAP / 2
const SIDE = 50
const TOP = 45

export const STREAM_HEIGHT = TOP + RUN_GAP * (RUNS - 1) + 42

export interface Spot {
  readonly x: number
  readonly y: number
  /** The way out of the stream to the bank that carries the hours. */
  readonly out: { readonly x: number; readonly y: number }
}

export interface Stream {
  readonly at: (minutes: number) => Spot
  /** The path of the water between two times of the day. */
  readonly path: (from: number, to: number) => string
  /** The time nearest to a point, or null when the point is off the water. */
  readonly nearest: (x: number, y: number) => number | null
}

const round = (value: number) => Math.round(value * 10) / 10

export const streamOf = (width: number): Stream => {
  const left = SIDE + RADIUS
  const right = width - SIDE - RADIUS
  const across = Math.max(40, right - left)
  const bend = Math.PI * RADIUS
  // The first and the last run start and end at the side, where the others bend.
  const total = across * RUNS + bend * (RUNS - 1) + RADIUS * 2

  const along = (distance: number): Spot => {
    let rest = distance - RADIUS
    for (let run = 0; run < RUNS; run += 1) {
      const forward = run % 2 === 0
      const y = TOP + run * RUN_GAP
      const from = forward ? left : right
      const way = forward ? 1 : -1
      const isLast = run === RUNS - 1
      if (rest <= across || isLast) {
        const share = Math.min(1, Math.max(0, rest / across))
        const sway = ((1 - Math.cos(share * Math.PI * 2)) / 2) * 8
        return {
          x: from + way * rest,
          y: y + (forward ? sway : -sway) * (run % 3 === 1 ? -1 : 1),
          out: { x: 0, y: -1 },
        }
      }
      rest -= across
      if (rest <= bend) {
        const angle = rest / RADIUS - Math.PI / 2
        const out = { x: way * Math.cos(angle), y: Math.sin(angle) }
        return {
          x: from + way * across + RADIUS * out.x,
          y: y + RADIUS + RADIUS * out.y,
          out,
        }
      }
      rest -= bend
    }
    return { x: left, y: TOP, out: { x: 0, y: -1 } }
  }

  const at = (minutes: number) => along(((minutes - DAY_START) / (DAY_END - DAY_START)) * total)

  const samples = Array.from({ length: (DAY_END - DAY_START) / 3 + 1 }, (_, index) => {
    const minutes = DAY_START + index * 3
    return { minutes, ...at(minutes) }
  })

  return {
    at,
    path: (from, to) => {
      const points: Array<string> = []
      for (let minutes = from; minutes < to; minutes += 3) {
        const { x, y } = at(minutes)
        points.push(`${round(x)},${round(y)}`)
      }
      const end = at(to)
      return `M${points.join(" L")} L${round(end.x)},${round(end.y)}`
    },
    nearest: (x, y) => {
      let best = { far: 64, minutes: -1 }
      for (const spot of samples) {
        const far = Math.hypot(spot.x - x, spot.y - y)
        if (far < best.far) best = { far, minutes: spot.minutes }
      }
      return best.minutes === -1 ? null : best.minutes
    },
  }
}

/** How big a pebble is: the longer the task, the bigger, but never longer than its time. */
export const pebbleSize = (minutes: number) => Math.round(13 + Math.sqrt(minutes) * 5.2)

/** Pebbles are not round: each has a shape of its own, always the same one for the same task. */
const SHAPES = [
  "52% 48% 56% 44% / 58% 50% 50% 42%",
  "46% 54% 48% 52% / 52% 60% 40% 48%",
  "58% 42% 50% 50% / 48% 52% 48% 52%",
  "50% 50% 42% 58% / 56% 44% 56% 44%",
  "44% 56% 54% 46% / 46% 54% 46% 54%",
] as const

export const pebbleShape = (title: string) => SHAPES[title.length % SHAPES.length]
