import type { TagId } from "../../../lib/tide"

/**
 * Pixel glyphs for the four kinds of quest, drawn from little bitmaps so every pixel lands on the
 * grid. `#` is a filled pixel.
 */
const BITMAPS: Readonly<Record<TagId, readonly string[]>> = {
  // Deep work: a sword.
  deep: [
    ".....###",
    "....##.#",
    "...##.##",
    "#.##.##.",
    ".####...",
    "..##....",
    ".#..#...",
    "#.......",
  ],
  // Meeting: two people side by side.
  meet: [
    ".##...##.",
    ".##...##.",
    ".........",
    "####.####",
    "####.####",
    "####.####",
  ],
  // Admin: a page with a folded corner.
  admin: [
    "#####...",
    "#...##..",
    "#...#.#.",
    "#...####",
    "#.####.#",
    "#......#",
    "#.####.#",
    "########",
  ],
  // Personal: a heart.
  life: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
}

function rects(rows: readonly string[]) {
  const out: { x: number; y: number }[] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) if (row[x] === "#") out.push({ x, y })
  })
  return out
}

const SHAPES = Object.fromEntries(
  (Object.keys(BITMAPS) as TagId[]).map((tag) => {
    const rows = BITMAPS[tag]
    const width = Math.max(...rows.map((row) => row.length))
    return [tag, { width, height: rows.length, cells: rects(rows) }]
  }),
) as Record<TagId, { width: number; height: number; cells: { x: number; y: number }[] }>

/** A decorative pixel glyph for a kind of quest. Pair it with the kind's name in text. */
export function KindGlyph({ tag, size = 16, className }: { tag: TagId; size?: number; className?: string }) {
  const shape = SHAPES[tag]
  const unit = size / Math.max(shape.width, shape.height)
  return (
    <svg
      className={className}
      width={shape.width * unit}
      height={shape.height * unit}
      viewBox={`0 0 ${shape.width} ${shape.height}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {shape.cells.map((cell) => (
        <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width={1} height={1} fill="currentColor" />
      ))}
    </svg>
  )
}
