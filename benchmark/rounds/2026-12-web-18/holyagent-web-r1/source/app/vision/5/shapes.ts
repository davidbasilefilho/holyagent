import { DAY_END, DAY_START } from "../../lib/model"

// The geometry of the stream and of the pebbles. The stream is drawn in percent of its width and in
// minutes of its height, so it bends the same way on every screen.

export const DAY = DAY_END - DAY_START
const BEND = 13
/** Half the width of the water, in percent. */
export const HALF = 13
const PERIOD = 270

const swing = (minute: number) => Math.sin(((minute - DAY_START) / PERIOD) * 2 * Math.PI)

/** The middle of the stream at a time, in percent from the left. */
export const middle = (minute: number) => 50 + BEND * swing(minute)

/** The side with more room at a time: the one the stream bends away from. */
export const roomySide = (minute: number) => (swing(minute) >= 0 ? "left" : "right")

/** The water between two times, as a closed path. */
export const reach = (from: number, to: number, half: number) => {
  const times: Array<number> = []
  for (let minute = from; minute < to; minute += 5) times.push(minute)
  times.push(to)
  const down = times.map((minute) => `${(middle(minute) - half).toFixed(2)} ${minute - DAY_START}`)
  const up = times
    .toReversed()
    .map((minute) => `${(middle(minute) + half).toFixed(2)} ${minute - DAY_START}`)
  return `M${down.join(" L")} L${up.join(" L")} Z`
}

export const RIVER = reach(DAY_START, DAY_END, HALF)

/** A pebble's area follows its task's length. */
export const pebbleSize = (minutes: number, unit = 26) => {
  const height = unit * Math.sqrt(minutes / 15)
  return { width: height * 1.28, height }
}

const ROUNDS = [
  "58% 42% 55% 45% / 56% 60% 40% 44%",
  "46% 54% 42% 58% / 58% 48% 52% 42%",
  "52% 48% 60% 40% / 48% 56% 44% 52%",
  "44% 56% 50% 50% / 60% 52% 48% 40%",
] as const

/** One of a few pebble outlines, always the same for one name. */
export const roundOf = (name: string) =>
  ROUNDS[(name.length + name.charCodeAt(0) + name.charCodeAt(name.length - 1)) % ROUNDS.length]

export interface JarPebble {
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
  readonly tilt: number
}

/** The inside of the jar, in the units of its drawing. */
export const JAR = { left: 26, right: 174, bottom: 292, top: 62 }

/** Lays a number of pebbles in rows on the floor of the jar, each row shifted against the last. */
export const pileUp = (count: number): ReadonlyArray<JarPebble> => {
  const columns = count <= 3 ? 2 : count <= 8 ? 3 : 4
  const wide = (JAR.right - JAR.left - 10) / columns
  const rows = Math.ceil(count / (columns - 0.5))
  const tall = Math.min(wide * 0.74, (JAR.bottom - JAR.top - 14) / rows)
  const pebbles: Array<JarPebble> = []
  for (let row = 0; pebbles.length < count; row += 1) {
    const fits = row % 2 === 0 ? columns : columns - 1
    const here = Math.min(fits, count - pebbles.length)
    for (let column = 0; column < here; column += 1)
      pebbles.push({
        x: JAR.left + 5 + wide * (column + 0.5 + (row % 2) * 0.5),
        y: JAR.bottom - 4 - tall * (row + 0.5),
        rx: wide * 0.48,
        ry: tall * 0.5,
        tilt: ((row * 7 + column * 13) % 17) - 8,
      })
  }
  return pebbles
}

/** The height of a pile, from the floor of the jar to the top of its highest pebble. */
export const pileHeight = (pebbles: ReadonlyArray<JarPebble>) =>
  JAR.bottom - Math.min(...pebbles.map(({ y, ry }) => y - ry)) + 6
