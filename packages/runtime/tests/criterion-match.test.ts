import { describe, expect, test } from "bun:test"

import {
  contentWords,
  matchCriterion,
  sharesStart,
} from "@holyagent/core/domain/criterion-match.ts"

const texts = [
  "Each of the six items has a verdict with file evidence",
  "Read-only in the repository",
  "The report ends with an evidence block",
]
const candidates = texts.map((item) => ({ item, forms: [item] }))

describe("matchCriterion", () => {
  test("a key that starts one criterion names it, and a key that starts several names none", () => {
    expect(matchCriterion("Each of the six items", candidates)).toBe(texts[0])
    expect(matchCriterion("The", candidates)).toBeUndefined()
    expect(
      matchCriterion("Parser", [
        { item: "Parser: a", forms: ["Parser: a"] },
        { item: "Parser: b", forms: ["Parser: b"] },
      ]),
    ).toBeUndefined()
  })

  test("a key that adds words after a criterion still names it", () => {
    expect(matchCriterion("Read-only in the repository, checked with git status", candidates)).toBe(
      texts[1],
    )
  })

  test("a key names the criterion that holds most of its content words, by a margin", () => {
    expect(matchCriterion("six verdicts backed by file evidence", candidates)).toBe(texts[0])
    expect(
      matchCriterion("nothing in the repository was written", [
        { item: "No writes in the repository", forms: ["No writes in the repository"] },
        { item: "Tests cover the repository", forms: ["Tests cover the repository"] },
      ]),
    ).toBeUndefined()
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

  test("each form of a candidate counts, and the same input gives the same answer", () => {
    const folded = [
      { item: "x", forms: ["Alpha beta gamma delta", "alpha beta gamma delta (rewritten)"] },
    ]
    expect(matchCriterion("alpha beta gamma", folded)).toBe("x")
    expect(matchCriterion("alpha beta gamma", folded)).toBe("x")
  })
})

describe("sharesStart and contentWords", () => {
  test("a start ends at a word boundary and needs letters and some length", () => {
    expect(sharesStart("parse", "parser")).toBe(false)
    expect(sharesStart("parser", "parser handles nesting")).toBe(true)
    expect(sharesStart("ok", "ok then")).toBe(false)
    expect(sharesStart("1234", "1234 items")).toBe(false)
  })

  test("content words drop stop words and fold plurals and endings", () => {
    expect([...contentWords("The tests are checking the checks")].sort()).toEqual(["check", "test"])
  })
})
