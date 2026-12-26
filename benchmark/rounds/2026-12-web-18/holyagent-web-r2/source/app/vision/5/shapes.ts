import { DAY_END, DAY_START, type Task } from "../../tide/data"

// The shapes of the stream and of its pebbles.

const DAY = DAY_END - DAY_START
/** How far the stream swings to a side, and half its width, in per cent of the panel. */
const SWING = 13
const HALF = 17
/** Minutes from one bend to the next bend on the same side. */
const BEND = 500

const swing = (minute: number) => Math.sin(((minute - DAY_START) / BEND) * 2 * Math.PI)

/** The middle of the stream at a minute of the day, in per cent of the panel's width. */
export const streamAt = (minute: number) => 50 + SWING * swing(minute)

/** The side of the stream with the most room, where a pebble's label goes. */
export const roomAt = (minute: number): "left" | "right" => (swing(minute) > 0 ? "left" : "right")

/** The bank an hour is written on, across from the labels, in per cent of the panel's width. */
export const bankAt = (minute: number) =>
  roomAt(minute) === "left" ? streamAt(minute) + HALF : streamAt(minute) - HALF

/** The stream as a closed shape: down one bank and up the other. 100 wide, a unit per minute. */
export const streamPath = (() => {
  const steps = Array.from({ length: DAY / 15 + 1 }, (_, index) => DAY_START + index * 15)
  // The banks are not quite parallel, as banks never are.
  const left = steps.map(
    (at) => `${(streamAt(at) - HALF - Math.sin(at / 47)).toFixed(2)} ${at - DAY_START}`,
  )
  const right = steps.map(
    (at) => `${(streamAt(at) + HALF + Math.sin(at / 38)).toFixed(2)} ${at - DAY_START}`,
  )
  return `M${left.join("L")}L${right.toReversed().join("L")}Z`
})()

const ROUNDS = [
  "58% 42% 52% 48% / 54% 60% 40% 46%",
  "46% 54% 44% 56% / 58% 46% 54% 42%",
  "52% 48% 60% 40% / 44% 56% 44% 56%",
  "42% 58% 50% 50% / 50% 44% 56% 50%",
  "55% 45% 42% 58% / 60% 48% 52% 40%",
]

/** The outline of a pebble: always the same one for a task, so it can be told by its shape. */
export const roundOf = (task: Pick<Task, "id">) => {
  let sum = 0
  for (const letter of task.id) sum += letter.codePointAt(0) ?? 0
  return ROUNDS[sum % ROUNDS.length] ?? ROUNDS[0]
}

export interface Settled {
  readonly x: number
  readonly y: number
  readonly tilt: number
}

/** Where a pile of pebbles comes to rest in the jar, from the bottom up, four to a layer. */
export const pileOf = (count: number): ReadonlyArray<Settled> =>
  Array.from({ length: count }, (_, index) => {
    const layer = Math.floor(index / 4)
    const inLayer = Math.min(4, count - layer * 4)
    const place = index % 4
    const width = 41
    return {
      x:
        110 +
        (place - (inLayer - 1) / 2) * width +
        (layer % 2 === 0 ? -6 : 6) * (inLayer < 4 ? 1 : 0.6),
      y: 250 - layer * 33 - (place % 2) * 3,
      tilt: ((index * 37) % 34) - 17,
    }
  })

/** How high the pile reaches, which is where the water stands when the task is done. */
export const pileTop = (count: number) => 250 - (Math.ceil(count / 4) - 1) * 33 - 30
