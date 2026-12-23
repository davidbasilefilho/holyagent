import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { loadPrompt, PINNED_HASHES } from "../assets.ts"
import { GROUPS } from "../scores.ts"
import { web } from "../types/web/spec.ts"
import { CRITERION_IDS } from "./web-v1.ts"
import { CRITERIA_V5, renderWebV5GroupRubric } from "./web-v5.ts"
import { CRITERIA_V6, renderWebV6GroupRubric } from "./web-v6.ts"

const rubric = renderWebV6GroupRubric(GROUPS)
const sectionOf = (text: string, id: string) =>
  text.slice(text.indexOf(`### ${id} (`)).split("\n### ")[0] ?? ""
const section = (id: string) => sectionOf(rubric, id)

describe("the web-v6 rubric", () => {
  test("is the web type's current rubric, scored by group, with the same 15 ids and the earlier ones kept", () => {
    expect(web.rubric.version).toBe("web-v6")
    expect(web.rubric.scoredBy).toBe("group")
    expect(web.rubric.criteria).toBe(CRITERIA_V6)
    expect(web.rubric.render(GROUPS)).toBe(rubric)
    expect(web.earlierRubrics.map((earlier) => earlier.version)).toEqual([
      "web-v5",
      "web-v4",
      "web-v3",
      "web-v2",
      "web-v1",
    ])
    expect(CRITERIA_V6.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
  })

  test("rewords only placement, density and responsiveness, and keeps web-v5's notes but for the empty band", () => {
    const changed = CRITERIA_V6.filter(
      (criterion, index) => criterion.anchors !== CRITERIA_V5[index]?.anchors,
    ).map((criterion) => criterion.id)
    expect(changed).toEqual(["placement", "density", "responsiveness"])
    const before = renderWebV5GroupRubric(GROUPS)
    for (const id of ["look", "feel"]) {
      const note = sectionOf(before, id).split("\n\n")[1] ?? "missing"
      expect(section(id)).toContain(note)
    }
    const [start = "missing", end = "missing"] =
      sectionOf(before, "arrangement")
        .split("\n\n")[1]
        ?.split(/and an empty band .* are sparseness\./) ?? []
    expect(section("arrangement")).toContain(start)
    expect(section("arrangement")).toContain(end)
    expect(section("arrangement")).toContain("a quarter of the viewport or more below the content")
    expect(section("brief")).toBe(sectionOf(before, "brief"))
  })

  test("counts a phone view stacked into one long page as a defect of Adapts", () => {
    expect(section("adapts")).toMatch(/keeps each part a tap away.*is better than one that stacks/)
    expect(section("adapts")).toMatch(/one long page of three screens or more is a defect/)
  })

  test("looks at how actions read, what outshines the main action and how movement settles", () => {
    expect(section("arrangement")).toMatch(/draws them as buttons near their item is better/)
    expect(section("look")).toMatch(/selected tab or another secondary control that outshines it/)
    expect(section("feel")).toMatch(/natural, springy settle/)
  })
})

describe("the judge-web-v8 prompt", () => {
  test("is the web type's judge prompt, pinned with its own hash, and embeds the web-v6 render verbatim", async () => {
    expect(web.judgePromptVersion).toBe("judge-web-v8")
    const prompt = await Effect.runPromise(loadPrompt("judge-web-v8"))
    expect(prompt.hash).toBe(PINNED_HASHES["judge-web-v8"] ?? "")
    expect(prompt.text).toContain(rubric)
    expect(prompt.text).toContain('"rubric": "web-v6"')
    expect(prompt.text).not.toContain("web-v5")
  })

  test("asks the judge to walk the phone view and compare how both runs place their actions", async () => {
    const { text } = await Effect.runPromise(loadPrompt("judge-web-v8"))
    expect(text).toMatch(/At 375 px, go from the timeline to the waiting tasks.*count the screens/)
    expect(text).toMatch(/whether they read as buttons, and compare how the two runs do both/)
  })
})
