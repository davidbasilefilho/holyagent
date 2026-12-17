import { describe, expect, test } from "bun:test"

import { CHANNEL, drawsAreaOnDrag, isFromFrame, isToFrame } from "../src/frame/protocol.ts"

describe("pressing on the design and dragging", () => {
  test("draws an area at once for a mouse or a pen, so no hold is needed first", () => {
    expect(drawsAreaOnDrag("mouse", false)).toBe(true)
    expect(drawsAreaOnDrag("pen", false)).toBe(true)
  })

  test("leaves the design's own controls and a finger's scroll alone", () => {
    expect(drawsAreaOnDrag("mouse", true)).toBe(false)
    expect(drawsAreaOnDrag("touch", false)).toBe(false)
  })
})

describe("keeping two designs at the same scroll", () => {
  test("the page and the design pass a scroll position and nothing else that looks like one", () => {
    expect(isFromFrame({ channel: CHANNEL, type: "scroll", x: 0, y: 320 })).toBe(true)
    expect(isToFrame({ channel: CHANNEL, type: "scroll", x: 0, y: 320 })).toBe(true)
    expect(isFromFrame({ channel: CHANNEL, type: "scroll", x: 0, y: Number.NaN })).toBe(false)
    expect(isFromFrame({ channel: CHANNEL, type: "scroll", x: "0", y: 1 })).toBe(false)
    expect(isFromFrame({ channel: "someone-else", type: "scroll", x: 0, y: 1 })).toBe(false)
  })

  test("the baseline beside the design is told to stop annotating", () => {
    expect(isToFrame({ channel: CHANNEL, type: "passive" })).toBe(true)
    expect(isFromFrame({ channel: CHANNEL, type: "passive" })).toBe(false)
  })
})
