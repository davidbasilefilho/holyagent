import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { REPOSITORY_ROOT } from "./assets.ts"
import { CRITERIA, CRITERION_IDS, MAX_SCORE, renderRubric, WEB_RUBRIC } from "./rubrics/web-v1.ts"
import {
  criterionMean,
  decodeEvaluation,
  decodeReference,
  REFERENCE_RULE,
  runMean,
  visionMean,
  type Evaluation,
  patternCounts,
  GROUP_IDS,
  GROUPS,
  groupOf,
  scoreToStars,
  starsToScore,
  VERSUS,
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

describe("the web rubric", () => {
  test("has 15 distinct criteria, each with a 0, a 500 and a 1000 anchor", () => {
    expect(CRITERIA).toHaveLength(15)
    expect(new Set(CRITERION_IDS).size).toBe(15)
    for (const criterion of CRITERIA) {
      expect(criterion.anchors[0].length, criterion.id).toBeGreaterThan(0)
      expect(criterion.anchors[500].length, criterion.id).toBeGreaterThan(0)
      expect(criterion.anchors[1000].length, criterion.id).toBeGreaterThan(0)
    }
  })

  test("prints each criterion with its three anchors for the judge prompt", () => {
    const text = renderRubric()
    for (const criterion of CRITERIA) {
      expect(text).toContain(`### ${criterion.id} (${criterion.label})`)
      expect(text).toContain(`- 500: ${criterion.anchors[500]}`)
    }
    expect(text).toContain(WEB_RUBRIC)
    expect(text).toContain(`from 0 to ${MAX_SCORE}`)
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

  test("counts the design patterns that element notes name, across visions and runs", async () => {
    const noted = (pattern: string) => ({
      element: "Task list",
      criterion: "design-system",
      note: "Every row sits in its own card, though the list reads as one surface.",
      pattern,
    })
    const runs = [aRun("A"), aRun("B")]
    runs[0]!.visions[0] = {
      ...runs[0]!.visions[0]!,
      elementNotes: [noted("cards-everywhere")],
    } as never
    runs[0]!.visions[1] = {
      ...runs[0]!.visions[1]!,
      elementNotes: [noted("decorative-type")],
    } as never
    runs[1]!.visions[2] = {
      ...runs[1]!.visions[2]!,
      elementNotes: [noted("cards-everywhere")],
    } as never
    const evaluation = await decoded(anEvaluation({ runs }))
    expect(patternCounts(evaluation)).toEqual([
      ["cards-everywhere", 2],
      ["decorative-type", 1],
    ])
    const bad = aRun("A")
    bad.visions[0] = { ...bad.visions[0]!, elementNotes: [noted("not a name!")] } as never
    expect((await failure(decode(anEvaluation({ runs: [bad] }))))._tag).toBe("RecordInvalid")
  })

  test("lets a note answer a point of another evaluator by id or criterion, with the passage selected", async () => {
    const run = aRun("A")
    const reply = {
      element: "Timeline",
      criterion: "layout",
      note: "The overlap only shows while dragging, so this is smaller than the judge says.",
      about: { evaluator: "judge", noteId: "A1-2", quote: "blocks overlap at 375 px" },
    }
    run.visions[0] = {
      ...run.visions[0]!,
      elementNotes: [
        { ...reply, id: "h-1" },
        { ...reply, id: "h-2", about: { evaluator: "judge", criterion: "spacing" } },
      ],
    } as never
    const evaluation = await decoded(
      anEvaluation({ runs: [run], evaluator: { kind: "human", id: "david" } }),
    )
    expect(evaluation.runs[0]?.visions[0]?.elementNotes[0]?.about?.quote).toBe(
      "blocks overlap at 375 px",
    )
    const pointless = aRun("A")
    pointless.visions[0] = {
      ...pointless.visions[0]!,
      elementNotes: [{ ...reply, about: { evaluator: "judge" } }],
    } as never
    expect((await failure(decode(anEvaluation({ runs: [pointless] })))).message).toContain(
      "names the point",
    )
    const twice = aRun("A")
    twice.visions[0] = {
      ...twice.visions[0]!,
      elementNotes: [
        { ...reply, id: "x" },
        { ...reply, id: "x" },
      ],
    } as never
    expect((await failure(decode(anEvaluation({ runs: [twice] })))).message).toContain("used once")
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

  test("refuses a vision that misses a criterion, adds one or numbers itself outside 1 to 5", async () => {
    const missing = aRun("A")
    delete (missing.visions[2]!.criteria as Record<string, unknown>)["motion"]
    expect((await failure(decode(anEvaluation({ runs: [missing] })))).message).toContain("motion")

    const extra = aRun("A")
    ;(extra.visions[0]!.criteria as Record<string, unknown>)["delight"] = { score: 1, note: "x" }
    expect((await failure(decode(anEvaluation({ runs: [extra] })))).message).toContain("delight")

    const sixth = { runId: "A", visions: [1, 2, 3, 4, 6].map((n) => aVision(n)) }
    expect((await failure(decode(anEvaluation({ runs: [sixth] })))).message).toContain(
      "between 1 and 5",
    )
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

  test("refuses an excess key at every level", async () => {
    const topLevel = await failure(decode(anEvaluation({ extra: 1 })))
    expect(topLevel.message).toContain("extra")

    const evaluator = await failure(
      decode(anEvaluation({ evaluator: { kind: "judge", id: "j", model: "x" } })),
    )
    expect(evaluator.message).toContain("model")

    const run = aRun("A")
    ;(run.visions[0] as Record<string, unknown>)["screenshot"] = "a.png"
    expect((await failure(decode(anEvaluation({ runs: [run] })))).message).toContain("screenshot")

    const score = aRun("A")
    ;(score.visions[0]!.criteria["layout"] as Record<string, unknown>)["weight"] = 2
    expect((await failure(decode(anEvaluation({ runs: [score] })))).message).toContain("weight")

    const note = aRun("A")
    note.visions[0]!.elementNotes = [
      { element: "e", criterion: "layout", note: "n", colour: "red" },
    ] as never
    expect((await failure(decode(anEvaluation({ runs: [note] })))).message).toContain("colour")
  })

  test("refuses another rubric, another category and an unknown evaluator kind", async () => {
    const refused = async (change: Record<string, unknown>) =>
      (await failure(decode(anEvaluation(change)))).message
    expect(await refused({ rubric: "web-v2" })).toContain('["rubric"]')
    expect(await refused({ category: "print" })).toContain('["category"]')
    expect(await refused({ category: "tui" })).toContain("tui-v1 rubric")
    expect(await refused({ rubric: "tui-v1" })).toContain("web-v1 rubric")
    expect(await refused({ evaluator: { kind: "model", id: "j" } })).toContain('["kind"]')
  })

  test("refuses an element note on an unknown criterion, an unknown width or a region without one width", async () => {
    const withNote = (elementNote: Record<string, unknown>) => {
      const run = aRun("A")
      run.visions[0]!.elementNotes = [{ element: "e", note: "n", ...elementNote }] as never
      return anEvaluation({ runs: [run] })
    }
    const refused = async (elementNote: Record<string, unknown>) =>
      (await failure(decode(withNote(elementNote)))).message
    expect(await refused({ criterion: "delight" })).toContain('["criterion"]')
    expect(await refused({ criterion: "layout", widths: [320] })).toContain('["widths"][0]')
    expect(await refused({ criterion: "layout", widths: [] })).toContain('["widths"]')
    const region = { x: 0, y: 0, width: 10, height: 10 }
    expect((await failure(decode(withNote({ criterion: "layout", region })))).message).toContain(
      "one width",
    )
    expect(
      (await failure(decode(withNote({ criterion: "layout", region, widths: [375, 768] }))))
        .message,
    ).toContain("one width")
    await decoded(withNote({ criterion: "layout", region, widths: [375] }))
  })

  test("a terminal evaluation is scored on tui-v1, and its notes name terminal sizes, not widths", async () => {
    const withNote = (elementNote: Record<string, unknown>) => {
      const run = aRun("A")
      run.visions[0]!.elementNotes = [{ element: "e", note: "n", ...elementNote }] as never
      return anEvaluation({ category: "tui", rubric: "tui-v1", runs: [run] })
    }
    const region = { x: 0, y: 0, width: 10, height: 10 }
    const note = (await decoded(withNote({ criterion: "layout", sizes: ["80x24", "160x50"] })))
      .runs[0]?.visions[0]?.elementNotes[0]
    expect(note?.sizes).toEqual(["80x24", "160x50"])
    await decoded(withNote({ criterion: "layout", region, sizes: ["120x40"] }))
    const refused = async (elementNote: Record<string, unknown>) =>
      (await failure(decode(withNote(elementNote)))).message
    expect(await refused({ criterion: "layout", sizes: ["80"] })).toContain('["sizes"][0]')
    expect(await refused({ criterion: "layout", sizes: [] })).toContain('["sizes"]')
    expect(await refused({ criterion: "layout", widths: [375], sizes: ["80x24"] })).toContain(
      "not both",
    )
    expect(await refused({ criterion: "layout", region, sizes: ["80x24", "120x40"] })).toContain(
      "one capture",
    )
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

  test("a judge and a rule give evidence for every score, and a human may leave it empty", async () => {
    const bare = { runs: [{ ...aRun("A"), visions: [1, 2, 3, 4, 5].map((n) => aVision(n)) }] }
    bare.runs[0]!.visions[0]!.criteria = criteria(500, "")
    for (const kind of ["judge", "rule"]) {
      const error = await failure(decode(anEvaluation({ ...bare, evaluator: { kind, id: "e" } })))
      expect(error.message).toContain("evidence")
    }
    const human = await decoded(anEvaluation({ ...bare, evaluator: { kind: "human", id: "ana" } }))
    expect(human.evaluator.kind).toBe("human")
    const twoLines = aRun("A")
    twoLines.visions[0]!.criteria = criteria(500, "one\ntwo")
    expect(
      (
        await failure(
          decode(anEvaluation({ runs: [twoLines], evaluator: { kind: "human", id: "ana" } })),
        )
      ).message,
    ).toContain("one line")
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

  test("are five, and every criterion of the judge's rubric is in exactly one of them", () => {
    expect(GROUPS.map((group) => group.id)).toEqual([
      "look",
      "arrangement",
      "adapts",
      "feel",
      "brief",
    ])
    expect(GROUPS.flatMap((group) => group.criteria).toSorted()).toEqual(
      [...CRITERION_IDS].toSorted(),
    )
    expect(groupOf("contrast")).toBe("look")
    expect(groupOf("density")).toBe("arrangement")
    expect(groupOf("layout")).toBe("arrangement")
    expect(groupOf("data-feedback")).toBe("feel")
    expect(groupOf("arrangement")).toBe("arrangement")
    expect(groupOf("taste")).toBeUndefined()
  })

  test("are carried by a human evaluation with a score and a worse, equal or better mark each", async () => {
    expect(VERSUS).toEqual(["worse", "equal", "better"])
    const evaluation = await decoded(groupedEvaluation())
    expect(evaluation.runs[0]?.visions[0]?.groups?.arrangement).toEqual({
      score: 600,
      versus: "equal",
    })
  })

  test("refuse a group that is missing, has no mark or marks something else than worse, equal or better", async () => {
    const withGroups = (groups: Record<string, unknown>) => {
      const visions = [1, 2, 3, 4, 5].map((n) => ({ ...groupedVision(n), groups }))
      return groupedEvaluation(visions as never)
    }
    const { feel: _feel, ...fewer } = groupScores()
    expect((await failure(decode(withGroups(fewer)))).message).toContain('["feel"]')
    expect(
      (await failure(decode(withGroups({ ...groupScores(), feel: { score: 600 } })))).message,
    ).toContain('["versus"]')
    expect(
      (
        await failure(
          decode(withGroups({ ...groupScores(), feel: { score: 600, versus: "same" } })),
        )
      ).message,
    ).toContain('["versus"]')
  })

  test("must agree with the criteria: each criterion carries the score of its group", async () => {
    const vision = groupedVision(1)
    vision.criteria["motion"] = { score: 100, note: "" }
    const error = await failure(
      decode(groupedEvaluation([vision, ...[2, 3, 4, 5].map((n) => groupedVision(n))])),
    )
    expect(error.message).toContain("score of its group")
  })

  test("belong to a human: a judge scores criteria only", async () => {
    const judge = anEvaluation({
      runs: [
        {
          runId: "A",
          visions: [1, 2, 3, 4, 5].map((n) => ({ ...aVision(n, 600), groups: groupScores() })),
        },
      ],
    })
    expect((await failure(decode(judge))).message).toContain("only a person scores by group")
  })

  test("take notes on a group as well as on a criterion", async () => {
    const run = {
      runId: "A",
      visions: [1, 2, 3, 4, 5].map((n) => ({
        ...groupedVision(n),
        elementNotes: n === 1 ? [{ element: "e", note: "n", criterion: "feel" }] : [],
      })),
    }
    const evaluation = await decoded(
      anEvaluation({ evaluator: { kind: "human", id: "ana" }, runs: [run] }),
    )
    expect(evaluation.runs[0]?.visions[0]?.elementNotes[0]?.criterion).toBe("feel")
    run.visions[0]!.elementNotes = [{ element: "e", note: "n", criterion: "delight" }]
    expect(
      (
        await failure(
          decode(anEvaluation({ evaluator: { kind: "human", id: "ana" }, runs: [run] })),
        )
      ).message,
    ).toContain('["criterion"]')
  })

  test("keep the means of the criteria they were spread over", async () => {
    const evaluation = await decoded(groupedEvaluation())
    const run = evaluation.runs[0]
    expect(run === undefined ? 0 : runMean(run)).toBe(600)
  })
})

describe("the means", () => {
  const evaluation = async (run: ReturnType<typeof aRun>) =>
    (await decoded(anEvaluation({ runs: [run] }))).runs[0]!

  test("a vision's score is the mean of its 15 criteria and a criterion's is the mean over five visions", async () => {
    const run = aRun("A", (id) => (id === "layout" ? 1000 : 500))
    run.visions[0]!.criteria = criteria((id) => (id === "layout" ? 0 : 200))
    const scored = await evaluation(run)
    expect(visionMean(scored.visions[0]!)).toBeCloseTo(186.666_667, 5)
    expect(criterionMean(scored, "layout")).toBe(800)
    expect(criterionMean(scored, "motion")).toBe(440)
  })

  test("an unbuilt vision counts 0, so the denominator is always five", async () => {
    const run = aRun("A", 800)
    run.visions[4]!.criteria = criteria(0, "starter placeholder")
    const scored = await evaluation(run)
    expect(criterionMean(scored, "brief-fit")).toBe(640)
    expect(runMean(scored)).toBe(640)
  })

  test("a run's score is the mean of its 15 criterion means and of all 75 values", async () => {
    const run = aRun("A", (id) => 50 * ((CRITERION_IDS.indexOf(id as never) * 7) % 21))
    run.visions[3]!.criteria = criteria(
      (id) => 50 * ((CRITERION_IDS.indexOf(id as never) * 3) % 21),
    )
    const scored = await evaluation(run)
    const values = scored.visions.flatMap((vision) =>
      CRITERION_IDS.map((id) => vision.criteria[id].score),
    )
    expect(values).toHaveLength(75)
    const ofValues = values.reduce((sum, value) => sum + value, 0) / 75
    const ofCriteria = CRITERION_IDS.reduce((sum, id) => sum + criterionMean(scored, id), 0) / 15
    expect(runMean(scored)).toBe(ofValues)
    expect(runMean(scored)).toBeCloseTo(ofCriteria, 9)
  })
})

describe("the recorded rounds", () => {
  const read = (round: string) => {
    const path = join(REPOSITORY_ROOT, "benchmark", "rounds", round, "judge", "scores.json")
    return readFile(path, "utf8").then((text) => Effect.runPromise(decodeEvaluation(path, text)))
  }
  const byRun = (evaluation: Evaluation) =>
    Object.fromEntries(evaluation.runs.map((run) => [run.runId, run]))

  test("2026-12-web-2 decodes and scores 804 for the baseline and 644 for HolyAgent", async () => {
    const evaluation = await read("2026-12-web-2")
    expect(evaluation.evaluator.kind).toBe("judge")
    expect(evaluation.blinding).toEqual({ A: "baseline-web-r1", B: "holyagent-web-r1" })
    expect(evaluation.derivedFrom).toContain("judge/report.md")
    const runs = byRun(evaluation)
    expect(runMean(runs["baseline-web-r1"]!)).toBe(804)
    expect(runMean(runs["holyagent-web-r1"]!)).toBe(644)
    expect(
      runs["baseline-web-r1"]!.visions.map((vision) => Math.round(visionMean(vision))),
    ).toEqual([847, 753, 827, 753, 840])
    expect(
      runs["holyagent-web-r1"]!.visions.map((vision) => Math.round(visionMean(vision))),
    ).toEqual([820, 860, 820, 720, 0])
  })

  test("2026-12-web-2 keeps each criterion's mean as the judge's report scored it, times 100", async () => {
    const runs = byRun(await read("2026-12-web-2"))
    const expected: Record<string, [number, number]> = {
      "design-system": [840, 700],
      composition: [820, 620],
      layout: [780, 620],
      spacing: [800, 620],
      hierarchy: [800, 660],
      placement: [660, 560],
      density: [720, 560],
      contrast: [840, 660],
      responsiveness: [740, 620],
      interactivity: [840, 660],
      motion: [780, 600],
      accessibility: [780, 700],
      "data-feedback": [880, 680],
      "brief-fit": [860, 680],
      distinctness: [920, 720],
    }
    expect(Object.keys(expected).toSorted()).toEqual([...CRITERION_IDS].toSorted())
    for (const [id, [baseline, holyagent]] of Object.entries(expected)) {
      expect(criterionMean(runs["baseline-web-r1"]!, id as never), id).toBe(baseline)
      expect(criterionMean(runs["holyagent-web-r1"]!, id as never), id).toBe(holyagent)
    }
  })

  test("2026-12-web-1 decodes as a rule that scores every unrendered vision 0", async () => {
    const evaluation = await read("2026-12-web-1")
    expect(evaluation.evaluator).toEqual({ kind: "rule", id: "unrendered-zero" })
    expect(evaluation.runs.map((run) => runMean(run))).toEqual([0, 0])
  })

  test("each scored run is a run the round recorded", async () => {
    for (const round of ["2026-12-web-1", "2026-12-web-2"]) {
      const recorded = await Promise.all(
        ["baseline", "holyagent"].map(async (condition) => {
          const text = await readFile(
            join(REPOSITORY_ROOT, "benchmark", "rounds", round, condition, "manifest.json"),
            "utf8",
          )
          return (JSON.parse(text) as { runId: string }).runId
        }),
      )
      const scored = (await read(round)).runs.map((run) => run.runId)
      expect(scored.toSorted(), round).toEqual(recorded.toSorted())
    }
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

  test("refuses anything more than that: a screenshot, a style or an image is an excess key", async () => {
    for (const key of ["screenshot", "css", "fonts", "images", "notes"]) {
      const error = await failure(decodeRef(aReference({ [key]: "x" })))
      expect(error._tag).toBe("RecordInvalid")
      expect(error.message, key).toContain(key)
    }
  })

  test("refuses a missing or out-of-range score, a mean that is not theirs, a link that is not one and no description", async () => {
    const scores = (change: (all: Record<string, unknown>) => void) => {
      const all: Record<string, unknown> = Object.fromEntries(CRITERION_IDS.map((id) => [id, 800]))
      change(all)
      return aReference({ scores: all })
    }
    const motion = '["scores"]["motion"]'
    expect((await failure(decodeRef(scores((all) => delete all["motion"])))).message).toContain(
      motion,
    )
    expect((await failure(decodeRef(scores((all) => (all["motion"] = 1001))))).message).toContain(
      motion,
    )
    expect((await failure(decodeRef(scores((all) => (all["motion"] = 79.5))))).message).toContain(
      motion,
    )
    expect((await failure(decodeRef(aReference({ mean: 801 })))).message).toContain("mean")
    for (const link of ["not a link", "file:///etc/passwd"])
      expect((await failure(decodeRef(aReference({ link })))).message).toContain('["link"]')
    expect((await failure(decodeRef(aReference({ description: "" })))).message).toContain(
      '["description"]',
    )
  })

  test("the rule is written where references live", async () => {
    const readme = await readFile(
      join(REPOSITORY_ROOT, "benchmark", "references", "README.md"),
      "utf8",
    )
    expect(readme).toContain(REFERENCE_RULE)
  })
})
