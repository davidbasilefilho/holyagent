import { describe, expect, test } from "bun:test"

import { NOT_RECORDED, renderBaseline, renderReadme } from "./render.ts"
import { aBaseline, anIntent, aRow, at } from "./testing.ts"

const rows = [
  aRow(1, { mergedAt: at(2), files: ["a"] }),
  aRow(2, { mergedAt: at(3), titleType: "fix", files: ["a"], fixOf: 1 }),
  aRow(3, { mergedAt: at(4), revertOf: 1 }),
]
const baseline = aBaseline(rows, [anIntent("i1")])

describe("README", () => {
  test("the same baselines give the same bytes on every render", () => {
    const first = renderReadme([{ name: "baseline-2026-12-31", baseline }])
    const again = renderReadme([
      { name: "baseline-2026-12-31", baseline: structuredClone(baseline) },
    ])
    expect(again).toBe(first)
    expect(first.endsWith("\n")).toBe(true)
    expect(first.endsWith("\n\n")).toBe(false)
  })

  test("a value the sources cannot give reads not recorded, never zero", () => {
    const text = renderBaseline("baseline-x", baseline)
    expect(text).toContain(`${NOT_RECORDED} (0 matured, 0 too young)`)
    const withoutState = renderBaseline("baseline-x", aBaseline(rows, null))
    expect(withoutState).toContain(`Intents: ${NOT_RECORDED} (the state branch was not read).`)
    expect(withoutState).toContain(`${NOT_RECORDED} (the ref did not resolve)`)
  })

  test("the metrics show both sides of the cut and whether the after side is readable", () => {
    const text = renderBaseline("baseline-x", baseline)
    expect(text).toContain("| Pull requests merged ")
    expect(text).toContain("it has 0, so it is not readable yet")
  })

  test("the candidate counts follow the rows", () => {
    expect(renderBaseline("baseline-x", baseline)).toContain("1 revert and 1 missed-bug candidates")
  })

  test("a table's columns are padded to one width, as the formatter writes them", () => {
    const lines = renderBaseline("baseline-x", baseline).split("\n")
    let block: string[] = []
    const widths = new Set<number>()
    for (const line of [...lines, ""]) {
      if (line.startsWith("|")) block.push(line)
      else {
        if (block.length > 0) expect(new Set(block.map((row) => row.length)).size).toBe(1)
        for (const row of block) widths.add(row.length)
        block = []
      }
    }
    expect(widths.size).toBeGreaterThan(0)
  })

  test("no baseline says so", () => {
    expect(renderReadme([])).toContain("No baseline is committed yet.")
  })
})
