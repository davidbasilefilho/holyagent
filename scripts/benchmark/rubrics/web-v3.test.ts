import { describe, expect, test } from "bun:test"

import { GROUPS } from "../scores.ts"
import { web } from "../types/web/spec.ts"
import { CRITERIA, CRITERION_IDS } from "./web-v1.ts"
import { CRITERIA_V3, renderWebV3GroupRubric } from "./web-v3.ts"

const anchors = (id: string) => CRITERIA_V3.find((criterion) => criterion.id === id)?.anchors

describe("the web-v3 rubric", () => {
  test("is an earlier rubric of the web type, still scored by group, and keeps the criterion ids, order and groups of the others", () => {
    const rubric = web.earlierRubrics.find((earlier) => earlier.version === "web-v3")
    expect(rubric?.scoredBy).toBe("group")
    expect(web.earlierRubrics.map((earlier) => earlier.version)).toEqual([
      "web-v4",
      "web-v3",
      "web-v2",
      "web-v1",
    ])
    expect(CRITERIA_V3.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
    expect(rubric?.criteria).toBe(CRITERIA_V3)
    expect(rubric?.render(GROUPS)).toBe(renderWebV3GroupRubric(GROUPS))
    expect(GROUPS.map((group) => group.id)).toEqual([
      "look",
      "arrangement",
      "adapts",
      "feel",
      "brief",
    ])
  })

  test("rewords only the criteria of Look, Layout and Feel the web-4 evaluation showed missed", () => {
    const changed = CRITERIA_V3.filter(
      (criterion, index) =>
        JSON.stringify(criterion.anchors) !== JSON.stringify(CRITERIA[index]?.anchors),
    ).map((criterion) => criterion.id)
    expect(changed).toEqual(["design-system", "composition", "density", "motion"])
  })

  test("scores empty bands and sparse desktop views in Layout, on the unscrolled 1440 by 900 view", () => {
    for (const id of ["composition", "density"]) {
      expect(anchors(id)?.[1000]).toContain("1440 by 900")
      expect(anchors(id)?.[500]).toMatch(/empty band|sparse/)
    }
    const text = renderWebV3GroupRubric(GROUPS)
    expect(text).toMatch(/first view of every vision unscrolled at 1440 by 900/)
    expect(text).toMatch(/empty band below or around the content that the design does not justify/)
  })

  test("scores the design system's character and a stray colour in Look, not consistency alone", () => {
    expect(anchors("design-system")?.[500]).toMatch(/consistent but lifeless/)
    expect(anchors("design-system")?.[1000]).toMatch(/distinctive and lively/)
    expect(anchors("design-system")?.[1000]).toMatch(/no stray colour/)
    expect(renderWebV3GroupRubric(GROUPS)).toMatch(
      /consistent but lifeless.*stays at 500 or below on design-system/,
    )
  })

  test("checks for a short entry transition on a page or route load in Feel", () => {
    expect(anchors("motion")?.[500]).toMatch(/no entry transition/)
    expect(anchors("motion")?.[1000]).toMatch(
      /short entry transition plays when a page or route loads/,
    )
  })

  test("prints each group's note under its heading and only for the groups that have one", () => {
    const text = renderWebV3GroupRubric(GROUPS)
    const section = (id: string) => text.slice(text.indexOf(`### ${id} (`)).split("\n### ")[0] ?? ""
    expect(section("look")).toContain("Score the quality and character")
    expect(section("arrangement")).toContain("1440 by 900")
    expect(section("feel")).toContain("entry transition")
    expect(section("adapts")).not.toContain("entry transition")
    expect(section("brief")).not.toContain("1440")
  })
})
