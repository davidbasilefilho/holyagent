import { DAY_END, DAY_START } from "../../../lib/tide/data"

/** The minutes one full bend of the stream takes, there and back. */
const BEND = 320

/** How far the stream swings from its middle at a minute of the day, from -1 to 1. */
export const swayAt = (minute: number) =>
  Math.round(Math.sin(((minute - DAY_START) / BEND) * 2 * Math.PI) * 1000) / 1000

/** How slanted the stream runs there, from 0 to 1; a slanted stream is wider from side to side. */
export const leanAt = (minute: number) =>
  Math.round(Math.abs(Math.cos(((minute - DAY_START) / BEND) * 2 * Math.PI)) * 1000) / 1000

/** The stream's course, with a swing of 1 on either side and one unit down for each minute. */
export const STREAM_PATH = Array.from(
  { length: (DAY_END - DAY_START) / 5 + 1 },
  (_, index) => `${index === 0 ? "M" : "L"}${swayAt(DAY_START + index * 5)} ${index * 5}`,
).join("")

/** A few outlines, so no two neighbouring pebbles are quite the same. */
const OUTLINES = [
  "46% 54% 51% 49% / 48% 44% 56% 52%",
  "55% 45% 47% 53% / 52% 50% 50% 48%",
  "49% 51% 56% 44% / 44% 53% 47% 56%",
  "52% 48% 44% 56% / 55% 47% 53% 45%",
] as const

export const outlineOf = (id: string) => {
  const sum = Array.from(id).reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0)
  return OUTLINES[sum % OUTLINES.length] ?? OUTLINES[0]
}

/** Where the water stands in the jar's drawing when it is empty and when it is full. */
export const JAR_BOTTOM = 234
export const JAR_TOP = 74

/** The minutes one pebble in the jar stands for: more for a longer task, so they always fit. */
export const minutesPerPebble = (minutes: number) => (minutes <= 60 ? 5 : minutes <= 120 ? 10 : 20)

const ROWS = [
  [48, 89, 131, 172],
  [68, 110, 152],
  [47, 90, 131, 173],
  [69, 111, 151],
] as const

/** The places pebbles settle in, from the bottom of the jar up. */
export const JAR_PLACES = ROWS.flatMap((row, level) =>
  row.map((x, index) => ({
    x,
    y: 216 - level * 26 + ((index * 7 + level * 5) % 4),
    turn: ((index * 37 + level * 23) % 17) - 8,
  })),
)
