import { describe, expect, test } from "bun:test"

import { decide, type Evidence } from "./prune.ts"

const DELTA = 10

const evidence = (
  cases: ReadonlyArray<readonly [number, number]>,
  words: { readonly with?: number; readonly without?: number } = {},
): Evidence => ({
  rule: "R-001",
  cases: cases.map(([kept, removed], index) => ({
    name: `case-${index}`,
    with: kept,
    without: removed,
  })),
  wordsWith: words.with ?? 5000,
  wordsWithout: words.without ?? 4900,
})

describe("the prune rule", () => {
  test("keeps a rule when a citing case dropped by more than the margin", () => {
    expect(
      decide(
        evidence([
          [1, 1],
          [1, 0.5],
        ]),
        DELTA,
      ),
    ).toMatchObject({
      prune: false,
      reason: "dropped",
      drop: 50,
    })
  })

  test("keeps a rule on a tie: a citing case that dropped by exactly the margin", () => {
    expect(decide(evidence([[1, 0.9]]), DELTA)).toMatchObject({
      prune: false,
      reason: "tie",
      drop: 10,
    })
    // Three repeats give thirds, which a margin of 100/3 points meets exactly despite the floats.
    expect(decide(evidence([[2 / 3, 1 / 3]]), 100 / 3)).toMatchObject({
      prune: false,
      reason: "tie",
    })
  })

  test("prunes a rule that every citing case lost less than the margin on, and gains count", () => {
    expect(
      decide(
        evidence([
          [1, 0.95],
          [0.5, 0.75],
        ]),
        DELTA,
      ),
    ).toMatchObject({
      prune: true,
      reason: "harmless",
      drop: 5,
    })
    expect(decide(evidence([[0.5, 0.75]]), DELTA)).toMatchObject({ prune: true, drop: -25 })
  })
})
