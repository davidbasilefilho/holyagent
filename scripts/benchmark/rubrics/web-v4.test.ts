import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { loadPrompt, PINNED_HASHES } from "../assets.ts"
import { GROUPS } from "../scores.ts"
import { web } from "../types/web/spec.ts"
import { CRITERIA, CRITERION_IDS } from "./web-v1.ts"
import { CRITERIA_V3, renderWebV3GroupRubric } from "./web-v3.ts"
import { CRITERIA_V4, renderWebV4GroupRubric } from "./web-v4.ts"

const anchors = (id: string) => CRITERIA_V4.find((criterion) => criterion.id === id)?.anchors
const rubric = renderWebV4GroupRubric(GROUPS)
const section = (id: string) => rubric.slice(rubric.indexOf(`### ${id} (`)).split("\n### ")[0] ?? ""

describe("the web-v4 rubric", () => {
  test("is the web type's first earlier rubric, scored by group, and keeps the criterion ids, order and groups", () => {
    const [earlier] = web.earlierRubrics
    expect(earlier?.version).toBe("web-v4")
    expect(earlier?.scoredBy).toBe("group")
    expect(earlier?.criteria).toBe(CRITERIA_V4)
    expect(earlier?.render(GROUPS)).toBe(rubric)
    expect(CRITERIA_V4.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
    expect(GROUPS.map((group) => group.id)).toEqual([
      "look",
      "arrangement",
      "adapts",
      "feel",
      "brief",
    ])
  })

  test("rewords only the criteria web-v3 words again, and web-v3 itself is unchanged", () => {
    const changed = CRITERIA_V4.filter(
      (criterion, index) =>
        JSON.stringify(criterion.anchors) !== JSON.stringify(CRITERIA_V3[index]?.anchors),
    ).map((criterion) => criterion.id)
    expect(changed).toEqual(["design-system", "composition", "density", "motion"])
    expect(CRITERIA_V3.find((criterion) => criterion.id === "motion")?.anchors[500]).toMatch(
      /no entry transition/,
    )
    expect(renderWebV3GroupRubric(GROUPS)).not.toBe(rubric)
    expect(CRITERIA_V4).not.toEqual(CRITERIA)
  })

  test("asks for the whole scale: 100 to 300 for a failed group, 900 to 1000 for none visible", () => {
    expect(rubric).toMatch(/Use the whole scale/)
    expect(rubric).toMatch(/fails its purpose.*scores 100 to 300/)
    expect(rubric).toMatch(/no visible defect.*scores 900 to 1000/)
    expect(rubric).toMatch(/Do not keep scores between 600 and 850 out of caution/)
  })

  test("caps a sparse or narrow desktop layout at 1280 px at 300, whatever the brief or theme says", () => {
    const layout = section("arrangement")
    expect(layout).toMatch(/at 1280 px wide.*main desktop view/)
    expect(layout).toMatch(/sparse view, a narrow column.*caps Layout at 300 or below/)
    expect(layout).toMatch(/neither the vision's brief nor its theme/)
    expect(anchors("density")?.[500]).toMatch(/caps the whole Layout group at 300/)
  })

  test("weighs space that is empty only at 1440 by 900 less than space empty at 1280", () => {
    expect(section("arrangement")).toMatch(
      /empty only at 1440 by 900 weighs less.*about 100 to 150.*does not cap/,
    )
    expect(anchors("composition")?.[1000]).toContain("1280")
    expect(anchors("composition")?.[1000]).toContain("1440 by 900")
  })

  test("takes a missing entry transition as one defect of about 100 in Feel, not a cap", () => {
    expect(anchors("motion")?.[500]).not.toMatch(/entry transition/)
    expect(anchors("motion")?.[1000]).toMatch(
      /absence is one defect of about 100 on Feel, not a cap/,
    )
    expect(section("feel")).toMatch(/Complete and smooth interaction scores 900 to 1000/)
    expect(section("feel")).toMatch(/one defect of about 100 on Feel.*never a cap/)
  })

  test("scores the design system's character and a stray colour in Look, and a sparse page does not lift it", () => {
    expect(anchors("design-system")?.[500]).toMatch(/consistent but lifeless/)
    expect(anchors("design-system")?.[1000]).toMatch(/distinctive and lively/)
    expect(section("look")).toMatch(/lifeless.*scores about 500 on Look/)
    expect(section("look")).toMatch(/outside the vision's one set.*about 100 to 200 on Look/)
    expect(section("look")).toMatch(/A sparse page does not lift Look/)
  })
})

describe("the judge-web-v5 prompt", () => {
  test("is an earlier judge prompt, still pinned with its own hash, and embeds the web-v4 render verbatim", async () => {
    expect(web.judgePromptVersion).not.toBe("judge-web-v5")
    const prompt = await Effect.runPromise(loadPrompt("judge-web-v5"))
    expect(prompt.hash).toBe(PINNED_HASHES["judge-web-v5"] ?? "")
    expect(PINNED_HASHES["judge-web-v5"]).not.toBe(PINNED_HASHES["judge-web-v4"])
    expect(prompt.text).toContain(rubric)
    expect(prompt.text).toContain('"rubric": "web-v4"')
  })

  test("judges the desktop at 1280 px first and 1440 by 900 second, and lets the brief excuse no sparse view", async () => {
    const { text } = await Effect.runPromise(loadPrompt("judge-web-v5"))
    expect(text).toMatch(/1280 px is the width a person sees.*main desktop view/)
    expect(text).toMatch(/1440 by 900 as a second check/)
    expect(text).toMatch(/neither its concept nor its theme excuses a sparse view/)
  })

  test("asks for the whole scale and for versus marks that follow the group scores", async () => {
    const { text } = await Effect.runPromise(loadPrompt("judge-web-v5"))
    expect(text).toMatch(/on the whole scale/)
    expect(text).toMatch(/fails its purpose as a person sees it scores 100 to 300/)
    expect(text).toMatch(/lowers Feel by about 100 and no more/)
    expect(text).toMatch(/clearly better in a group scores higher in it/)
    expect(text).toMatch(/do not contradict them/)
  })
})
