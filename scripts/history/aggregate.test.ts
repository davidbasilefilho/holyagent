import { describe, expect, test } from "bun:test"

import { buildRows, fixTargets, revertTargets } from "./aggregate.ts"
import type { RawPull, RowInput } from "./aggregate.ts"
import { DEFINITIONS } from "./schema.ts"
import { aBaseline, anIntent, aRow, at } from "./testing.ts"

describe("revert rate", () => {
  const rows = [
    aRow(1, { mergedAt: at(3) }),
    aRow(2, { mergedAt: at(5), revertOf: 1 }),
    aRow(3, { mergedAt: at(3) }),
    aRow(4, { mergedAt: at(19), revertOf: 3 }),
  ]

  test("a revert within 14 days counts and a later one does not", () => {
    const { before } = aBaseline(rows).aggregates
    expect(before.revert).toEqual({ matured: 3, immature: 0, events: 1, rate: 0.3333 })
  })
})

describe("fix follow-up", () => {
  const rows = [
    aRow(1, { mergedAt: at(1), files: ["a", "b", "c"] }),
    aRow(2, { mergedAt: at(2), files: ["c"] }),
    aRow(3, { mergedAt: at(3), titleType: "fix", files: ["a", "b"] }),
    aRow(4, { mergedAt: at(4), titleType: "fix", files: ["c"] }),
    aRow(5, { mergedAt: at(30), titleType: "fix", files: ["c"] }),
    aRow(6, { mergedAt: at(5), files: ["a"] }),
    aRow(7, { mergedAt: at(6), titleType: "fix", files: ["a"], revertOf: 6 }),
    aRow(8, { mergedAt: at(7), titleType: "fix", files: null }),
  ]

  test("a fix follows the earlier pull request that shares most of its files, the latest on a tie", () => {
    expect(fixTargets(rows, DEFINITIONS)).toEqual(
      new Map([
        [3, 1],
        [4, 2],
      ]),
    )
  })
})

describe("Intents", () => {
  const rows = [
    aRow(1, { mergedAt: at(2), intentId: "i0" }),
    aRow(2, { mergedAt: at(2), intentId: "i1" }),
    aRow(3, { mergedAt: at(3), intentId: "i1" }),
    aRow(4, { mergedAt: at(5), intentId: "i2" }),
    aRow(5, { mergedAt: at(12), intentId: "i2" }),
  ]
  const intents = [
    anIntent("i0", { createdAt: "2026-11-01T00:00:00Z", recordedPulls: 1, reviewerAssignments: 0 }),
    anIntent("i1", { createdAt: at(1), recordedPulls: 2, reviewerAssignments: 3 }),
    anIntent("i2", { createdAt: at(1), recordedPulls: 2, reviewerAssignments: 1 }),
    anIntent("i3", { createdAt: at(2), recordedPulls: 0 }),
    anIntent("i4", { createdAt: at(2), recordedPulls: 2 }),
  ]

  test("an Intent counts on the side of its latest merge, whatever side its earlier pull requests are on", () => {
    const { before, after } = aBaseline(rows, intents).aggregates
    expect(before.prsPerIntent).toEqual({ n: 2, median: 1.5, mean: 1.5 })
    expect(before.reviewerAssignmentsPerIntent).toEqual({ n: 2, median: 1.5, mean: 1.5 })
    expect(after.prsPerIntent).toEqual({ n: 1, median: 2, mean: 2 })
    expect(after.reviewerAssignmentsPerIntent).toEqual({ n: 1, median: 1, mean: 1 })
  })
})

const aPull = (number: number, overrides: Partial<RawPull> = {}): RawPull => ({
  number,
  title: `:tada: feat: change ${number}`,
  body: "",
  base: "dev",
  head: `feat/change-${number}`,
  createdAt: at(1, 9),
  mergedAt: at(1, 12),
  mergeCommit: number.toString(16).padStart(40, "0"),
  commits: 1,
  changedFiles: 1,
  additions: 3,
  deletions: 1,
  commitList: [
    { sha: `c${number}`.padEnd(40, "0"), authorDate: at(1, 10), parents: 1, message: "work" },
  ],
  fileList: ["src/a.ts"],
  runs: [],
  reviews: 0,
  reviewComments: 0,
  ...overrides,
})

const inputOf = (pulls: ReadonlyArray<RawPull>, extra: Partial<RowInput> = {}): RowInput => ({
  pulls,
  known: pulls.map((pull) => ({
    number: pull.number,
    base: pull.base,
    head: pull.head,
    mergeCommit: pull.mergeCommit,
  })),
  baseCommits: [],
  links: [],
  definitions: DEFINITIONS,
  ...extra,
})

describe("rows from the sources", () => {
  test("the first commit is the earliest author date, merge commits have two parents, generated files are left out", () => {
    const [row] = buildRows(
      inputOf([
        aPull(1, {
          commits: 3,
          commitList: [
            { sha: "a".repeat(40), authorDate: at(1, 11), parents: 1, message: "b" },
            { sha: "b".repeat(40), authorDate: at(1, 9), parents: 1, message: "a" },
            { sha: "c".repeat(40), authorDate: at(1, 10), parents: 2, message: "Merge" },
          ],
          changedFiles: 4,
          fileList: ["src/z.ts", "packages/x/dist/a.js", "package.json", "src/a.ts"],
        }),
      ]),
    )
    expect(row?.firstCommitAt).toBe(at(1, 9))
    expect(row?.mergeCommits).toBe(1)
    expect(row?.files).toEqual(["src/a.ts", "src/z.ts"])
  })

  test("CI runs count only the registered workflow's finished runs while the pull request was open", () => {
    const run = (name: string, conclusion: string | null, createdAt: string) => ({
      name,
      conclusion,
      createdAt,
    })
    const [row] = buildRows(
      inputOf([
        aPull(1, {
          runs: [
            run("Validation", "success", at(1, 10)),
            run("Validation", "failure", at(1, 11)),
            run("Validation", "cancelled", at(1, 11)),
            run("Designbench", "failure", at(1, 11)),
            run("Validation", "failure", at(1, 8)),
          ],
        }),
        aPull(2, { runs: [run("Designbench", "success", at(1, 10))] }),
      ]),
    )
    expect([row?.ciRuns, row?.ciFailed]).toEqual([2, 1])
    const none = buildRows(
      inputOf([
        aPull(2, { runs: [{ name: "Designbench", conclusion: "success", createdAt: at(1, 10) }] }),
      ]),
    )
    expect([none[0]?.ciRuns, none[0]?.ciFailed]).toEqual([null, null])
  })

  test("a pull request is stacked when another one, of any state, was based on its branch", () => {
    const input = inputOf([aPull(1), aPull(2)])
    const rows = buildRows({
      ...input,
      known: [
        ...input.known,
        { number: 9, base: "feat/change-1", head: "feat/other", mergeCommit: null },
      ],
    })
    expect(rows.map((row) => row.stacked)).toEqual([true, false])
  })
})

describe("revert detection", () => {
  const target = aPull(10, { mergeCommit: "1234567890abcdef".padEnd(40, "0") })

  test("a trailer in the pull request's own commit names the pull request that owns the sha", () => {
    const revert = aPull(11, {
      commitList: [
        {
          sha: "f".repeat(40),
          authorDate: at(2),
          parents: 1,
          message: "Revert it\n\nThis reverts commit 1234567890abcdef.",
        },
      ],
    })
    expect(revertTargets(inputOf([target, revert])).get(11)).toBe(10)
  })

  test("a trailer that names a commit of the same pull request is not a revert of another", () => {
    const own = aPull(11, {
      commitList: [
        { sha: "e".repeat(40), authorDate: at(1), parents: 1, message: "x" },
        {
          sha: "d".repeat(40),
          authorDate: at(2),
          parents: 1,
          message: `This reverts commit ${"e".repeat(40)}`,
        },
      ],
    })
    expect(revertTargets(inputOf([target, own])).size).toBe(0)
  })
})
