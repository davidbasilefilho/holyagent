import { DAY_END, DAY_START, type Task } from "../../tide/data"

/** The shape of the stream and of the pebbles that rest in it. */

export const DAY = DAY_END - DAY_START
/** One bend to the left and one to the right take this many minutes. */
const BEND = 330
/** How far the stream swings from the middle, in percent of its panel. */
const SWING = 17

/** Where the middle of the stream is at a minute of the day, in percent from the left. */
export const across = (minute: number) =>
  50 + SWING * Math.sin(((minute - DAY_START) / BEND) * 2 * Math.PI)

/** The stream's course between two minutes, in a drawing 100 wide and as tall as the day is long. */
export const course = (from: number, to: number) => {
  const steps = Math.max(1, Math.ceil((to - from) / 12))
  return Array.from({ length: steps + 1 }, (_, index) => {
    const minute = from + ((to - from) * index) / steps
    return `${index === 0 ? "M" : "L"}${across(minute).toFixed(2)} ${(minute - DAY_START).toFixed(2)}`
  }).join("")
}

const SHAPES = [
  "58% 42% 48% 52% / 56% 50% 50% 44%",
  "46% 54% 56% 44% / 48% 58% 42% 52%",
  "52% 48% 42% 58% / 44% 54% 46% 56%",
  "44% 56% 50% 50% / 58% 46% 54% 42%",
] as const

/** A pebble's outline: always the same one for the same name. */
export const shapeOf = (name: string) =>
  SHAPES[(name.length * 7 + name.charCodeAt(0) + name.charCodeAt(1)) % SHAPES.length]

/** A pebble's width in pixels: longer tasks are bigger. */
export const widthOf = (minutes: number) => Math.min(124, 52 + minutes * 0.55)

/** The size of a pebble that lies in the tray or hangs from the pointer. */
export const pebbleSize = (task: Pick<Task, "minutes">) => ({
  "--w": `${widthOf(task.minutes)}px`,
  "--h": `${Math.min(110, 34 + task.minutes * 0.5)}px`,
})
