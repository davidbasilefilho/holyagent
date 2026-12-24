import { DAY_END, DAY_START, STEP } from "../../tide/model"

// The stream in pixels: how long the day is, and how the water winds down it.

export const QUARTER = 34
export const LENGTH = ((DAY_END - DAY_START) / STEP) * QUARTER

const MIDDLE = 116
const SWING = 22
const BEND = 520

/** How far down the stream a time lies. */
export const downAt = (minute: number) => ((minute - DAY_START) / STEP) * QUARTER

/** Where the middle of the water is at a height of the stream. */
export const middleAt = (down: number) =>
  Math.round((MIDDLE + SWING * Math.sin((down / BEND) * 2 * Math.PI)) * 10) / 10

/** The line along the middle of the water, with a little more at both ends than the day has. */
export const COURSE = Array.from({ length: Math.ceil(LENGTH / 20) + 5 }, (_, index) => {
  const down = (index - 2) * 20
  return `${index === 0 ? "M" : "L"}${middleAt(down)} ${down}`
}).join("")

/** The size of a pebble: it grows with the time its task takes, a little slower than the time. */
export const pebbleSize = (minutes: number) => {
  const height = Math.min(128, Math.round((QUARTER - 1) * (minutes / STEP) ** 0.6))
  return { width: Math.round(height * 1.14), height }
}

const OUTLINES = [
  "54% 46% 49% 51% / 58% 55% 45% 42%",
  "47% 53% 55% 45% / 52% 60% 40% 48%",
  "58% 42% 46% 54% / 49% 54% 46% 51%",
  "45% 55% 52% 48% / 60% 48% 52% 40%",
  "51% 49% 42% 58% / 54% 58% 42% 46%",
]

/** An outline that is a little uneven, and the same for the same name every time. */
export const outlineOf = (name: string) => {
  const sum = Array.from(name).reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0)
  return OUTLINES[sum % OUTLINES.length] ?? "50%"
}

/** The inside of the jar, in the units of its drawing. */
export const JAR = { left: 30, right: 210, floor: 262, top: 62 }

export interface Settled {
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
  readonly turn: number
}

/** How many minutes one pebble in the jar stands for: five, or ten for a long task. */
export const minutesEach = (minutes: number) => (minutes > 120 ? 10 : 5)

/** Where the pebbles of a task come to rest in the jar, from the floor up. */
export const settle = (minutes: number): ReadonlyArray<Settled> => {
  const count = Math.ceil(minutes / minutesEach(minutes))
  const across = count <= 3 ? 3 : count <= 12 ? 4 : 5
  const width = (JAR.right - JAR.left) / across
  const height = width * 0.74
  const places: Array<Settled> = []
  for (let row = 0; places.length < count; row += 1) {
    const odd = row % 2 === 1
    const inRow = odd ? across - 1 : across
    for (let column = 0; column < inRow && places.length < count; column += 1) {
      const wobble = ((places.length * 37) % 11) - 5
      places.push({
        x: JAR.left + width * (column + (odd ? 1 : 0.5)),
        y: JAR.floor - height * 0.5 - row * height * 0.86,
        rx: width * 0.47,
        ry: height * 0.47,
        turn: wobble * 1.6,
      })
    }
  }
  return places
}
