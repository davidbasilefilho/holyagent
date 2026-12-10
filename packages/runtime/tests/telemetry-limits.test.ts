import { expect, test } from "bun:test"

import {
  MAX_MACHINES,
  MAX_RUN_FILES,
  MAX_TOTAL_BYTES,
  treeProblem,
  withinTotal,
} from "../src/telemetry/limits.ts"

const listing = (...sizes: ReadonlyArray<number>) =>
  sizes
    .map(
      (size, index) =>
        `100644 blob ${"a".repeat(40)} ${String(size).padStart(7)}\tevents/x/${index}.jsonl\0`,
    )
    .join("")

test("files are taken in order while they fit the total, and the rest is left out with a warning", () => {
  const sizes = new Map([
    ["a", MAX_TOTAL_BYTES / 2],
    ["b", MAX_TOTAL_BYTES / 2],
    ["c", 1],
  ])
  const found = withinTotal(["a", "b", "c"], (name) => sizes.get(name) ?? 0)
  expect(found.kept).toEqual(["a", "b"])
  expect(found.warnings).toHaveLength(1)
  expect(found.warnings[0]).toContain("1 run files")
  expect(withinTotal(["a"], () => 5).warnings).toEqual([])
})

test("a remote's events folder over the byte or file limit is a problem, and one within them is not", () => {
  expect(treeProblem(listing(10, 20, 30))).toBeUndefined()
  expect(treeProblem(listing(MAX_TOTAL_BYTES, 1))).toContain("bytes")
  const many = Array.from({ length: MAX_RUN_FILES + MAX_MACHINES + 1 }, () => 1)
  expect(treeProblem(listing(...many))).toContain("files")
  expect(treeProblem("")).toBeUndefined()
})
