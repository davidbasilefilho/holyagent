import { describe, expect, test } from "bun:test"

import { refsOf, toggleRef } from "../src/shared/refs.ts"

describe("the refs of a note", () => {
  test("are its #words, each once and in lower case", () => {
    expect(refsOf("Too low #timer, like #Timer and #bottom-bar")).toEqual(["timer", "bottom-bar"])
  })

  test("are not colors, numbers, links or headings", () => {
    expect(refsOf("#fff on #1a2b3c, note #2, site.com/#top, C#sharp and # title")).toEqual([])
  })

  test("are put at the end and taken out wherever they are", () => {
    expect(toggleRef("Too low", "timer")).toBe("Too low #timer")
    expect(toggleRef("", "timer")).toBe("#timer")
    expect(toggleRef("The #timer is\ntoo low #Timer #timers", "timer")).toBe(
      "The is\ntoo low #timers",
    )
  })
})
