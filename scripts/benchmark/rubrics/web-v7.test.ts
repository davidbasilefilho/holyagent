import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { loadPrompt, PINNED_HASHES } from "../assets.ts"
import { GROUPS } from "../scores.ts"
import { web } from "../types/web/spec.ts"
import { CRITERION_IDS } from "./web-v1.ts"
import { CRITERIA_V6, renderWebV6GroupRubric } from "./web-v6.ts"
import { CRITERIA_V7, renderWebV7GroupRubric } from "./web-v7.ts"

const rubric = renderWebV7GroupRubric(GROUPS)
const sectionOf = (text: string, id: string) =>
  text.slice(text.indexOf(`### ${id} (`)).split("\n### ")[0] ?? ""
const section = (id: string) => sectionOf(rubric, id)

describe("the web-v7 rubric", () => {
  test("is the web type's current rubric, scored by group, with the same 15 ids and the earlier ones kept", () => {
    expect(web.rubric.version).toBe("web-v7")
    expect(web.rubric.scoredBy).toBe("group")
    expect(web.rubric.criteria).toBe(CRITERIA_V7)
    expect(web.rubric.render(GROUPS)).toBe(rubric)
    expect(web.earlierRubrics.map((earlier) => earlier.version)).toEqual([
      "web-v6",
      "web-v5",
      "web-v4",
      "web-v3",
      "web-v2",
      "web-v1",
    ])
    expect(CRITERIA_V7.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
  })

  test("rewords only responsiveness and adds to web-v6's notes without changing them", () => {
    const changed = CRITERIA_V7.filter(
      (criterion, index) => criterion.anchors !== CRITERIA_V6[index]?.anchors,
    ).map((criterion) => criterion.id)
    expect(changed).toEqual(["responsiveness"])
    const before = renderWebV6GroupRubric(GROUPS)
    for (const id of ["look", "arrangement", "adapts", "feel"])
      expect(section(id)).toContain(sectionOf(before, id).split("\n\n")[1] ?? "missing")
    expect(section("brief")).toBe(sectionOf(before, "brief"))
  })

  test("scores Layout on the phone too, and holds a page that scrolls sideways at 500", () => {
    expect(section("arrangement")).toMatch(/375 by 812 .*score the group on the weaker of the two/)
    expect(section("adapts")).toMatch(
      /scrolls sideways as a whole at any width holds Adapts at 500/,
    )
    expect(section("feel")).toMatch(/Scroll every view, by wheel at 1280 px and by touch at 375 px/)
  })
})

describe("the judge-web-v9 prompt", () => {
  test("is the web type's judge prompt, pinned with its own hash, and embeds the web-v7 render verbatim", async () => {
    expect(web.judgePromptVersion).toBe("judge-web-v9")
    const prompt = await Effect.runPromise(loadPrompt("judge-web-v9"))
    expect(prompt.hash).toBe(PINNED_HASHES["judge-web-v9"] ?? "")
    expect(prompt.text).toContain(rubric)
    expect(prompt.text).toContain('"rubric": "web-v7"')
    expect(prompt.text).not.toContain("web-v6")
  })

  test("asks the judge to scroll each view and to judge Layout on the phone", async () => {
    const { text } = await Effect.runPromise(loadPrompt("judge-web-v9"))
    expect(text).toMatch(/then judge Layout there too, at 375 by 812/)
    expect(text).toMatch(/Scroll every view and every panel that scrolls/)
  })
})
