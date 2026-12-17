/**
 * Replays terminal frames in Chromium, in Geist Mono, the way the results site shows them: each
 * span is a box exactly as many cells wide as the renderer drew it, in its own colours and
 * attributes, on the terminal's default colours ({@link TERMINAL_THEME}). The font is read from the
 * installed `@fontsource-variable/geist-mono` package and embedded in the page, so a replay loads
 * nothing from the network.
 */
import { dirname, join } from "node:path"

import { Effect, Schema } from "effect"

import { CaptureFailed } from "../../errors.ts"
import type { Frame } from "./frames.ts"

/** The colours a cell with the default colour (alpha 0) is shown in: a dark terminal. */
export const TERMINAL_THEME = { background: "#000000", foreground: "#ffffff" } as const

/** The cell size of a picture: 16 px Geist Mono on 20 px rows. */
export const STILL_FONT = { fontSize: 16, lineHeight: 20 } as const

/** The cell size of the video, so a 120x40 terminal fits its 1280x800 frame with a caption. */
export const VIDEO_FONT = { fontSize: 14, lineHeight: 17 } as const

const Subsets = Schema.Record(Schema.String, Schema.String)

/**
 * The `@font-face` rules of Geist Mono, normal and italic, one per subset with its unicode range,
 * each font file embedded as a data URL.
 */
export const geistMonoFaces = Effect.gen(function* () {
  const folder = yield* Effect.try({
    try: () =>
      dirname(Bun.resolveSync("@fontsource-variable/geist-mono/package.json", import.meta.dir)),
    catch: () =>
      new CaptureFailed({
        detail:
          "Geist Mono is not installed: run `bun install --frozen-lockfile` at the repository root",
      }),
  })
  const read = <A>(what: string, run: () => Promise<A>) =>
    Effect.tryPromise({
      try: run,
      catch: (cause) => new CaptureFailed({ detail: `cannot read ${what}: ${String(cause)}` }),
    })
  const subsets = yield* read("Geist Mono's subsets", () =>
    Bun.file(join(folder, "unicode.json")).text(),
  ).pipe(
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(Subsets))(text).pipe(
        Effect.mapError((error) => new CaptureFailed({ detail: error.message })),
      ),
    ),
  )
  const rules: Array<string> = []
  for (const [subset, range] of Object.entries(subsets))
    for (const style of ["normal", "italic"]) {
      const file = join(folder, "files", `geist-mono-${subset}-wght-${style}.woff2`)
      const bytes = yield* read(file, () => Bun.file(file).bytes())
      rules.push(
        `@font-face{font-family:"Geist Mono";font-style:${style};font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${Buffer.from(bytes).toString("base64")}) format("woff2");unicode-range:${range}}`,
      )
    }
  return rules.join("\n")
})

/** The page frames are drawn in: the fonts, a caption line and the terminal. */
export const replayPage = (faces: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Terminal replay</title><style>
${faces}
html,body{margin:0;background:#16161a}
body{padding:16px;display:inline-block}
#caption{font:13px/1.4 "Geist Mono",monospace;color:#c8c8d0;height:24px;white-space:pre}
#term{font-family:"Geist Mono",monospace;font-variant-ligatures:none;background:${TERMINAL_THEME.background};color:${TERMINAL_THEME.foreground};display:inline-block}
.row{white-space:pre;overflow:hidden}
.row>span{display:inline-block;overflow:hidden;vertical-align:top}
</style></head><body><div id="caption"></div><div id="term"></div></body></html>`

/**
 * Loads every face of Geist Mono that `text` needs, normal and italic, and resolves when they are
 * ready. The page's fonts are embedded and loaded only when text first uses them, so a frame drawn
 * before this runs shows a fallback font; a video loads them first. It runs in the page.
 */
export const loadGeistMono = (text: string) =>
  Promise.all(
    ["normal", "italic"].flatMap((style) =>
      ["400", "700"].map((weight) =>
        document.fonts.load(`${style} ${weight} 16px "Geist Mono"`, text),
      ),
    ),
  )
    .then(() => document.fonts.ready)
    .then(() => undefined)

/** Every distinct character the frames draw, as one text for {@link loadGeistMono}. */
export const charactersOf = (frames: ReadonlyArray<Frame>) =>
  [
    ...new Set(
      frames
        .flatMap((frame) => frame.lines.flatMap((line) => line.spans.map((span) => span.text)))
        .join(""),
    ),
  ].join("")

/** What {@link drawFrame} draws: a frame, the caption above it and the cell size. */
export interface DrawInput {
  readonly frame: Frame
  readonly caption: string
  readonly fontSize: number
  readonly lineHeight: number
  readonly theme: typeof TERMINAL_THEME
}

/**
 * Draws a frame into the replay page's terminal. It runs in the page (Playwright passes it with its
 * input), so it uses nothing from outside its body.
 */
export const drawFrame = (input: DrawInput) => {
  const BOLD = 1
  const DIM = 2
  const ITALIC = 4
  const UNDERLINE = 8
  const INVERSE = 32
  const HIDDEN = 64
  const STRIKETHROUGH = 128
  const term = document.getElementById("term")
  const caption = document.getElementById("caption")
  if (term === null || caption === null) return
  caption.textContent = input.caption
  term.style.fontSize = `${input.fontSize}px`
  term.style.lineHeight = `${input.lineHeight}px`
  term.style.width = `${input.frame.cols}ch`
  const opaque = (colour: string) => !colour.endsWith("00")
  const rows = input.frame.lines.map((line) => {
    const row = document.createElement("div")
    row.className = "row"
    row.style.height = `${input.lineHeight}px`
    for (const span of line.spans) {
      const cell = document.createElement("span")
      cell.textContent = span.text
      cell.style.width = `${span.width}ch`
      let fg = opaque(span.fg) ? span.fg : input.theme.foreground
      let bg = opaque(span.bg) ? span.bg : "transparent"
      if ((span.attributes & INVERSE) !== 0) {
        const swapped = bg === "transparent" ? input.theme.background : bg
        bg = fg
        fg = swapped
      }
      if ((span.attributes & DIM) !== 0)
        fg = `color-mix(in srgb, ${fg} 55%, ${bg === "transparent" ? input.theme.background : bg})`
      if ((span.attributes & HIDDEN) !== 0) fg = "transparent"
      cell.style.color = fg
      cell.style.background = bg
      if ((span.attributes & BOLD) !== 0) cell.style.fontWeight = "700"
      if ((span.attributes & ITALIC) !== 0) cell.style.fontStyle = "italic"
      const lines = [
        ...((span.attributes & UNDERLINE) !== 0 ? ["underline"] : []),
        ...((span.attributes & STRIKETHROUGH) !== 0 ? ["line-through"] : []),
      ]
      if (lines.length > 0) cell.style.textDecoration = lines.join(" ")
      row.append(cell)
    }
    return row
  })
  term.replaceChildren(...rows)
}
