// The course of the stream: where it runs at each time of day, in pixels.

import { DAY_END, DAY_START, STEP } from "../../tide/data"

export const HOUR_PX = 92
export const STREAM_HEIGHT = ((DAY_END - DAY_START) / 60) * HOUR_PX
/** The width of the drawing around the middle of the stream. */
export const STREAM_BOX = 260

const BEND = 30

export const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR_PX

/** How far the stream bends from the middle at a time of day. */
export const bendOf = (minutes: number) => {
  const hours = minutes / 60
  return Math.sin(hours * 1.15) * BEND + Math.sin(hours * 0.47 + 1) * BEND * 0.35
}

/** The middle of the stream between two times, as an SVG path. */
export const course = (from: number, to: number) => {
  const points: Array<string> = []
  const step = 10
  for (let minute = from; minute < to; minute += step)
    points.push(`${(STREAM_BOX / 2 + bendOf(minute)).toFixed(1)} ${yOf(minute).toFixed(1)}`)
  points.push(`${(STREAM_BOX / 2 + bendOf(to)).toFixed(1)} ${yOf(to).toFixed(1)}`)
  return `M${points.join("L")}`
}

/** How big a pebble is: longer tasks make taller and wider ones. */
export const sizeOf = (minutes: number) => ({
  width: Math.round(Math.min(118, 58 + minutes * 0.42)),
  height: Math.round(Math.max(42, (minutes / 60) * HOUR_PX * 0.94)),
})

/** In a pile a pebble keeps its proportions, but not the scale of the hours. */
export const pileSizeOf = (minutes: number) => ({
  width: Math.round(40 + (minutes / STEP) * 5),
  height: Math.round(32 + (minutes / STEP) * 4.5),
})

const SHAPES = [
  "58% 42% 52% 48% / 55% 58% 42% 45%",
  "45% 55% 48% 52% / 48% 52% 48% 52%",
  "52% 48% 40% 60% / 58% 44% 56% 42%",
  "42% 58% 58% 42% / 50% 58% 42% 50%",
]

/** The outline of a pebble, always the same for the same task. */
export const shapeOf = (id: string) =>
  SHAPES[
    Array.from(id, (letter) => letter.charCodeAt(0)).reduce((a, b) => a + b, 0) % SHAPES.length
  ]
