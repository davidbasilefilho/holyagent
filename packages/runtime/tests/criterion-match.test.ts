import { describe, expect, test } from "bun:test"

import { matchCriterion } from "@holyagent/core/domain/criterion-match.ts"

const texts = [
  "Each of the six items has a verdict with file evidence",
  "Read-only in the repository",
  "The report ends with an evidence block",
]
const candidates = texts.map((item) => ({ item, forms: [item] }))

describe("matchCriterion", () => {
  test("a key that adds words after a criterion still names it", () => {
    expect(matchCriterion("Read-only in the repository, checked with git status", candidates)).toBe(
      texts[1],
    )
  })

  test("a key that names another path or number than the criterion names nothing", () => {
    const paths = [{ item: "out", forms: ["The output exists at /tmp/run-1/out.txt"] }]
    expect(matchCriterion("the output exists at /tmp/run-1/other.txt", paths)).toBeUndefined()
    expect(matchCriterion("the output is at /tmp/run-1/out.txt", paths)).toBe("out")
    expect(matchCriterion("the output was written at version 7", paths)).toBeUndefined()
  })

  test("a key that shares one word, or too few of its own, names nothing", () => {
    expect(matchCriterion("evidence", candidates)).toBeUndefined()
    expect(
      matchCriterion("a long note about verdicts, plans, notes and misc extras", candidates),
    ).toBeUndefined()
  })
})
