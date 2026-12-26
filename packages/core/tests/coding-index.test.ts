import { describe, expect, test } from "bun:test"

import { CODING_INDEX, codingIndex, type Score } from "../src/routing/coding-index.ts"
import { INDEX_ROWS, type IndexComponent } from "../src/routing/primary-data.ts"

/** One variant's three components as scores of a synthetic dataset. */
const variant = (
  model: string,
  effort: string,
  [frontierCode, terminalBench, sweAtlasQna]: readonly [number?, number?, number?],
): ReadonlyArray<Score> =>
  Object.entries({ frontierCode, terminalBench, sweAtlasQna }).flatMap(([component, score]) =>
    score === undefined
      ? []
      : [{ harness: "H", model, effort, component: component as IndexComponent, score }],
  )

/**
 * `Both` is run by the publishers and by AA, whose Terminal-Bench reads the same and whose
 * SWE-Atlas-QnA reads half; at low AA's three components fall to 1/2, 1/2 and 1/4 of max.
 */
const publisher = [
  ...variant("Both", "low", [40]),
  ...variant("Both", "max", [80, 60, 80]),
  ...variant("No AA low", "low", [20]),
  ...variant("No AA low", "max", [40, 50, 64]),
  ...variant("Only AA", "low", [50]),
  ...variant("Only AA", "max", [70]),
]
const aa = [
  ...variant("Both", "low", [35, 30, 10]),
  ...variant("Both", "max", [70, 60, 40]),
  ...variant("No AA low", "max", [38, 52, 33]),
  ...variant("Only AA", "low", [45, 50, 30]),
]

describe("a component at an effort is the publisher's score, else a marked estimate", () => {
  const index = codingIndex({ publisher, aa: aa.filter(({ model }) => model !== "No AA low") })
  const at = (model: string, effort: string) => index.at("H", model, effort)

  test("three publisher scores give a measured index, whatever AA scored", () => {
    expect(at("Both", "max")).toMatchObject({ score: 220 / 3, mark: "measured", estimated: [] })
  })

  test("where AA ran the effort and max, the publisher's max follows AA's ratio", () => {
    const low = at("Both", "low")
    expect(low?.components.frontierCode).toEqual({
      score: 40,
      mark: "measured",
      basis: "publisher",
    })
    expect(low?.components.terminalBench).toEqual({
      score: 30,
      mark: "estimated",
      basis: "aa-ratio",
    })
    expect(low?.components.sweAtlasQna).toEqual({ score: 20, mark: "estimated", basis: "aa-ratio" })
    expect(low).toMatchObject({
      score: 30,
      mark: "estimated",
      estimated: ["terminalBench", "sweAtlasQna"],
    })
  })

  test("where AA did not run the effort, the fitted curve carries the publisher's max", () => {
    // One point: FrontierCode halves, Terminal-Bench halves (k 1), SWE-Atlas-QnA quarters (k 2).
    expect(index.curve?.terminalBench).toBeCloseTo(1)
    expect(index.curve?.sweAtlasQna).toBeCloseTo(2)
    const low = at("No AA low", "low")
    expect(low?.components.terminalBench.score).toBeCloseTo(25)
    expect(low?.components.sweAtlasQna.score).toBeCloseTo(16)
    expect(low?.components.terminalBench).toMatchObject({ mark: "estimated", basis: "curve" })
    expect(low?.mark).toBe("estimated")
  })

  test("where the publisher has no row for the model, AA's score is calibrated to its scale", () => {
    const low = at("Only AA", "low")
    expect(low?.components.terminalBench).toEqual({
      score: 50,
      mark: "estimated",
      basis: "calibrated",
    })
    // AA's 30 reads 60 on the publisher's scale: 80 over 40 for the model both ran.
    expect(low?.components.sweAtlasQna).toEqual({
      score: 60,
      mark: "estimated",
      basis: "calibrated",
    })
  })

  test("a model without a FrontierCode score, or with nothing to calibrate on, has no index", () => {
    expect(at("Both", "high")).toBeUndefined()
    const alone = codingIndex({ publisher: variant("Only AA", "low", [50]), aa })
    expect(alone.at("H", "Only AA", "low")).toBeUndefined()
    expect(alone.curve).toBeUndefined()
  })

  test("a weak model does not enter the calibration", () => {
    const weak = codingIndex({
      publisher: [...publisher, ...variant("Weak", "max", [20, 30, 60])],
      aa: [...aa, ...variant("Weak", "max", [20, 30, 20])],
    })
    expect(weak.calibration("H", "sweAtlasQna").map(({ model }) => model)).not.toContain("Weak")
  })
})

describe("the index per effort over the dataset", () => {
  test("an index is measured exactly where index.csv has one, and equals it", () => {
    for (const { harness, model, effort, computed } of INDEX_ROWS) {
      const index = CODING_INDEX.at(harness, model, effort)
      const label = `${harness} ${model} ${effort}`
      expect(index?.mark === "measured", label).toBe(computed !== "none")
      if (computed !== "none") expect(index?.score, label).toBeCloseTo(computed, 2)
    }
  })
})
