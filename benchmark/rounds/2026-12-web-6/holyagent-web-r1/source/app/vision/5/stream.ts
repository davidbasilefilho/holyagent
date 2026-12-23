/** The shape of the stream, and of the pebbles in it. */
import { DAY_END, DAY_START } from "@/lib/tide/plan"

/** How far down the stream an hour is, in pixels. */
export const HOUR = 112
export const STREAM_HEIGHT = ((DAY_END - DAY_START) / 60) * HOUR

/** How far the stream swings from the middle, in percent of the width it winds through. */
const SWING = 15
/** Hours from one bend to the next bend on the same side. */
const BEND = 5
const TURN_IN = -0.35

export const depth = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

/** The middle of the stream at a depth, in percent of the width. It lingers in its bends. */
export const middle = (y: number) =>
  50 +
  (SWING * Math.tanh(1.5 * Math.sin((2 * Math.PI * y) / HOUR / BEND + TURN_IN))) / Math.tanh(1.5)

/** The course of the stream between two depths, as an SVG path. */
export const course = (from: number, to: number) => {
  const steps = Math.max(1, Math.ceil((to - from) / 10))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const y = from + ((to - from) * index) / steps
    return `${index === 0 ? "M" : "L"}${middle(y).toFixed(2)} ${y.toFixed(1)}`
  }).join("")
}

/** The size of a pebble: the longer a task takes, the bigger and the heavier it is. */
export const pebbleSize = (duration: number) => {
  const width = Math.round(6 + 10.2 * Math.sqrt(duration))
  return { width, height: Math.round(width * 0.84) }
}

const ROUNDED = [
  "54% 46% 52% 48% / 60% 52% 48% 40%",
  "46% 54% 44% 56% / 50% 62% 38% 50%",
  "50% 50% 58% 42% / 56% 48% 52% 44%",
  "58% 42% 50% 50% / 48% 58% 42% 52%",
] as const

/** No two pebbles are quite alike, but each keeps the shape it was found with. */
export const pebbleShape = (id: string) => {
  const seed = id.split("").reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7)
  return { borderRadius: ROUNDED[seed % ROUNDED.length], rotate: `${(seed % 13) - 6}deg` }
}

/** Where the pebbles of a jar come to rest: rows of a heap, from the floor up. */
export const heap = (count: number, inside: number) => {
  const rx = count <= 3 ? 30 : count <= 6 ? 26 : count <= 12 ? 20 : 17
  const ry = rx * 0.8
  const wide = Math.floor(inside / (rx * 2))
  const spots: Array<{ readonly x: number; readonly y: number }> = []
  for (let row = 0; spots.length < count; row += 1) {
    const room = row % 2 === 0 ? wide : wide - 1
    const here = Math.min(room, count - spots.length)
    for (let place = 0; place < here; place += 1)
      spots.push({ x: (place - (here - 1) / 2) * rx * 2, y: -ry - row * ry * 1.76 })
  }
  return { rx, ry, spots }
}
