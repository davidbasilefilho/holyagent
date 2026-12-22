import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { loadPrompt, PINNED_HASHES } from "../assets.ts"
import { GROUPS } from "../scores.ts"
import { web } from "../types/web/spec.ts"
import { CRITERION_IDS } from "./web-v1.ts"
import { CRITERIA_V3 } from "./web-v3.ts"
import { renderWebV4GroupRubric } from "./web-v4.ts"
import { CRITERIA_V5, renderWebV5GroupRubric } from "./web-v5.ts"

const anchors = (id: string) => CRITERIA_V5.find((criterion) => criterion.id === id)?.anchors
const rubric = renderWebV5GroupRubric(GROUPS)
const section = (id: string) => rubric.slice(rubric.indexOf(`### ${id} (`)).split("\n### ")[0] ?? ""

describe("the web-v5 rubric", () => {
  test("is the web type's current rubric, scored by group, with web-v4 among the earlier ones and the same 15 ids and five groups", () => {
    expect(web.rubric.version).toBe("web-v5")
    expect(web.rubric.scoredBy).toBe("group")
    expect(web.rubric.criteria).toBe(CRITERIA_V5)
    expect(web.rubric.render(GROUPS)).toBe(rubric)
    expect(web.earlierRubrics.map((earlier) => earlier.version)).toEqual([
      "web-v4",
      "web-v3",
      "web-v2",
      "web-v1",
    ])
    expect(CRITERIA_V5.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
    expect(GROUPS.map((group) => group.id)).toEqual([
      "look",
      "arrangement",
      "adapts",
      "feel",
      "brief",
    ])
    expect(renderWebV4GroupRubric(GROUPS)).not.toBe(rubric)
  })

  test("rewords only composition, density and motion from web-v3, so Look stays as web-v3 has it", () => {
    const changed = CRITERIA_V5.filter(
      (criterion, index) =>
        JSON.stringify(criterion.anchors) !== JSON.stringify(CRITERIA_V3[index]?.anchors),
    ).map((criterion) => criterion.id)
    expect(changed).toEqual(["composition", "density", "motion"])
    expect(section("look")).toMatch(
      /consistent but lifeless.*stays at 500 or below on design-system/,
    )
    expect(section("look")).toMatch(/outside the vision's one set.*is a defect on the vision/)
    expect(anchors("design-system")?.[1000]).toMatch(
      /distinctive and lively.*no stray colour|no stray colour.*distinctive and lively/,
    )
  })

  test("scores Layout by content density: sparseness at 100 to 300, whatever the brief or theme says", () => {
    const layout = section("arrangement")
    expect(layout).toMatch(/Layout by content density.*1280 px/)
    expect(layout).toMatch(/Tall gaps between rows or sections/)
    expect(layout).toMatch(/handful of items/)
    expect(layout).toMatch(
      /empty band below the content when the page is shorter than the viewport/,
    )
    expect(layout).toMatch(/Sparseness scores Layout 100 to 300/)
    expect(layout).toMatch(/neither the vision's brief nor its theme/)
    expect(anchors("density")?.[0]).toMatch(/so sparse.*Layout then scores 100 to 300/)
    expect(anchors("density")?.[1000]).toMatch(/much of the task.*small against their size/)
  })

  test("takes an empty area beside a dense panel as a minor point of 50 to 100, not a cap", () => {
    expect(section("arrangement")).toMatch(
      /empty area beside a dense, well-filled panel is a minor point of about 50 to 100, not a cap/,
    )
    expect(section("arrangement")).not.toMatch(/caps Layout/)
    expect(anchors("composition")?.[500]).toMatch(/empty area beside a dense, well-filled panel/)
    expect(anchors("density")?.[500]).not.toMatch(/caps the whole Layout group/)
  })

  test("asks for the whole scale: 100 to 300 for a failed group, 900 to 1000 for none visible", () => {
    expect(rubric).toMatch(/Use the whole scale/)
    expect(rubric).toMatch(/fails its purpose.*scores 100 to 300/)
    expect(rubric).toMatch(/no visible defect.*scores 900 to 1000/)
    expect(section("arrangement")).toMatch(/no sparseness and no visible defect scores 900 to 1000/)
  })

  test("holds Feel at least as strict as web-v3: a route that loads with no entry transition holds Motion at 500, whichever run has one", () => {
    expect(section("feel")).toMatch(
      /holds Motion at 500 or below, whether or not the other run has one/,
    )
    expect(anchors("motion")?.[500]).toMatch(
      /a route that brings in a new main view loads with no entry transition$/,
    )
    expect(anchors("motion")?.[1000]).toMatch(
      /a short entry transition plays when a page or route loads/,
    )
  })
})

describe.each(["judge-web-v6", "judge-web-v7"])("the %s prompt", (version) => {
  test("is pinned with its own hash and embeds the web-v5 render verbatim", async () => {
    const prompt = await Effect.runPromise(loadPrompt(version))
    expect(prompt.hash).toBe(PINNED_HASHES[version] ?? "")
    expect(PINNED_HASHES[version]).not.toBe(PINNED_HASHES["judge-web-v5"])
    expect(prompt.text).toContain(rubric)
    expect(prompt.text).toContain('"rubric": "web-v5"')
    expect(prompt.text).not.toContain('"rubric": "web-v4"')
  })

  test("judges the desktop screen at 1280 by 900 for density and lets the brief excuse no sparse view", async () => {
    const { text } = await Effect.runPromise(loadPrompt(version))
    expect(text).toMatch(/main desktop view.*unscrolled at 1280 by 900.*space between and around/)
    expect(text).toMatch(/1440 by 900 as a second check/)
    expect(text).toMatch(/neither its concept nor its theme excuses a sparse desktop view/)
  })

  test("asks for the whole scale, Layout sparseness at 100 to 300 and versus marks that follow the group scores", async () => {
    const { text } = await Effect.runPromise(loadPrompt(version))
    expect(text).toMatch(/on the whole scale/)
    expect(text).toMatch(/fails its purpose as a person sees it scores 100 to 300/)
    expect(text).toMatch(
      /scores Layout 100 to 300, and an empty area beside a dense panel is a minor point and no cap/,
    )
    expect(text).toMatch(
      /new main view and loads with no entry transition holds Motion at 500 or below/,
    )
    expect(text).toMatch(/mark in each group is the lead between the two runs' scores/)
    expect(text).toMatch(/do not contradict them/)
  })
})

describe("the judge-web-v7 prompt's report", () => {
  test("is the web type's judge prompt and asks for notes written directly, with no score figure", async () => {
    expect(web.judgePromptVersion).toBe("judge-web-v7")
    const { text } = await Effect.runPromise(loadPrompt("judge-web-v7"))
    expect(text).toContain("judge/notes.md")
    expect(text).toMatch(/directly with your file-writing tool/)
    expect(text).toMatch(/no script that generates or rewrites their text/)
    expect(text).toMatch(/notes hold no mean, total or other score figure/)
    expect(text).toMatch(/each claim tied to the measurement.*trace frame/)
    expect(text).toContain("`Corrections` list")
    expect(text).not.toContain("Every number in the report is computed")
  })
})
