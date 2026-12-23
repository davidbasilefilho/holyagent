import { describe, expect, test } from "bun:test"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { TUI_CRITERIA, TUI_SCALE_ANCHORS } from "../../../scripts/benchmark/rubrics/tui-v1.ts"
import { CRITERIA, SCALE_ANCHORS } from "../../../scripts/benchmark/rubrics/web-v1.ts"
import { evaluationHints } from "../src/components/evaluate/hints.ts"
import { TerminalStage } from "../src/components/evaluate/terminal-stage.tsx"
import { CriteriaTable } from "../src/components/round/criteria.tsx"
import { JudgeReport } from "../src/components/round/judge.tsx"
import { criterionLabel, criterionOf, scaleAnchorsOf } from "../src/lib/rubric.ts"
import { regionOfCells } from "../src/lib/terminal-region.ts"
import type { JudgeScoreRow, RunRow } from "../src/shared/data.ts"
import { typeOfRun } from "../src/shared/types.ts"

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

  test("falls back to the id for a criterion the rubric does not know", () => {
    expect(criterionLabel("no-such-criterion", "tui")).toBe("no-such-criterion")
  })
})

describe("the pages that name a criterion", () => {
  const run = {
    type: "tui",
    criterionMeans: { placement: 600 },
    judgeMean: 600,
  } as unknown as RunRow
  const noRun = undefined

  test("the criteria table of a terminal round names the terminal rubric's labels", () => {
    const markup = renderToStaticMarkup(
      createElement(CriteriaTable, { type: "tui", runs: { baseline: noRun, holyagent: run } }),
    )
    expect(markup).toContain("Placement and key hints")
    expect(markup).not.toContain("Placement and sizing")
  })

  test("the criteria table of a web round keeps the web rubric's labels", () => {
    const markup = renderToStaticMarkup(
      createElement(CriteriaTable, { type: "web", runs: { baseline: noRun, holyagent: noRun } }),
    )
    expect(markup).toContain("Placement and sizing")
    expect(markup).not.toContain("Placement and key hints")
  })

  test("the judge's report of a terminal round names the terminal rubric's labels", () => {
    const score: JudgeScoreRow = {
      id: "s",
      round: "2026-12-tui-1",
      condition: "holyagent",
      runId: "holyagent-tui-r1",
      evaluator: "judge",
      vision: 1,
      criterion: "placement",
      score: 600,
      note: "keys are hinted",
    }
    const markup = renderToStaticMarkup(
      createElement(JudgeReport, {
        type: "tui",
        round: "2026-12-tui-1",
        vision: 1,
        scores: [score],
        notes: [],
      }),
    )
    expect(markup).toContain("Placement and key hints")
    expect(markup).not.toContain("Placement and sizing")
  })
})

describe("the run a score belongs to", () => {
  test("names its type", () => {
    expect(typeOfRun("holyagent-tui-r1")).toBe("tui")
    expect(typeOfRun("baseline-web-r12")).toBe("web")
    expect(typeOfRun("holyagent-nothing-r1")).toBeUndefined()
    expect(typeOfRun("a-tui")).toBeUndefined()
  })
})

describe("the saved notes on a terminal frame", () => {
  const stage = (annotating: boolean) =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(TerminalStage, {
          url: undefined,
          cols: 80,
          rows: 24,
          title: "Vision 1",
          insets: { top: 0, right: 0, bottom: 0, left: 0 },
          marks: [
            { id: "area", label: "1", region: { x: 0, y: 0, width: 96, height: 40 } },
            { id: "whole", label: "2" },
          ],
          draft: undefined,
          annotating,
          onArea: () => undefined,
          onPin: () => undefined,
        }),
      ),
    )

  test("each have a pin that opens them, the ones on no area included", () => {
    expect(stage(true)).toContain('aria-label="Open note 1"')
    expect(stage(true)).toContain('aria-label="Open note 2"')
  })

  test("open only while annotating is on", () => {
    expect(stage(true)).not.toContain('disabled=""')
    expect(stage(false).match(/disabled=""/g)).toHaveLength(2)
  })
})

describe("the hints on the evaluate page", () => {
  test("keep the web wording for a web design", () => {
    const hints = evaluationHints("web")
    expect(hints.notes).toBe("Drag to note an area, hold to note an element")
    expect(hints.awaiting).toBe("Drag or hold on the design where the answer belongs")
  })

  test("name no web-only gesture for a terminal frame, and say how to reach a region", () => {
    const hints = evaluationHints("tui")
    for (const text of Object.values(hints)) {
      expect(text).not.toMatch(/hold on|pointer|under the|design|page/i)
    }
    expect(hints.notes).toMatch(/frame/i)
    expect(hints.notes).toMatch(/alt/i)
    expect(hints.awaiting).toMatch(/frame/i)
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

  test("is one cell when the drag stays in it", () => {
    const one = regionOfCells({ col: 0, row: 0 }, { col: 0, row: 0 })
    expect(one.region).toEqual({ x: 0, y: 0, width: 9.6, height: 20 })
    expect(one.element).toBe("Area, row 1, column 1")
  })
})
