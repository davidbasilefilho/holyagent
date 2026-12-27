import { describe, expect, test } from "bun:test"

import { TUI_CRITERIA, TUI_SCALE_ANCHORS } from "../../../scripts/benchmark/rubrics/tui-v1.ts"
import { CRITERIA, SCALE_ANCHORS } from "../../../scripts/benchmark/rubrics/web-v1.ts"
import { criterionLabel, criterionOf, scaleAnchorsOf } from "../src/lib/rubric.ts"
import { regionOfCells } from "../src/lib/terminal-region.ts"

const tuiPlacement = TUI_CRITERIA.find((criterion) => criterion.id === "placement")
const webPlacement = CRITERIA.find((criterion) => criterion.id === "placement")

describe("a criterion's label", () => {
  test("is the label of the round type's own rubric, with that rubric's anchors", () => {
    expect(webPlacement?.label).not.toBe(tuiPlacement?.label)
    expect(criterionLabel("placement", "web")).toBe(webPlacement?.label ?? "")
    expect(criterionLabel("placement", "tui")).toBe("Placement and key hints")
    expect(criterionOf("placement", "tui")?.anchors[500]).toBe(tuiPlacement?.anchors[500])
    expect(scaleAnchorsOf("web")).toEqual(SCALE_ANCHORS)
    expect(scaleAnchorsOf("tui")).toEqual(TUI_SCALE_ANCHORS)
  })
})

describe("a region of a terminal frame", () => {
  test("is the box of the cells dragged over, in pixels of a full-size cell, whichever way it is dragged", () => {
    const forward = regionOfCells({ col: 2, row: 1 }, { col: 11, row: 3 })
    const backward = regionOfCells({ col: 11, row: 3 }, { col: 2, row: 1 })
    expect(forward).toEqual(backward)
    // A cell is 9.6 px wide and 20 px tall in the pictures: 10 columns by 3 rows.
    expect(forward.region).toEqual({ x: 19.2, y: 20, width: 96, height: 60 })
    expect(forward.element).toBe("Area, rows 2 to 4, columns 3 to 12")
  })
})
