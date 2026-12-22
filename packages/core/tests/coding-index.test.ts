import { describe, expect, test } from "bun:test"

import { CODING_INDEX, codingIndex, COMPONENTS, type Score } from "../src/routing/coding-index.ts"
import {
  AA_BENCHMARKS,
  AA_COMPONENT_ROWS,
  BENCHMARKS,
  componentScore,
  INDEX_ROWS,
  type IndexComponent,
} from "../src/routing/primary-data.ts"

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const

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
  const scoreAt = (model: string, effort: string) =>
    Number(CODING_INDEX.at("Claude Code", model, effort)?.score.toFixed(1))

  test("Opus 5.6 and Sonnet 5.6 have an index at every effort, estimated on the publishers' scale", () => {
    expect(EFFORTS.map((effort) => scoreAt("Opus 5.6", effort))).toEqual([
      63.2, 63.4, 64.2, 65.6, 65.6,
    ])
    expect(EFFORTS.map((effort) => scoreAt("Sonnet 5.6", effort))).toEqual([
      52.2, 55.8, 57.4, 62.1, 62.6,
    ])
    for (const model of ["Opus 5.6", "Sonnet 5.6"])
      for (const effort of EFFORTS)
        expect(CODING_INDEX.at("Claude Code", model, effort)).toMatchObject({
          mark: "estimated",
          estimated: ["terminalBench", "sweAtlasQna"],
          components: { frontierCode: { mark: "measured" } },
        })
  })

  test("Haiku 5.5 is estimated by the curve below max and measured at max", () => {
    expect(EFFORTS.map((effort) => scoreAt("Haiku 5.5", effort))).toEqual([
      24.2, 28.5, 34.2, 37.9, 43.7,
    ])
    for (const effort of ["low", "medium", "high", "xhigh"])
      expect(CODING_INDEX.at("Claude Code", "Haiku 5.5", effort)).toMatchObject({
        mark: "estimated",
        components: { terminalBench: { basis: "curve" }, sweAtlasQna: { basis: "curve" } },
      })
    expect(CODING_INDEX.at("Claude Code", "Haiku 5.5", "max")?.mark).toBe("measured")
  })

  test("a component is measured exactly where its publisher has it, with the publisher's score", () => {
    for (const { harness, model, effort } of INDEX_ROWS) {
      const index = CODING_INDEX.at(harness, model, effort)
      if (index === undefined) continue
      for (const name of COMPONENTS) {
        const own = componentScore(harness, model, effort, BENCHMARKS[name])
        const part = index.components[name]
        const label = `${harness} ${model} ${effort} ${name}`
        expect(part.mark, label).toBe(own === undefined ? "estimated" : "measured")
        if (own !== undefined) expect(part.score, label).toBe(own)
        expect(index.estimated.includes(name), label).toBe(own === undefined)
      }
    }
  })

  test("an index is measured exactly where index.csv has one, and equals it", () => {
    for (const { harness, model, effort, computed } of INDEX_ROWS) {
      const index = CODING_INDEX.at(harness, model, effort)
      const label = `${harness} ${model} ${effort}`
      expect(index?.mark === "measured", label).toBe(computed !== "none")
      if (computed !== "none") expect(index?.score, label).toBeCloseTo(computed, 2)
    }
  })

  test("AA's SWE-Atlas-QnA score is calibrated by about 1.24 on Claude Code, Haiku left out", () => {
    const ratios = CODING_INDEX.calibration("Claude Code", "sweAtlasQna")
    expect(ratios.map(({ model }) => model)).toEqual(["Fable 5.2", "Opus 5.5", "Sonnet 5.5"])
    const mean = ratios.reduce((sum, { ratio }) => sum + ratio, 0) / ratios.length
    expect(mean).toBeCloseTo(1.239, 3)
    const own = AA_COMPONENT_ROWS.find(
      (row) =>
        row.harness === "Claude Code" &&
        row.model === "Opus 5.6" &&
        row.effort === "low" &&
        row.benchmark === AA_BENCHMARKS.sweAtlasQna,
    )
    const used = CODING_INDEX.at("Claude Code", "Opus 5.6", "low")?.components.sweAtlasQna.score
    expect(used).toBeCloseTo((own?.score ?? 0) * mean, 5)
  })

  test("the curve's error leaves each model out of its own fit", () => {
    const gaps = CODING_INDEX.misses.map(({ actual, estimated }) => Math.abs(estimated - actual))
    expect(gaps.length).toBe(26)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeCloseTo(2.54, 2)
    expect(Math.max(...gaps)).toBeCloseTo(13.23, 2)
  })
})
