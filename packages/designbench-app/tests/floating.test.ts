import { describe, expect, test } from "bun:test"

import { cardStyle, moved } from "../src/components/evaluate/floating.ts"
import { fullscreenSize, nearestWidth } from "../src/shared/types.ts"

describe("the floating bar in full screen", () => {
  test("follows the pointer and stops at the window's edges", () => {
    const room = { x: 1000, y: 800 }
    expect(moved({ x: 0.5, y: 1 }, { x: 100, y: -200 }, room)).toEqual({ x: 0.6, y: 0.75 })
    expect(moved({ x: 0.5, y: 1 }, { x: 9000, y: 50 }, room)).toEqual({ x: 1, y: 1 })
  })

  test("stays where it is on an axis it has no room to travel", () => {
    expect(moved({ x: 0.5, y: 0.5 }, { x: 80, y: 80 }, { x: 0, y: -4 })).toEqual({ x: 0.5, y: 0.5 })
  })

  test("opens its card under it in the upper half and over it in the lower half", () => {
    expect(cardStyle({ x: 0, y: 0.2 }, 46)).toHaveProperty("top")
    expect(cardStyle({ x: 0, y: 0.8 }, 46)).toHaveProperty("bottom")
  })
})

test("a note made in full screen also belongs to the nearest offered width", () => {
  expect([390, 800, 1512, 2560].map(nearestWidth)).toEqual([375, 768, 1280, 1280])
})

test("full screen keeps the shape of a phone or a tablet, and gives a desktop the whole window", () => {
  expect(fullscreenSize("web", 1280, 1512)).toEqual({ width: 1512 })
  expect(fullscreenSize("web", 768, 1512)).toEqual({ width: 768, height: 1024 })
  expect(fullscreenSize("web", 375, 1512)).toEqual({ width: 375, height: 812 })
})

test("a phone in the hand is its own full screen", () => {
  expect(fullscreenSize("web", 375, 390)).toEqual({ width: 390 })
  expect(fullscreenSize("web", 768, 390)).toEqual({ width: 768, height: 1024 })
})
