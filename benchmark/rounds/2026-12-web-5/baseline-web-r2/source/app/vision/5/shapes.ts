import { DAY_END, DAY_START } from "../../tide/data"

/** The stream: an hour is 88 px long, and it winds as it goes down the day. */
export const HOUR = 88
export const PAD = 44

export const yOf = (minutes: number) => PAD + ((minutes - DAY_START) / 60) * HOUR
export const LENGTH = yOf(DAY_END) + PAD

const round = (value: number) => Math.round(value * 100) / 100

/** Where the middle of the stream is at a time, in percent of the panel's width. */
export const bendAt = (minutes: number) =>
  round(36 + 12 * Math.sin(((minutes - DAY_START) / 60) * 1.15 + 0.6))

/** The middle of the stream as a path, in percent across and pixels down. */
export const streamPath = () => {
  const points: Array<string> = []
  for (let minutes = DAY_START - 60; minutes <= DAY_END + 60; minutes += 10)
    points.push(`${bendAt(minutes)} ${round(yOf(minutes))}`)
  return `M ${points.join(" L ")}`
}

/** How wide a pebble is: its area grows with the time the task takes. */
export const sizeOf = (minutes: number) => Math.round(Math.min(124, 10.4 * Math.sqrt(minutes)))

const BLOBS = [
  "58% 42% 47% 53% / 52% 58% 42% 48%",
  "46% 54% 58% 42% / 56% 46% 54% 44%",
  "53% 47% 41% 59% / 45% 55% 47% 53%",
  "49% 51% 55% 45% / 58% 48% 52% 42%",
]

/** The outline of a pebble: always the same one for the same task. */
export const blobOf = (name: string) => {
  const sum = name.split("").reduce((total, letter) => total + letter.charCodeAt(0), 0)
  return BLOBS[sum % BLOBS.length] ?? "50%"
}

/** The inside of the jar, in the units of its drawing. */
export const JAR = { left: 22, right: 198, top: 62, bottom: 282 }

/** A task splits into as many small pebbles as fill the jar, so a full jar is a finished task. */
export const GRAINS = 18

export interface Grain {
  readonly x: number
  readonly y: number
  readonly tilt: number
}

/** Where the small pebbles come to rest: rows of four and three, each a little off. */
export const grainsOf = (count: number): ReadonlyArray<Grain> => {
  const grains: Array<Grain> = []
  let row = 0
  while (grains.length < count) {
    const wide = row % 2 === 0
    const places = wide ? [44, 88, 132, 176] : [66, 110, 154]
    // A short last row rests in the middle.
    const rest = count - grains.length
    const used = rest >= places.length ? places : places.slice(0, rest)
    for (const x of used) {
      const wobble = ((grains.length * 37) % 7) - 3
      grains.push({
        x: x + wobble,
        y: JAR.bottom - 22 - row * 37 + (wobble % 3),
        tilt: ((grains.length * 53) % 40) - 20,
      })
    }
    row += 1
  }
  return grains
}
