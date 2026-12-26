import type { Box } from "./protocol.ts"

/**
 * How opaque a surface has to be to hide what is behind it. A backdrop that only dims the design is
 * under this, so the notes behind it are still seen, as the design is.
 */
const SOLID = 0.7

/**
 * How opaque a computed color is, from 0 to 1.
 *
 * @example
 *   alphaOf("rgba(0, 0, 0, 0.4)") // 0.4
 *   alphaOf("oklch(0.5 0.1 200 / 80%)") // 0.8
 *   alphaOf("rgb(0, 0, 0)") // 1
 */
export const alphaOf = (color: string): number => {
  if (color === "transparent") return 0
  const alpha =
    /\/\s*([\d.]+%?)\s*\)$/.exec(color)?.[1] ?? /^rgba\(.*,\s*([\d.]+)\s*\)$/.exec(color)?.[1]
  if (alpha === undefined) return 1
  return alpha.endsWith("%") ? Number.parseFloat(alpha) / 100 : Number.parseFloat(alpha)
}

/** Whether a surface of this background color hides what is behind it. */
export const isSolid = (color: string): boolean => alphaOf(color) >= SOLID

/** The part two boxes share, or nothing when they do not overlap. */
export const sharedBox = (a: Box, b: Box): Box | undefined => {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const width = Math.min(a.x + a.width, b.x + b.width) - x
  const height = Math.min(a.y + a.height, b.y + b.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : undefined
}

/** What is left of a box once one cover is taken from it: up to four boxes around the cover. */
const around = (box: Box, cover: Box): ReadonlyArray<Box> => {
  const cut = sharedBox(box, cover)
  if (cut === undefined) return [box]
  const right = cut.x + cut.width
  const bottom = cut.y + cut.height
  return [
    { x: box.x, y: box.y, width: box.width, height: cut.y - box.y },
    { x: box.x, y: bottom, width: box.width, height: box.y + box.height - bottom },
    { x: box.x, y: cut.y, width: cut.x - box.x, height: cut.height },
    { x: right, y: cut.y, width: box.x + box.width - right, height: cut.height },
  ].filter(({ width, height }) => width > 0 && height > 0)
}

/** The parts of a box that no cover hides, as boxes that do not overlap. */
export const seenParts = (box: Box, covers: ReadonlyArray<Box>): ReadonlyArray<Box> =>
  covers.reduce<ReadonlyArray<Box>>(
    (parts, cover) => parts.flatMap((part) => around(part, cover)),
    [box],
  )

/**
 * The `clip-path` that leaves out of a note's outline what covers it, so a dialog over half of a
 * component hides that half of the outline and no more. `room` is how far the outline's pin reaches
 * past the box. Nothing in front gives `none`.
 */
export const clipOf = (box: Box, covers: ReadonlyArray<Box>, room: number): string => {
  if (covers.length === 0) return "none"
  const all = {
    x: box.x - room,
    y: box.y - room,
    width: box.width + 2 * room,
    height: box.height + 2 * room,
  }
  const parts = seenParts(all, covers).map(
    ({ x, y, width, height }) => `M${x - box.x} ${y - box.y}h${width}v${height}h${-width}z`,
  )
  return `path("${parts.join("")}")`
}
