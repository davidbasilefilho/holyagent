import { DAY_END, DAY_START, type Task } from "../../tide/model"

// The geometry of the stream, its pebbles and the jar. Numbers that reach the page are rounded, so
// the server and the browser write the same ones.

/** The height of an hour of the stream, in pixels. */
export const HOUR = 68
export const STREAM_HEIGHT = ((DAY_END - DAY_START) / 60) * HOUR

const round = (value: number) => Math.round(value * 100) / 100

/** How far down the stream a minute lies, in pixels. */
export const depthOf = (minute: number) => round(((minute - DAY_START) / 60) * HOUR)

const phaseOf = (minute: number) => ((minute - DAY_START) / 360) * 2 * Math.PI + 1.1

/** Where the middle of the stream is at a minute, in percent of its width: a full bend in 6 hours. */
export const bendOf = (minute: number) => round(50 + 14 * Math.sin(phaseOf(minute)))

/** How much the stream runs across the page at a minute, 0 to 1: its banks lie further apart there. */
export const slantOf = (minute: number) => round(Math.cos(phaseOf(minute)) ** 2)

/** The middle of the stream as a path, in a box 100 wide and as tall as the stream. */
export const STREAM_PATH = Array.from({ length: (DAY_END - DAY_START) / 15 + 1 }, (_, index) => {
  const minute = DAY_START + index * 15
  return `${index === 0 ? "M" : "L"}${bendOf(minute)} ${depthOf(minute)}`
}).join("")

/** A pebble is as tall as its task is long, and a little wider while it is small. */
export const pebbleSize = (minutes: number) => {
  const height = Math.max(27, (minutes / 60) * HOUR * 0.92)
  return { height: round(height), width: round(Math.min(94, height * 0.72 + 22)) }
}

/** Pebbles come in a few outlines; a task keeps its own. */
const OUTLINES = [
  "58% 42% 47% 53% / 54% 46% 54% 46%",
  "46% 54% 55% 45% / 50% 56% 44% 50%",
  "52% 48% 42% 58% / 44% 54% 46% 56%",
  "44% 56% 52% 48% / 56% 46% 54% 44%",
] as const

export const outlineOf = (key: string) =>
  OUTLINES[
    Array.from(key, (letter) => letter.charCodeAt(0)).reduce((sum, code) => sum + code, 0) %
      OUTLINES.length
  ]

const LABEL_HEIGHT = 58

/** Puts each pebble's label on the wider bank, or on the other where it would cover a neighbour. */
export const labelsOf = (agenda: ReadonlyArray<Task & { readonly start: number }>) => {
  const free = { left: 0, right: 0 }
  return agenda.map((task) => {
    const middle = task.start + task.minutes / 2
    const wanted = depthOf(middle) - LABEL_HEIGHT / 2
    const wide = bendOf(middle) > 50 ? "left" : "right"
    const other = wide === "left" ? "right" : "left"
    const side = free[wide] <= wanted || free[wide] <= Math.max(free[other], wanted) ? wide : other
    const top = Math.max(wanted, free[side])
    free[side] = top + LABEL_HEIGHT + 2
    return { task, side, shift: round(top - wanted) }
  })
}

/** The inside of the jar, in the units of its drawing. */
export const JAR = { left: 26, right: 194, bottom: 262, top: 62 } as const

/** Minutes of focus in one small pebble of the jar. */
export const GRAIN = 5

/** Where the pebbles of a task rest in the jar: rows from the bottom, each set into the last. */
export const pileOf = (minutes: number) => {
  const count = Math.ceil(minutes / GRAIN)
  const radius =
    [
      [3, 31],
      [6, 28],
      [9, 25],
      [12, 23],
      [18, 20],
      [24, 17.5],
      [36, 14],
    ].find(([most = 0]) => count <= most)?.[1] ?? 12
  const width = JAR.right - JAR.left
  const across = Math.floor(width / (radius * 2))
  const spread = width / across
  const pebbles: Array<{ x: number; y: number; rx: number; ry: number; turn: number }> = []
  let row = 0
  while (pebbles.length < count) {
    const inset = row % 2 === 1
    const places = inset ? across - 1 : across
    for (let place = 0; place < places && pebbles.length < count; place += 1) {
      const wobble = ((pebbles.length * 37) % 11) / 11 - 0.5
      pebbles.push({
        x: round(JAR.left + spread * (place + (inset ? 1 : 0.5)) + wobble * 3),
        y: round(JAR.bottom - radius * 0.9 - row * radius * 1.62 + wobble * 2),
        rx: round(radius * (0.98 + wobble * 0.08)),
        ry: round(radius * (0.86 - wobble * 0.08)),
        turn: round(wobble * 36),
      })
    }
    row += 1
  }
  const top = Math.min(...pebbles.map((pebble) => pebble.y - pebble.ry))
  return { pebbles, top: round(Math.max(JAR.top + 6, top - 8)) }
}
