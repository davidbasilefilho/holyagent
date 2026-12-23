import { DAY_END, DAY_MINUTES, DAY_START } from "../../lib/tide"

/** The winding of the stream: a soft serpentine whose length is shared out evenly over the day. */
export interface Stream {
  readonly width: number
  readonly height: number
  readonly points: ReadonlyArray<StreamPoint>
}

interface StreamPoint {
  readonly x: number
  readonly y: number
  /** Distance along the stream from its spring. */
  readonly along: number
}

const STEPS = 90
export const STREAM_WIDTH = 74

const round = (value: number) => Math.round(value * 10) / 10

export const streamFor = (width: number): Stream => {
  const sweeps = width < 420 ? 7 : width < 640 ? 5 : 4
  const drop = width < 420 ? 130 : width < 640 ? 122 : 146
  const reach = Math.max(80, width / 2 - 64)
  const top = 66
  const points: Array<StreamPoint> = []
  for (let step = 0; step <= sweeps * STEPS; step += 1) {
    const turn = (step / STEPS) * Math.PI
    const x = round(width / 2 - reach * Math.cos(turn))
    // Falls quickly in the bends and hardly at all in between, so each sweep lies nearly flat.
    const y = round(top + (drop / Math.PI) * (turn + 0.36 * Math.sin(2 * turn)))
    const before = points.at(-1)
    const along = before === undefined ? 0 : before.along + Math.hypot(x - before.x, y - before.y)
    points.push({ x, y, along })
  }
  return { width, height: top + sweeps * drop + 58, points }
}

const indexAt = (stream: Stream, minutes: number) => {
  const { points } = stream
  const total = points.at(-1)?.along ?? 1
  const wanted = ((minutes - DAY_START) / DAY_MINUTES) * total
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if ((points[middle]?.along ?? 0) < wanted) low = middle + 1
    else high = middle
  }
  return Math.max(1, low)
}

/** Where a time lies on the stream, and the side of the bank its hour is marked on. */
export const placeAt = (stream: Stream, minutes: number) => {
  const index = indexAt(stream, minutes)
  const after = stream.points[index]
  const before = stream.points[index - 1]
  if (after === undefined || before === undefined) return { x: 0, y: 0, bankX: 0, bankY: -1 }
  const total = stream.points.at(-1)?.along ?? 1
  const wanted = ((minutes - DAY_START) / DAY_MINUTES) * total
  const part = Math.min(1, Math.max(0, (wanted - before.along) / (after.along - before.along || 1)))
  const x = before.x + (after.x - before.x) * part
  const y = before.y + (after.y - before.y) * part
  const length = Math.hypot(after.x - before.x, after.y - before.y) || 1
  const normal = { x: (after.y - before.y) / length, y: -(after.x - before.x) / length }
  // The upper bank along a sweep, the outer one in a bend.
  const flip = Math.abs(normal.y) > 0.35 ? normal.y > 0 : normal.x * (x - stream.width / 2) < 0
  const side = flip ? -1 : 1
  return {
    x: round(x),
    y: round(y),
    bankX: round(normal.x * side * 1000) / 1000,
    bankY: round(normal.y * side * 1000) / 1000,
  }
}

/** The time nearest to a point, or null when it is far from the water. */
export const timeNear = (stream: Stream, x: number, y: number, reach: number) => {
  let best = Number.POSITIVE_INFINITY
  let along = 0
  for (const point of stream.points) {
    const away = Math.hypot(point.x - x, point.y - y)
    if (away >= best) continue
    best = away
    along = point.along
  }
  if (best > reach) return null
  return DAY_START + (along / (stream.points.at(-1)?.along ?? 1)) * DAY_MINUTES
}

/** The stream as an SVG path, from the start of the day to `until`. */
export const streamPath = (stream: Stream, until = DAY_END) => {
  const last = indexAt(stream, until)
  const end = placeAt(stream, until)
  const middle = stream.points
    .slice(0, last)
    .filter((_, index) => index % 3 === 0)
    .map((point) => `${point.x} ${point.y}`)
  return `M${middle.join("L")}L${end.x} ${end.y}`
}

/** A pebble's size says how long it takes: its area grows with the minutes. */
export const pebbleSize = (minutes: number) => Math.round(9.2 * Math.sqrt(minutes))
export const pebbleHeight = (size: number) => Math.round(size * 0.9)

interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

export interface Resting {
  readonly x: number
  readonly y: number
  readonly size: number
  readonly stone: Box
  readonly label: Box
  readonly over: boolean
  /** How far the label sits to the side of its pebble's middle. */
  readonly aside: number
}

const SIDES = [0, -22, 22, -44, 44]
const EDGE = 4

/**
 * Where each scheduled pebble rests, and where its label goes: under it or over it, a little to
 * one side when that keeps clear of the neighbours. The tasks come in order of time.
 */
export const restingPlaces = (
  stream: Stream,
  tasks: ReadonlyArray<{
    readonly title: string
    readonly start: number
    readonly minutes: number
  }>,
): ReadonlyArray<Resting> => {
  const spots = tasks.map((task) => {
    const { x, y } = placeAt(stream, task.start + task.minutes / 2)
    const size = pebbleSize(task.minutes)
    const half = pebbleHeight(size) / 2
    const letters = task.title.length * 7.7 + 20
    return {
      x,
      y,
      size,
      stone: { left: x - size / 2, right: x + size / 2, top: y - half, bottom: y + half },
      width: Math.min(124, Math.max(92, letters)),
      height: letters > 124 ? 56 : 40,
    }
  })
  const choices = spots.map((spot) =>
    [false, true].flatMap((over) =>
      SIDES.map((side) => {
        const middle = Math.min(
          stream.width - spot.width / 2 - EDGE,
          Math.max(spot.width / 2 + EDGE, spot.x + side),
        )
        const top = over ? spot.stone.top + 6 - spot.height : spot.stone.bottom - 7
        return {
          x: spot.x,
          y: spot.y,
          size: spot.size,
          stone: spot.stone,
          over,
          aside: round(middle - spot.x),
          label: {
            left: middle - spot.width / 2,
            right: middle + spot.width / 2,
            top,
            bottom: top + spot.height,
          },
          cost: Math.abs(middle - spot.x) * 2 + (over ? 30 : 0) + (top < 0 ? 9000 : 0),
        }
      }),
    ),
  )
  const chosen = choices.map((options) => options[0])
  // Each label takes its best place given the others; two rounds are enough to settle.
  for (let round_ = 0; round_ < 2; round_ += 1)
    for (const [index, options] of choices.entries()) {
      let best = Number.POSITIVE_INFINITY
      for (const option of options) {
        let cost = option.cost
        for (const [other, neighbour] of chosen.entries()) {
          if (other === index || neighbour === undefined) continue
          cost += overlap(option.label, neighbour.stone) + overlap(option.label, neighbour.label)
        }
        if (cost >= best) continue
        best = cost
        chosen[index] = option
      }
    }
  return chosen.filter((place) => place !== undefined)
}

/** Whether a pebble or its label would lie over the mark of an hour on the bank. */
export const isCovered = (places: ReadonlyArray<Resting>, x: number, y: number) => {
  const mark = { left: x - 12, right: x + 12, top: y - 9, bottom: y + 9 }
  return places.some((place) => overlap(mark, place.stone) > 0 || overlap(mark, place.label) > 0)
}

const JAR = { left: 30, right: 170, floor: 262, room: 178 }

/** The places the pebbles of a task take in the jar: one for each five minutes, packed from below. */
export const jarPlaces = (minutes: number) => {
  const count = Math.max(1, Math.round(minutes / 5))
  const width = JAR.right - JAR.left
  for (let radius = 25; radius > 7; radius -= 0.5) {
    const perRow = Math.floor(width / (radius * 2))
    const rowHeight = radius * 1.76
    const places: Array<{ x: number; y: number; radius: number }> = []
    for (let row = 0; places.length < count; row += 1) {
      const short = row % 2 === 1
      const inRow = short ? perRow - 1 : perRow
      const inset = (width - perRow * radius * 2) / 2 + (short ? radius : 0)
      for (let index = 0; index < inRow && places.length < count; index += 1)
        places.push({
          x: round(JAR.left + inset + radius + index * radius * 2),
          y: round(JAR.floor - radius - row * rowHeight),
          radius: round(radius - 1),
        })
    }
    const top = places.at(-1)
    if (top !== undefined && JAR.floor - top.y + radius <= JAR.room) return places
  }
  return []
}
