import { describe, expect, test } from "bun:test"

import { alphaOf, clipOf, isSolid, seenParts, sharedBox } from "../src/frame/cover.ts"

const box = { x: 100, y: 100, width: 200, height: 100 }
const area = (parts: ReadonlyArray<{ readonly width: number; readonly height: number }>) =>
  parts.reduce((sum, { width, height }) => sum + width * height, 0)

describe("what covers a note's outline", () => {
  test("reads how opaque a computed color is, and takes a dimming backdrop for see-through", () => {
    expect(alphaOf("transparent")).toBe(0)
    expect(alphaOf("rgb(0, 0, 0)")).toBe(1)
    expect(alphaOf("rgba(0, 0, 0, 0)")).toBe(0)
    expect(alphaOf("oklch(0.5 0.1 200 / 80%)")).toBe(0.8)
    expect(isSolid("rgba(0, 0, 0, 0.4)")).toBe(false)
    expect(isSolid("rgb(255, 255, 255)")).toBe(true)
  })

  test("only the covered part is taken away, once where two covers overlap", () => {
    const half = { x: 200, y: 0, width: 500, height: 500 }
    expect(seenParts(box, [half])).toEqual([{ x: 100, y: 100, width: 100, height: 100 }])
    const middle = { x: 150, y: 120, width: 100, height: 40 }
    expect(area(seenParts(box, [middle, middle]))).toBe(200 * 100 - 100 * 40)
    expect(seenParts(box, [{ x: 0, y: 0, width: 900, height: 900 }])).toEqual([])
  })

  test("boxes that only touch share nothing", () => {
    expect(sharedBox(box, { x: 300, y: 100, width: 10, height: 10 })).toBeUndefined()
  })

  test("the clip keeps the room the pin needs, and nothing in front needs no clip", () => {
    expect(clipOf(box, [], 24)).toBe("none")
    expect(clipOf(box, [{ x: 200, y: 0, width: 500, height: 500 }], 24)).toBe(
      'path("M-24 -24h124v148h-124z")',
    )
  })
})
