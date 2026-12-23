import { describe, expect, test } from "bun:test"

import { scoreReview, SCORECARD_REQUEST } from "../src/council/scorecard.ts"

const criteria = [
  { text: "lexes", blocking: true, dimension: "behavior" },
  { text: "reads well", blocking: false, dimension: "style" },
] as const

const card = (value: unknown) => `What I checked.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\`\n`
const scored = (scores: ReadonlyArray<readonly [number, number]>, serious = false) =>
  card({
    criteria: scores.map(([criterion, score]) => ({ criterion, score, evidence: "src/a.ts:1" })),
    problems: serious ? [{ serious, where: "src/a.ts:3", what: "loses a token" }] : [],
  })

describe("a review's scorecard", () => {
  test("the example in the request is a card that can be read", () => {
    const example = scoreReview([criteria[0]], SCORECARD_REQUEST.join("\n"))
    expect(example).toEqual({ verdict: "blocked", score: 850, unscored: [], serious: 1 })
  })

  test.each([
    [
      "every criterion scored",
      scored([
        [1, 900],
        [2, 700],
      ]),
      "pass",
      800,
    ],
    [
      "a serious problem, whatever the score",
      scored(
        [
          [1, 1000],
          [2, 1000],
        ],
        true,
      ),
      "blocked",
      1000,
    ],
    [
      "a blocking criterion under 500",
      scored([
        [1, 450],
        [2, 1000],
      ]),
      "blocked",
      725,
    ],
    [
      "a low score on one that does not block",
      scored([
        [1, 1000],
        [2, 0],
      ]),
      "pass",
      500,
    ],
    ["a criterion nobody could check", scored([[1, 900]]), "incomplete", 900],
  ])("%s", (_, answer, verdict, score) => {
    expect(scoreReview(criteria, answer)).toMatchObject({ verdict, score })
  })

  test.each([
    ["no card", "Looks fine to me."],
    [
      "a criterion the work does not have",
      scored([
        [1, 900],
        [3, 900],
      ]),
    ],
    [
      "one criterion scored twice",
      scored([
        [1, 100],
        [1, 900],
      ]),
    ],
    [
      "a score outside the steps",
      scored([
        [1, 910],
        [2, 900],
      ]),
    ],
    [
      "no evidence",
      card({ criteria: [{ criterion: 1, score: 900, evidence: " " }], problems: [] }),
    ],
  ])("counts as no score: %s", (_, answer) => {
    expect(scoreReview(criteria, answer)).toEqual({
      verdict: "incomplete",
      unscored: [1, 2],
      serious: 0,
    })
  })

  test("the last block counts, not one quoted earlier in the answer", () => {
    const answer = `${scored([
      [1, 1000],
      [2, 1000],
    ])}\n${scored([
      [1, 0],
      [2, 0],
    ])}`
    expect(scoreReview(criteria, answer)).toMatchObject({ verdict: "blocked", score: 0 })
  })
})
