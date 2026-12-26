/**
 * Smooth curves for the review chart: a monotone cubic through the points, so a wave never dips
 * below a day's value or below zero between two days.
 */

export interface Point {
  readonly x: number
  readonly y: number
}

export function wavePath(points: readonly Point[]): string {
  const count = points.length
  const first = points[0]
  if (!first) return ""
  if (count === 1) return `M${first.x} ${first.y}`

  const gaps: number[] = []
  const slopes: number[] = []
  for (let index = 0; index < count - 1; index += 1) {
    const from = points[index]!
    const to = points[index + 1]!
    gaps.push(to.x - from.x)
    slopes.push((to.y - from.y) / (to.x - from.x))
  }

  const tangents: number[] = [slopes[0]!]
  for (let index = 1; index < count - 1; index += 1) {
    const before = slopes[index - 1]!
    const after = slopes[index]!
    tangents.push(before * after <= 0 ? 0 : (before + after) / 2)
  }
  tangents.push(slopes[count - 2]!)

  // Fritsch-Carlson: keep each tangent short enough that the curve stays monotone per segment.
  for (let index = 0; index < count - 1; index += 1) {
    const slope = slopes[index]!
    if (slope === 0) {
      tangents[index] = 0
      tangents[index + 1] = 0
      continue
    }
    const a = tangents[index]! / slope
    const b = tangents[index + 1]! / slope
    const size = Math.hypot(a, b)
    if (size > 3) {
      tangents[index] = ((3 * a) / size) * slope
      tangents[index + 1] = ((3 * b) / size) * slope
    }
  }

  let path = `M${first.x.toFixed(2)} ${first.y.toFixed(2)}`
  for (let index = 0; index < count - 1; index += 1) {
    const from = points[index]!
    const to = points[index + 1]!
    const third = gaps[index]! / 3
    path +=
      ` C${(from.x + third).toFixed(2)} ${(from.y + tangents[index]! * third).toFixed(2)}` +
      ` ${(to.x - third).toFixed(2)} ${(to.y - tangents[index + 1]! * third).toFixed(2)}` +
      ` ${to.x.toFixed(2)} ${to.y.toFixed(2)}`
  }
  return path
}

/** Closes a wave down to the baseline so it can be filled. */
export function areaPath(points: readonly Point[], baseline: number): string {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return ""
  return `${wavePath(points)} L${last.x.toFixed(2)} ${baseline} L${first.x.toFixed(2)} ${baseline} Z`
}
