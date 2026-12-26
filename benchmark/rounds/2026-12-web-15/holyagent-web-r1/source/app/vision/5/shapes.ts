import { DAY_LENGTH, DAY_START, type Minute } from "../../tide/data"

/** Pixels of the stream for a minute, so the shortest pebble still has room for its name. */
const PER_MINUTE = 1.6
export const STREAM_HEIGHT = DAY_LENGTH * PER_MINUTE

export const downstream = (minute: Minute) => (minute - DAY_START) * PER_MINUTE

/** How large a task of this length is as a pebble, in pixels. */
export const pebbleSize = (minutes: number) => ({
  width: Math.min(150, 28 + minutes * 0.95),
  height: Math.min(minutes * PER_MINUTE - 2, 20 + minutes * 0.95, 124),
})

/** The middle of the stream at a height, in percent of its width: three and a half soft bends. */
export const bend = (y: number) => 50 + 12 * Math.sin((y / STREAM_HEIGHT) * Math.PI * 7)

/** Half of the water's width at a height, in percent. */
export const reach = (y: number) => 19 + 1.6 * Math.sin(y / 47) + 1.2 * Math.sin(y / 23)

const STEP = 16
const heights = Array.from({ length: STREAM_HEIGHT / STEP + 1 }, (_, index) => index * STEP)

const line = (points: ReadonlyArray<readonly [number, number]>) =>
  points.map(([x, y]) => `${x.toFixed(2)} ${y}`).join("L")

export const bank = (side: -1 | 1, inset = 0) =>
  `M${line(heights.map((y) => [bend(y) + side * (reach(y) - inset), y] as const))}`

/** The water as one shape, down the left bank and up the right one. */
export const WATER = `${bank(-1)}L${line(
  heights.toReversed().map((y) => [bend(y) + reach(y), y] as const),
)}Z`

const ROUNDINGS = [
  "58% 42% 54% 46% / 56% 58% 42% 44%",
  "44% 56% 46% 54% / 52% 44% 56% 48%",
  "52% 48% 60% 40% / 46% 56% 44% 54%",
  "46% 54% 42% 58% / 58% 48% 52% 42%",
] as const

/** Every pebble keeps a shape of its own, taken from its name. */
export const rounding = (id: string) => {
  const sum = Array.from(id).reduce((total, letter) => total + letter.charCodeAt(0), 0)
  return ROUNDINGS[sum % ROUNDINGS.length] ?? ROUNDINGS[0]
}

/** The jar's inside, in the units of its drawing. */
export const JAR = { left: 22, width: 176, floor: 268, height: 184 }
/** A small pebble in the jar stands for this many minutes. */
export const GRAIN = 5

export interface Grain {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly tilt: number
}

/** Where the small pebbles of a task lie in the jar, from the floor up. */
export const layGrains = (minutes: number): ReadonlyArray<Grain> => {
  const count = minutes / GRAIN
  const columns = Math.max(2, Math.round(Math.sqrt(0.73 * count)))
  const width = JAR.width / columns
  const rows = Math.ceil(count / columns)
  const height = Math.min(width * 0.76, JAR.height / rows)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const column = row % 2 === 0 ? index % columns : columns - 1 - (index % columns)
    return {
      x: JAR.left + (column + 0.5) * width + ((index * 7) % 5) - 2,
      y: JAR.floor - (row + 0.5) * height,
      width: width - 3,
      height: height - 1,
      tilt: ((index * 13) % 15) - 7,
    }
  })
}

/** The height the grains reach, which is where the water stands when the time is up. */
export const fullLevel = (grains: ReadonlyArray<Grain>) =>
  Math.max(...grains.map(({ y, height }) => JAR.floor - y + height / 2)) + 6
