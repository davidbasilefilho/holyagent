import { describe, expect, test } from "bun:test"

import { Effect } from "effect"
import { chromium } from "playwright"

import type { Frame, Span } from "./frames.ts"
import {
  charactersOf,
  drawFrame,
  geistMonoFaces,
  loadGeistMono,
  replayPage,
  STILL_FONT,
  TERMINAL_THEME,
} from "./replay.ts"

// The replay is judged in a browser: a machine without one skips instead of failing.
const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "chrome" }))
  .catch(() => undefined)

const span = (text: string, attributes: number, overrides: Partial<Span> = {}): Span => ({
  text,
  width: text.length,
  fg: "#00ff00ff",
  bg: "#0000ffff",
  attributes,
  ...overrides,
})

const frameOf = (spans: ReadonlyArray<Span>): Frame => ({
  cols: spans.reduce((sum, entry) => sum + entry.width, 0),
  rows: 1,
  cursor: [0, 0],
  text: spans.map((entry) => entry.text).join(""),
  lines: [{ spans }],
})

describe.skipIf(browser === undefined)("a frame replayed in the browser", () => {
  const faces = () => Effect.runPromise(geistMonoFaces)

  const styles = async (frame: Frame) => {
    const page = await browser!.newPage()
    try {
      await page.setContent(replayPage(await faces()))
      await page.evaluate(drawFrame, {
        frame,
        caption: "",
        ...STILL_FONT,
        theme: TERMINAL_THEME,
      })
      return await page.evaluate(() =>
        [...document.querySelectorAll("#term .row > span")].map((cell) => {
          const style = getComputedStyle(cell)
          return {
            color: style.color,
            background: style.backgroundColor,
            decoration: style.textDecorationLine,
            weight: style.fontWeight,
            italic: style.fontStyle,
          }
        }),
      )
    } finally {
      await page.close()
    }
  }

  test("inverse swaps the colours, hidden hides the text, underline and strikethrough decorate it", async () => {
    const [plain, inverse, hidden, underline, both, bold, italic] = await styles(
      frameOf([
        span("a", 0),
        span("b", 32),
        span("c", 64),
        span("d", 8),
        span("e", 8 | 128),
        span("f", 1),
        span("g", 4),
      ]),
    )
    expect(plain).toMatchObject({ color: "rgb(0, 255, 0)", background: "rgb(0, 0, 255)" })
    expect(inverse).toMatchObject({ color: "rgb(0, 0, 255)", background: "rgb(0, 255, 0)" })
    expect(hidden?.color).toBe("rgba(0, 0, 0, 0)")
    expect(underline?.decoration).toBe("underline")
    expect(both?.decoration).toBe("underline line-through")
    expect(plain?.decoration).toBe("none")
    expect(bold?.weight).toBe("700")
    expect(italic?.italic).toBe("italic")
  })

  test("inverse on the default colours swaps the terminal's own, and dim mixes the colour toward the background", async () => {
    const [inverse, dim] = await styles(
      frameOf([
        span("a", 32, { fg: "#00000000", bg: "#00000000" }),
        span("b", 2, { fg: "#ffffffff", bg: "#000000ff" }),
      ]),
    )
    // The default foreground is white and the background black, so the swap shows black on white.
    expect(inverse).toMatchObject({ color: "rgb(0, 0, 0)", background: "rgb(255, 255, 255)" })
    // 55 % white over black, which the browser reports as a colour() value.
    expect(dim?.color).toBe("color(srgb 0.55 0.55 0.55)")
  })

  test("loading the font first makes every face a frame needs ready before it is drawn", async () => {
    const frame = frameOf([span("tide ─│┌ ▶ ✓", 0), span("slanted", 4), span("heavy", 1)])
    const text = charactersOf([frame])
    expect(text).toContain("─")
    expect(new Set(text).size).toBe(text.length)
    const page = await browser!.newPage()
    try {
      await page.setContent(replayPage(await faces()))
      const before = await page.evaluate(() => document.fonts.check('16px "Geist Mono"', "─│"))
      await page.evaluate(loadGeistMono, text)
      const after = await page.evaluate(
        (characters) => [
          document.fonts.check('normal 400 16px "Geist Mono"', characters),
          document.fonts.check('italic 400 16px "Geist Mono"', characters),
          document.fonts.check('normal 700 16px "Geist Mono"', characters),
        ],
        text,
      )
      expect(before).toBe(false)
      expect(after).toEqual([true, true, true])
    } finally {
      await page.close()
    }
  })
})
