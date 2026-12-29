import { describe, expect, test } from "bun:test"

import { acceptanceFrom } from "@holyagent/core/api/report.ts"
import { matchCriterion } from "@holyagent/core/domain/criterion-match.ts"
import { Array as Arr, Effect, Result } from "effect"

import { assignment } from "./fixtures.ts"

const ITEMS = "Each of the six items has a verdict with file evidence"
const READ_ONLY = "Read-only in the repository"

/** The support each criterion and label gets from an evidence block, or what is left without one. */
const supported = (
  criteria: readonly [string, ...string[]],
  evidence: ReadonlyArray<string>,
  block: string,
) => {
  const work = assignment({
    criteria: Arr.map(criteria, (text) => ({
      text,
      blocking: true,
      dimension: "behavior" as const,
    })),
    evidence,
  })
  const result = Effect.runSync(
    Effect.result(acceptanceFrom(work, `Built it.\n\nevidence:\n${block}`, "ok", false)),
  )
  if (Result.isFailure(result))
    return [...criteria, ...evidence].filter((key) => result.failure.detail.includes(`"${key}"`))
  return Object.fromEntries([
    ...result.success.criteria.map(({ criterion, support }) => [criterion, support]),
    ...result.success.evidence.map(({ label, support }) => [label, support]),
  ])
}

describe("the evidence block of a report", () => {
  const BOTH = [ITEMS, READ_ONLY] as const
  const NETWORK = ["Handles errors", "Handles errors: network"] as const
  const PARSER = ["Parser: handles nesting", "Parser: rejects junk"] as const

  test.each<
    readonly [
      string,
      readonly [string, ...string[]],
      ReadonlyArray<string>,
      string,
      Record<string, string> | ReadonlyArray<string>,
    ]
  >([
    [
      "a criterion by its text, whatever the markers, case and punctuation around it",
      ["parses"],
      ["repo standards"],
      "- [blocking] Parses  (behavior): ran it\n1. **Repo_standards.**: kept",
      { parses: "ran it", "repo standards": "kept" },
    ],
    ["not by another word", ["parses"], [], "- parse: ran it", ["parses"]],
    [
      "by its number, also with the criterion restated",
      BOTH,
      [],
      "- criterion 1: six\n- #2 (Read-only): no writes",
      { [ITEMS]: "six", [READ_ONLY]: "no writes" },
    ],
    ["not by a number no criterion has", BOTH, [], "- 1: ok\n- 7: ok", [READ_ONLY]],
    [
      "by its start or its meaning",
      BOTH,
      [],
      "- Each of the six items: yes\n- the repository was read-only throughout: held",
      { [ITEMS]: "yes", [READ_ONLY]: "held" },
    ],
    [
      "not by words that fit two",
      BOTH,
      [],
      "- evidence about the repository: seen\n- 1: ok",
      [READ_ONLY],
    ],
    [
      "by the longer text when one starts with the other",
      NETWORK,
      [],
      "- Handles errors: network: retried",
      ["Handles errors"],
    ],
    ["not by a label two criteria share", PARSER, [], "- Parser: ok", PARSER],
    [
      "by a label that is also an evidence label",
      ["Autocompact: the text still fits"],
      ["autocompact"],
      "- Autocompact: held",
      { "Autocompact: the text still fits": "held", autocompact: "held" },
    ],
    [
      "with the list below its key line as support",
      ["parses"],
      ["tests"],
      "parses:\n- ran it\n- exit 0\n- tests:\n  - 12 pass",
      { parses: "ran it; exit 0", tests: "12 pass" },
    ],
    ["without support from marks alone", ["parses"], [], "- **parses:** ---", ["parses"]],
    ["without support from text further down", ["parses"], [], "parses:\n\n- ran it", ["parses"]],
  ])("names %s", (_label, criteria, evidence, block, expected) => {
    expect(supported(criteria, evidence, block)).toEqual(expected)
  })

  test("a key that names another path or number than the criterion names nothing", () => {
    const paths = [{ item: "out", forms: ["The output exists at /tmp/run-1/out.txt"] }]
    expect(matchCriterion("the output exists at /tmp/run-1/other.txt", paths)).toBeUndefined()
    expect(matchCriterion("the output is at /tmp/run-1/out.txt", paths)).toBe("out")
    expect(matchCriterion("the output was written at version 7", paths)).toBeUndefined()
  })
})
