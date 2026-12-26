/**
 * Short block labels: a title is cut at a word boundary and closed with an ellipsis so it fits the
 * width of its run of tiles, never cut through a letter.
 */

let context: CanvasRenderingContext2D | null | undefined

function measurer(font: string): CanvasRenderingContext2D | null {
  if (context === undefined) context = document.createElement("canvas").getContext("2d")
  if (context) context.font = font
  return context
}

/** The longest leading words of `text` that fit `width` pixels, with "…" when anything is cut. */
export function fitLabel(text: string, width: number, font: string): string {
  if (width <= 0) return ""
  const ctx = measurer(font)
  if (!ctx) return text
  const fits = (candidate: string) => ctx.measureText(candidate).width <= width
  if (fits(text)) return text
  const words = text.split(/\s+/)
  for (let count = words.length - 1; count >= 1; count--) {
    const candidate = `${words
      .slice(0, count)
      .join(" ")
      .replace(/[,;:.\-–]+$/, "")}…`
    if (fits(candidate)) return candidate
  }
  // Not even the first word fits: keep its first letters, still whole glyphs.
  const first = words[0] ?? ""
  for (let count = first.length - 1; count >= 1; count--) {
    const candidate = `${first.slice(0, count)}…`
    if (fits(candidate)) return candidate
  }
  return ""
}
