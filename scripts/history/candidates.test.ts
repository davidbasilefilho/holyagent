import { describe, expect, test } from "bun:test"

import { candidatesOf, renderCandidates } from "./candidates.ts"
import { aBaseline, aRow, at } from "./testing.ts"

const baseline = aBaseline([
  aRow(1, { mergedAt: at(2), title: "feat: one", files: ["a", "b", "c"] }),
  aRow(2, { mergedAt: at(4), title: "fix: two", titleType: "fix", files: ["b", "c"], fixOf: 1 }),
  aRow(3, { mergedAt: at(5), title: "revert: three", titleType: "revert", revertOf: 1 }),
  aRow(4, { mergedAt: at(6), title: "revert: four", titleType: "revert" }),
  aRow(5, { mergedAt: at(7), title: "revert: five", titleType: "revert", revertOf: 99 }),
])

describe("candidates", () => {
  test("a revert lists its target and the days between, and one whose target is not named says so", () => {
    const { reverts } = candidatesOf(baseline)
    expect(
      reverts.map((entry) => [entry.revert.number, entry.targetNumber, entry.daysAfter]),
    ).toEqual([
      [3, 1, 3],
      [4, null, null],
      [5, 99, null],
    ])
  })

  test("a fix lists the earlier pull request it follows and the files they share", () => {
    const [candidate, ...rest] = candidatesOf(baseline).missedBugs
    expect(rest).toEqual([])
    expect(candidate?.earlier.number).toBe(1)
    expect(candidate?.sharedFiles).toEqual(["b", "c"])
    expect(candidate?.daysBefore).toBe(2)
  })

  test("the text names each candidate and what it follows or reverts", () => {
    const text = renderCandidates(candidatesOf(baseline), "all")
    expect(text).toContain("Revert candidates: 3")
    expect(text).toContain("reverts: not recorded (the sources name no target)")
    expect(text).toContain("reverts #99 (outside the window)")
    expect(text).toContain("Missed-bug candidates: 1")
    expect(text).toContain("follows #1 feat: one, 2 days earlier, sharing 2 files: b, c")
  })

  test("a kind leaves the other list out", () => {
    const candidates = candidatesOf(baseline)
    expect(renderCandidates(candidates, "revert")).not.toContain("Missed-bug")
    expect(renderCandidates(candidates, "missed-bug")).not.toContain("Revert candidates")
  })

  test("a baseline without a revert or a fix has empty lists", () => {
    const { reverts, missedBugs } = candidatesOf(aBaseline([aRow(1)]))
    expect([reverts.length, missedBugs.length]).toEqual([0, 0])
  })
})
