import { describe, expect, test } from "bun:test"

import { decide, type Evidence, gapPoints, tiers } from "./prune.ts"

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
  test("keeps a rule that no case cites, however many words it costs", () => {
    expect(decide(evidence([], { without: 1 }), DELTA)).toEqual({
      rule: "R-001",
      prune: false,
      reason: "uncited",
      drop: null,
    })
  })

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

  test("the case that dropped the most decides", () => {
    expect(
      decide(
        evidence([
          [1, 1],
          [1, 1],
          [1, 0.8],
        ]),
        DELTA,
      ),
    ).toMatchObject({
      prune: false,
      reason: "dropped",
    })
  })

  test("keeps a rule whose removal does not make the arm smaller", () => {
    expect(decide(evidence([[1, 1]], { with: 5000, without: 5000 }), DELTA)).toMatchObject({
      prune: false,
      reason: "larger",
    })
  })
})

describe("the first stage's tiers", () => {
  test("a layer is a candidate when the layer above it is within the margin", () => {
    const read = tiers({ full: 0.9, domainOnly: 0.85, minimal: 0.3 }, DELTA)
    expect(read.root).toEqual({ gap: 5, candidate: true })
    expect(read.domain).toEqual({ gap: 55, candidate: false })
  })

  test("a gap of exactly the margin keeps the layer", () => {
    expect(tiers({ full: 0.9, domainOnly: 0.8, minimal: 0.8 }, DELTA).root.candidate).toBe(false)
  })

  test("a layer that did better without the one above is a candidate", () => {
    expect(tiers({ full: 0.6, domainOnly: 0.7, minimal: 0.7 }, DELTA).root).toEqual({
      gap: -10,
      candidate: true,
    })
  })
})

describe("gapPoints", () => {
  test("is exact on thirds", () => {
    expect(gapPoints(1, 2 / 3)).toBe(33.333333)
    expect(gapPoints(2 / 3, 1 / 3)).toBe(33.333333)
  })
})
