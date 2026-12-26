import { describe, expect, test } from "bun:test"

import { NOT_RECORDED, renderBaseline } from "./render.ts"
import { aBaseline, anIntent, aRow, at } from "./testing.ts"

const rows = [
  aRow(1, { mergedAt: at(2), files: ["a"] }),
  aRow(2, { mergedAt: at(3), titleType: "fix", files: ["a"], fixOf: 1 }),
  aRow(3, { mergedAt: at(4), revertOf: 1 }),
]
const baseline = aBaseline(rows, [anIntent("i1")])

describe("README", () => {
  test("a value the sources cannot give reads not recorded, never zero", () => {
    const text = renderBaseline("baseline-x", baseline)
    expect(text).toContain(`${NOT_RECORDED} (0 matured, 0 too young)`)
    const withoutState = renderBaseline("baseline-x", aBaseline(rows, null))
    expect(withoutState).toContain(`Intents: ${NOT_RECORDED} (the state branch was not read).`)
    expect(withoutState).toContain(`${NOT_RECORDED} (the ref did not resolve)`)
  })
})
