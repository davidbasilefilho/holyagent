import { describe, expect, test } from "bun:test"

import {
  CHANNEL,
  isFromFrame,
  isToFrame,
  markBox,
  picksOnMenu,
  SECONDARY,
} from "../src/frame/protocol.ts"

describe("a menu request while annotating", () => {
  test("never picks again for a right button, while a long press or the menu key still does", () => {
    expect(picksOnMenu(SECONDARY)).toBe(false)
    expect(picksOnMenu(0)).toBe(true)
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
})

describe("switching annotating on and off", () => {
  test("the page sends the switch, with its state, and the design never sends it", () => {
    expect(isToFrame({ channel: CHANNEL, type: "annotate", on: true })).toBe(true)
    expect(isToFrame({ channel: CHANNEL, type: "annotate", on: false })).toBe(true)
    expect(isToFrame({ channel: CHANNEL, type: "annotate" })).toBe(false)
    expect(isToFrame({ channel: CHANNEL, type: "annotate", on: "yes" })).toBe(false)
    expect(isToFrame({ channel: "someone-else", type: "annotate", on: true })).toBe(false)
    expect(isFromFrame({ channel: CHANNEL, type: "annotate", on: true })).toBe(false)
  })

  test("the page sends the scale it draws the design at, as a positive number", () => {
    expect(isToFrame({ channel: CHANNEL, type: "scale", scale: 0.67 })).toBe(true)
    expect(isToFrame({ channel: CHANNEL, type: "scale", scale: 0 })).toBe(false)
    expect(isToFrame({ channel: CHANNEL, type: "scale" })).toBe(false)
  })

  test("the design tells the page which note's pin was clicked and where, by a note id and a point", () => {
    const anchor = { x: 1, y: 2 }
    expect(isFromFrame({ channel: CHANNEL, type: "pin", id: "n1", anchor })).toBe(true)
    expect(isFromFrame({ channel: CHANNEL, type: "pin", id: "n1" })).toBe(false)
    expect(isFromFrame({ channel: CHANNEL, type: "pin", anchor })).toBe(false)
    expect(isFromFrame({ channel: CHANNEL, type: "pin", id: 1, anchor })).toBe(false)
    expect(isToFrame({ channel: CHANNEL, type: "pin", id: "n1" })).toBe(false)
  })
})

describe("drawing saved notes", () => {
  const region = { x: 200, y: 340, width: 360, height: 90 }
  const component = { id: "a", label: "8", selector: "form > div", region }

  test("a note on a component follows the component", () => {
    const moved = { x: 10, y: 20, width: 360, height: 90 }
    expect(markBox(component, moved)).toEqual(moved)
  })

  test("a note on a component that is gone or takes no room, as in a closed dialog, is not drawn", () => {
    expect(markBox(component, undefined)).toBeUndefined()
    expect(markBox(component, { x: 0, y: 0, width: 0, height: 0 })).toBeUndefined()
  })

  test("a note on an area keeps its stored region", () => {
    expect(markBox({ id: "b", label: "9", region }, undefined)).toEqual(region)
  })
})
