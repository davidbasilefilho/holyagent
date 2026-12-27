import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { CRITERION_IDS, WEB_RUBRIC } from "./rubrics/web-v1.ts"
import {
  criterionMean,
  criterionScore,
  decodeEvaluation,
  groupMean,
  decodeReference,
  runMean,
  visionMean,
  GROUP_IDS,
  HUMAN_GROUP_IDS,
  scoreToStars,
  starsToScore,
  stampJudgeKit,
} from "./scores.ts"

const failure = (
  effect: Effect.Effect<unknown, { readonly _tag: string; readonly message: string }>,
) => Effect.runPromise(Effect.flip(effect))

const criteria = (score: number | ((id: string) => number), note = "evidence") =>
  Object.fromEntries(
    CRITERION_IDS.map((id) => [id, { score: typeof score === "number" ? score : score(id), note }]),
  )

const aVision = (vision: number, score: number | ((id: string) => number) = 500) => ({
  vision,
  criteria: criteria(score),
  elementNotes: [],
})

const aRun = (runId: string, score: number | ((id: string) => number) = 500) => ({
  runId,
  visions: [1, 2, 3, 4, 5].map((vision) => aVision(vision, score)),
})

const anEvaluation = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  category: "web",
  rubric: WEB_RUBRIC,
  evaluator: { kind: "judge", id: "blinded-judge" },
  runs: [aRun("A"), aRun("B", 700)],
  ...overrides,
})

const decode = (value: unknown) => decodeEvaluation("scores.json", JSON.stringify(value))
const decoded = (value: unknown) => Effect.runPromise(decode(value))

describe("the judge kit of a score file", () => {
  const kit = { commit: "0123456789abcdef0123456789abcdef01234567" }

  test("keeps the kit a file already names", async () => {
    const named = JSON.stringify(anEvaluation({ judgeKit: { commit: "f".repeat(40) } }), null, 2)
    expect(await Effect.runPromise(stampJudgeKit("scores.json", named, kit))).toBe(named)
  })

  test("refuses a commit that is not a full hash, and a file that is no evaluation", async () => {
    expect(
      (await failure(decode(anEvaluation({ judgeKit: { commit: "abc1234" } })))).message,
    ).toContain("judgeKit")
    expect((await failure(stampJudgeKit("scores.json", "{}", kit)))._tag).toBe("RecordInvalid")
  })
})

describe("decoding a score file", () => {
  test("accepts a complete evaluation and keeps the optional parts of an element note", async () => {
    const run = aRun("A")
    run.visions[0] = {
      ...run.visions[0]!,
      elementNotes: [
        {
          element: "Add form: empty submit",
          criterion: "accessibility",
          note: "Steps: submit empty. Expected: focus moves. Actual: it stays.",
          widths: [1280],
          rank: 2,
          optional: true,
          selector: "form[aria-label='Add task'] button",
          region: { x: 10, y: 20, width: 120, height: 32 },
        },
      ],
    } as never
    const evaluation = await decoded(anEvaluation({ runs: [run] }))
    expect(evaluation.runs[0]?.visions[0]?.elementNotes[0]).toMatchObject({
      criterion: "accessibility",
      widths: [1280],
      rank: 2,
      optional: true,
      region: { width: 120 },
    })
  })

  test("turns half stars from 0 to 5 into scores and back", () => {
    expect([0, 0.5, 3.5, 5].map(starsToScore)).toEqual([0, 100, 700, 1000])
    expect([5.5, -0.5, 1.25, Number.NaN].map(starsToScore)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect([0, 640, 660, 804, 1000].map(scoreToStars)).toEqual([0, 3, 3.5, 4, 5])
  })

  test("refuses a run without exactly five visions, or with a vision twice", async () => {
    const four = { runId: "A", visions: aRun("A").visions.slice(0, 4) }
    const six = { runId: "A", visions: [...aRun("A").visions, aVision(5)] }
    const twice = { runId: "A", visions: [1, 2, 3, 4, 4].map((n) => aVision(n)) }
    for (const run of [four, six]) {
      const error = await failure(decode(anEvaluation({ runs: [run] })))
      expect(error._tag).toBe("RecordInvalid")
      expect(error.message).toContain("length of 5")
    }
    expect((await failure(decode(anEvaluation({ runs: [twice] })))).message).toContain("each once")
  })

  test("refuses a score that is not an integer from 0 to 1000", async () => {
    for (const score of [-1, 1001, 500.5, "500"]) {
      const run = aRun("A")
      run.visions[1]!.criteria["layout"] = { score, note: "x" } as never
      const error = await failure(decode(anEvaluation({ runs: [run] })))
      expect(error.message, String(score)).toContain("layout")
    }
    const edges = aRun("A", (id) => (id === "layout" ? 1000 : 0))
    expect((await decoded(anEvaluation({ runs: [edges] }))).runs).toHaveLength(1)
  })

  test("refuses a run listed twice, no run at all and a blinding that does not name the runs", async () => {
    expect(
      (await failure(decode(anEvaluation({ runs: [aRun("A"), aRun("A")] })))).message,
    ).toContain("once")
    expect((await failure(decode(anEvaluation({ runs: [] })))).message).toContain('["runs"]')
    const blinding = (map: Record<string, string>) =>
      anEvaluation({ blinding: map, runs: [aRun("baseline-r1"), aRun("holyagent-r1")] })
    await decoded(blinding({ A: "baseline-r1", B: "holyagent-r1" }))
    for (const map of [{ A: "baseline-r1" }, { A: "baseline-r1", B: "other" }]) {
      expect((await failure(decode(blinding(map)))).message).toContain("blinding")
    }
  })
})

describe("the criterion groups a person scores", () => {
  const groupScores = (score = 600, versus = "equal") =>
    Object.fromEntries(GROUP_IDS.map((id) => [id, { score, versus }]))
  /** A human vision whose criteria carry each group's score, as the site's export writes it. */
  const groupedVision = (vision: number, score = 600) => ({
    vision,
    criteria: criteria(score, ""),
    groups: groupScores(score),
    elementNotes: [],
  })
  const groupedEvaluation = (visions = [1, 2, 3, 4, 5].map((n) => groupedVision(n))) =>
    anEvaluation({
      evaluator: { kind: "human", id: "ana" },
      runs: [{ runId: "A", visions }],
    })

  test("must agree with the criteria: each criterion carries the score of its group", async () => {
    const vision = groupedVision(1)
    vision.criteria["motion"] = { score: 100, note: "" }
    const error = await failure(
      decode(groupedEvaluation([vision, ...[2, 3, 4, 5].map((n) => groupedVision(n))])),
    )
    expect(error.message).toContain("score of its group")
  })

  /** A person's vision as the site's export writes it now: the four groups, no brief criteria. */
  const fourGroupVision = (vision: number, score = 600) => ({
    vision,
    criteria: Object.fromEntries(
      Object.entries(criteria(score, "")).filter(
        ([id]) => id !== "brief-fit" && id !== "distinctness",
      ),
    ),
    groups: Object.fromEntries(
      Object.entries(groupScores(score)).filter(([id]) => HUMAN_GROUP_IDS.some((x) => x === id)),
    ),
    elementNotes: [],
  })
  const fourGroupEvaluation = (score = 600) =>
    anEvaluation({
      evaluator: { kind: "human", id: "ana" },
      runs: [{ runId: "A", visions: [1, 2, 3, 4, 5].map((n) => fourGroupVision(n, score)) }],
    })

  test("still decode in an older person's file that holds all five", async () => {
    const evaluation = await decoded(groupedEvaluation())
    const vision = evaluation.runs[0]?.visions[0]
    expect(vision && criterionScore(vision, "brief-fit")).toBe(600)
  })

  test("leave the brief out of the means rather than count it as 0", async () => {
    const run = (await decoded(fourGroupEvaluation(600))).runs[0]!
    expect(runMean(run)).toBe(600)
    expect(visionMean(run.visions[0]!)).toBe(600)
    expect(criterionMean(run, "motion")).toBe(600)
    expect(criterionMean(run, "distinctness")).toBeUndefined()
    expect(groupMean(run, "feel")).toBe(600)
    expect(groupMean(run, "brief")).toBeUndefined()
  })
})

describe("a judge that scores by group", () => {
  const groupScores = (score: number | ((id: string) => number) = 600, note = "evidence") =>
    Object.fromEntries(
      GROUP_IDS.map((id) => [id, { score: typeof score === "number" ? score : score(id), note }]),
    )
  const aGroupVision = (vision: number, score: number | ((id: string) => number) = 600) => ({
    vision,
    groups: groupScores(score),
    elementNotes: [],
  })
  const aGroupRun = (runId: string, score: number | ((id: string) => number) = 600) => ({
    runId,
    visions: [1, 2, 3, 4, 5].map((vision) => aGroupVision(vision, score)),
  })
  const aGroupEvaluation = (overrides: Record<string, unknown> = {}) =>
    anEvaluation({ rubric: "web-v2", runs: [aGroupRun("A"), aGroupRun("B", 800)], ...overrides })
  const refused = async (value: unknown) => (await failure(decode(value))).message

  test("is decoded on the group rubric of every type, web's current one and its web-v5, web-v4, web-v3 and web-v2 included: five groups, each with a score and one line of evidence", async () => {
    const evaluation = await decoded(aGroupEvaluation({ rubric: "web-v7" }))
    expect(evaluation.rubric).toBe("web-v7")
    expect((await decoded(aGroupEvaluation({ rubric: "web-v5" }))).rubric).toBe("web-v5")
    expect((await decoded(aGroupEvaluation({ rubric: "web-v4" }))).rubric).toBe("web-v4")
    expect((await decoded(aGroupEvaluation({ rubric: "web-v3" }))).rubric).toBe("web-v3")
    expect((await decoded(aGroupEvaluation())).rubric).toBe("web-v2")
    expect(evaluation.runs[0]?.visions[0]).toMatchObject({
      groups: { arrangement: { score: 600, note: "evidence" } },
    })
    for (const [category, rubric] of [
      ["tui", "tui-v2"],
      ["desktop", "desktop-v2"],
    ] as const)
      expect((await decoded(aGroupEvaluation({ category, rubric }))).category).toBe(category)
  })

  test("still decodes a file of fifteen criteria on the v1 rubric of every type", async () => {
    for (const [category, rubric] of [
      ["web", "web-v1"],
      ["tui", "tui-v1"],
      ["desktop", "desktop-v1"],
    ] as const) {
      const evaluation = await decoded(anEvaluation({ category, rubric }))
      expect(evaluation.runs[0]?.visions[0]).toMatchObject({ criteria: { motion: { score: 500 } } })
    }
  })

  test("is refused a run that mixes the two forms, a group left out, an extra key or a mark against the baseline", async () => {
    const mixed = aGroupRun("A")
    mixed.visions[2] = aVision(3) as never
    expect(await refused(aGroupEvaluation({ runs: [mixed] }))).toContain(
      "a judge scores the web-v2 rubric by group",
    )

    const fewer = aGroupRun("A")
    delete (fewer.visions[0]!.groups as Record<string, unknown>)["feel"]
    expect(await refused(aGroupEvaluation({ runs: [fewer] }))).toContain("feel")

    const marked = aGroupRun("A")
    ;(marked.visions[0]!.groups["look"] as Record<string, unknown>)["versus"] = "better"
    expect(await refused(aGroupEvaluation({ runs: [marked] }))).toContain("versus")

    const criterion = aGroupRun("A")
    ;(criterion.visions[0] as Record<string, unknown>)["criteria"] = criteria(500)
    expect(await refused(aGroupEvaluation({ runs: [criterion] }))).toContain("criteria")
  })

  test("reads as 15 criteria for every mean: a criterion has its group's score, and a group counts once for each criterion in it", async () => {
    const byGroup = { look: 100, arrangement: 700, adapts: 300, feel: 500, brief: 900 }
    const run = aGroupRun("A", (id) => byGroup[id as keyof typeof byGroup])
    const scored = (await decoded(aGroupEvaluation({ runs: [run] }))).runs[0]!
    const vision = scored.visions[0]!
    expect(criterionScore(vision, "contrast")).toBe(100)
    expect(criterionScore(vision, "density")).toBe(700)
    expect(criterionScore(vision, "motion")).toBe(500)
    expect(criterionMean(scored, "brief-fit")).toBe(900)
    // 2 criteria in Look and in Adapts and in Brief, 6 in Layout and 3 in Feel.
    const expected = (2 * 100 + 6 * 700 + 2 * 300 + 3 * 500 + 2 * 900) / 15
    expect(visionMean(vision)).toBeCloseTo(expected, 9)
    expect(runMean(scored)).toBeCloseTo(expected, 9)
    expect(groupMean(scored, "arrangement")).toBe(700)
  })
})

describe("the means", () => {
  const evaluation = async (run: ReturnType<typeof aRun>) =>
    (await decoded(anEvaluation({ runs: [run] }))).runs[0]!

  test("a run's score is the mean of its 15 criterion means and of all 75 values", async () => {
    const run = aRun("A", (id) => 50 * ((CRITERION_IDS.indexOf(id as never) * 7) % 21))
    run.visions[3]!.criteria = criteria(
      (id) => 50 * ((CRITERION_IDS.indexOf(id as never) * 3) % 21),
    )
    const scored = await evaluation(run)
    const values = scored.visions.flatMap((vision) =>
      CRITERION_IDS.map((id) => criterionScore(vision, id) ?? 0),
    )
    expect(values).toHaveLength(75)
    const ofValues = values.reduce((sum, value) => sum + value, 0) / 75
    const ofCriteria =
      CRITERION_IDS.reduce((sum, id) => sum + (criterionMean(scored, id) ?? 0), 0) / 15
    expect(runMean(scored)).toBe(ofValues)
    expect(runMean(scored)).toBeCloseTo(ofCriteria, 9)
  })
})

describe("a reference site", () => {
  const aReference = (overrides: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    rubric: WEB_RUBRIC,
    link: "https://example.com/",
    scores: Object.fromEntries(CRITERION_IDS.map((id) => [id, 800])),
    mean: 800,
    description: "A calm product site with one accent colour and a strong type scale.",
    ...overrides,
  })
  const decodeRef = (value: unknown) => decodeReference("site.json", JSON.stringify(value))

  test("holds the link, the 15 scores, their mean and a description", async () => {
    const reference = await Effect.runPromise(decodeRef(aReference()))
    expect(reference.link).toBe("https://example.com/")
    expect(Object.keys(reference.scores)).toHaveLength(15)
    // Seven scores of 850 and eight of 750 add to 11,950: a mean of 796.67 is stored rounded.
    const uneven = aReference({
      scores: Object.fromEntries(CRITERION_IDS.map((id, index) => [id, index < 7 ? 850 : 750])),
      mean: 797,
    })
    expect((await Effect.runPromise(decodeRef(uneven))).mean).toBe(797)
    expect((await failure(decodeRef({ ...uneven, mean: 796 }))).message).toContain("mean")
  })
})
