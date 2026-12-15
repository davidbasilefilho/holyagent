/**
 * Tiny bitmap icons drawn as crisp SVG pixels, so every glyph on the Pocket shares the LCD's grid.
 * Each icon is a list of rows; `X` is a lit pixel.
 */

const BITMAPS = {
  play: ["X......", "XXX....", "XXXXX..", "XXXXXXX", "XXXXX..", "XXX....", "X......"],
  pause: ["XX...XX", "XX...XX", "XX...XX", "XX...XX", "XX...XX", "XX...XX", "XX...XX"],
  stop: ["XXXXXX", "XXXXXX", "XXXXXX", "XXXXXX", "XXXXXX", "XXXXXX"],
  check: ["......X", ".....XX", "X...XX.", "XX.XX..", ".XXX...", "..X....", "......."],
  plus: ["...X...", "...X...", "...X...", "XXXXXXX", "...X...", "...X...", "...X..."],
  dots: [".......", ".......", ".......", "X..X..X", ".......", ".......", "......."],
  grip: ["X.X", "...", "X.X", "...", "X.X", "...", "X.X"],
  arrow: ["X....", "XX...", "XXX..", "XXXX.", "XXX..", "XX...", "X...."],
  back: ["....X", "...XX", "..XXX", ".XXXX", "..XXX", "...XX", "....X"],
  star: ["...X...", "...X...", "XXXXXXX", ".XXXXX.", "..XXX..", ".XX.XX.", "X.....X"],
  day: ["XXXXXXX", "X.....X", "XXXXXXX", "X.....X", "XXXXXXX", "X.....X", "XXXXXXX"],
  focus: [".XXXXX.", "X..X..X", "X..X..X", "X..XX.X", "X.....X", "X.....X", ".XXXXX."],
  week: [".....X.", ".....X.", "...X.X.", "...X.X.", ".X.X.X.", ".X.X.X.", "XXXXXXX"],
  now: ["..X..", ".XXX.", "XXXXX", ".XXX.", "..X.."],
  edit: [".....XX", "....XXX", "...XXX.", "..XXX..", ".XXX...", "XXX....", "XX....."],
  trash: ["..XXX..", "XXXXXXX", ".X...X.", ".X.X.X.", ".X.X.X.", ".X...X.", "..XXX.."],
  out: ["XXXX...", "X......", "X...X..", "X..XXXX", "X...X..", "X......", "XXXX..."],
  close: ["X.....X", ".X...X.", "..X.X..", "...X...", "..X.X..", ".X...X.", "X.....X"],
  undo: ["..X....", ".XX....", "XXXXXX.", ".XX...X", "..X...X", "......X", "..XXXX."],
} as const satisfies Record<string, readonly string[]>

export type PixelIconName = keyof typeof BITMAPS

function toPath(rows: readonly string[]): string {
  let d = ""
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) if (row[x] === "X") d += `M${x} ${y}h1v1h-1z`
  })
  return d
}

const PATHS = Object.fromEntries(
  Object.entries(BITMAPS).map(([name, rows]) => [
    name,
    { d: toPath(rows), w: rows[0]?.length ?? 1, h: rows.length },
  ]),
) as Record<PixelIconName, { d: string; w: number; h: number }>

/** A bitmap icon, `scale` screen pixels per bitmap pixel. Always decorative. */
export function PixelIcon({
  name,
  scale = 2,
  className,
}: {
  readonly name: PixelIconName
  readonly scale?: number
  readonly className?: string
}) {
  const { d, w, h } = PATHS[name]
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={w * scale}
      height={h * scale}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  )
}
