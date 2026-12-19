import { describe, expect, test } from "bun:test"

import {
  aggregate,
  buildRows,
  fixTargets,
  mean,
  median,
  percentile,
  revertTargets,
  titleTypeOf,
} from "./aggregate.ts"
import type { RawPull, RowInput } from "./aggregate.ts"
import { DEFINITIONS } from "./schema.ts"
import { aBaseline, anIntent, aRow, at } from "./testing.ts"

describe("statistics", () => {
  test("median averages the two middle values and is null for none", () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNull()
  })

  test("the 90th percentile is the nearest rank", () => {
    expect(percentile([10, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0.9)).toBe(9)
    expect(percentile([5], 0.9)).toBe(5)
    expect(percentile([], 0.9)).toBeNull()
  })

  test("mean rounds to two decimals and is null for none", () => {
    expect(mean([1, 2, 2])).toBe(1.67)
    expect(mean([])).toBeNull()
  })
})

describe("title types", () => {
  test.each([
    [":wrench: fix(setup): keep the recorded answers", "fix"],
    [":tada: feat!: drop the old flag", "feat"],
    ["docs: update: the guide", "docs"],
    ["\u{1F527} fix(cli): handle a missing flag", "fix"],
    ['Revert ":tada: feat: add it (#12)"', "revert"],
    ["Document Pi Codex Conversion compatibility", null],
  ])("%s is %p", (title, type) => {
    expect(titleTypeOf(title)).toBe(type)
  })
})

describe("speed and the cut", () => {
  test("hours run from the first commit to the merge, and a pull request without a first commit is left out", () => {
    const rows = [
      aRow(1, { firstCommitAt: at(2, 10), mergedAt: at(2, 12) }),
      aRow(2, { firstCommitAt: at(3, 8), mergedAt: at(3, 9) }),
      aRow(3, { firstCommitAt: null, mergedAt: at(4, 9) }),
    ]
    const { before } = aBaseline(rows).aggregates
    expect(before.speed).toEqual({ n: 2, medianHours: 1.5, p90Hours: 2 })
    expect(before.prs).toBe(3)
  })

  test("a pull request merged at the cut is on the after side", () => {
    const rows = [aRow(1, { mergedAt: at(9, 23) }), aRow(2, { mergedAt: at(10, 0) })]
    const { aggregates } = aBaseline(rows)
    expect([aggregates.before.prs, aggregates.after.prs]).toEqual([1, 1])
    expect(aggregates.afterReadable).toBe(false)
  })

  test("the after side is readable from the registered number of pull requests", () => {
    const rows = Array.from({ length: DEFINITIONS.minAfterPrs }, (_, index) =>
      aRow(index + 1, { mergedAt: at(11, 1) }),
    )
    expect(aBaseline(rows).aggregates.afterReadable).toBe(true)
  })

  test("a side with no pull requests has null numbers, not zeros", () => {
    const { after } = aBaseline([aRow(1)]).aggregates
    expect(after.speed).toEqual({ n: 0, medianHours: null, p90Hours: null })
    expect(after.revert.rate).toBeNull()
    expect(after.mergeCommitsPerPr).toEqual({ n: 0, median: null, mean: null })
  })

  test("merge commits per pull request leave out a pull request whose commit list was cut short", () => {
    const rows = [
      aRow(1, { mergeCommits: 0 }),
      aRow(2, { mergeCommits: 3 }),
      aRow(3, { mergeCommits: null }),
    ]
    expect(aBaseline(rows).aggregates.before.mergeCommitsPerPr).toEqual({
      n: 2,
      median: 1.5,
      mean: 1.5,
    })
  })

  test("the stacked share counts the pull requests another one stacked on", () => {
    const rows = [aRow(1, { stacked: true }), aRow(2), aRow(3), aRow(4)]
    expect(aBaseline(rows).aggregates.before.stacked).toEqual({ stacked: 1, rate: 0.25 })
  })
})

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

  test("a pull request younger than the window is counted apart and enters no rate", () => {
    const { after } = aBaseline(rows).aggregates
    expect(after.revert).toEqual({ matured: 0, immature: 1, events: 0, rate: null })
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

  test("a fix more than the window after the pull request does not follow it, and a revert or a fix with unknown files follows none", () => {
    const targets = fixTargets(rows, DEFINITIONS)
    expect(targets.has(5)).toBe(false)
    expect(targets.has(7)).toBe(false)
    expect(targets.has(8)).toBe(false)
  })

  test("the rate is the share of pull requests a fix was attributed to", () => {
    const withTargets = rows.map((row) => ({
      ...row,
      fixOf: fixTargets(rows, DEFINITIONS).get(row.number) ?? null,
    }))
    const { before } = aBaseline(withTargets).aggregates
    expect(before.fixFollowUp).toEqual({ matured: 7, immature: 0, events: 2, rate: 0.2857 })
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

  test("Intents without a recorded pull request are counted apart, not as zero", () => {
    expect(aBaseline(rows, intents).aggregates.intents).toEqual({
      created: 4,
      withRows: 2,
      withoutRecordedPr: 1,
      withPrsOutsideRows: 1,
    })
  })

  test("pull requests an Intent recorded are counted beside those none recorded", () => {
    const mixed = [aRow(1, { intentId: "i1" }), aRow(2)]
    expect(aBaseline(mixed, intents).aggregates.before).toMatchObject({ prs: 2, withIntent: 1 })
  })

  test("without the state branch every Intent number is null and none is invented", () => {
    const { aggregates } = aBaseline(
      rows.map((row) => ({ ...row, intentId: null })),
      null,
    )
    expect(aggregates.intents).toBeNull()
    expect(aggregates.before.prsPerIntent).toEqual({ n: 0, median: null, mean: null })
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

  test("a cut-short commit or file list is null, not a smaller count", () => {
    const [row] = buildRows(inputOf([aPull(1, { commits: 300, changedFiles: 4000 })]))
    expect(row?.mergeCommits).toBeNull()
    expect(row?.files).toBeNull()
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

  test("an Intent is joined by pull request number first and by branch second", () => {
    const rows = buildRows(
      inputOf([aPull(1), aPull(2), aPull(3)], {
        links: [
          { intentId: "by-number", number: 1, branch: "elsewhere", recordedAt: at(1, 9) },
          { intentId: "by-branch", number: 90, branch: "feat/change-2", recordedAt: at(1, 9) },
        ],
      }),
    )
    expect(rows.map((row) => row.intentId)).toEqual(["by-number", "by-branch", null])
  })

  test("rows are sorted by merge time", () => {
    const rows = buildRows(inputOf([aPull(2, { mergedAt: at(3) }), aPull(1, { mergedAt: at(2) })]))
    expect(rows.map((row) => row.number)).toEqual([1, 2])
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

  test("a trailer in the base's commit is read through the pull request's merge commit", () => {
    const revert = aPull(11)
    const input = inputOf([target, revert], {
      baseCommits: [
        {
          sha: revert.mergeCommit,
          message: `back out\n\nThis reverts commit ${target.mergeCommit}.`,
        },
      ],
    })
    expect(revertTargets(input).get(11)).toBe(10)
  })

  test("a pull request typed revert names its target by number, and never itself", () => {
    const revert = aPull(11, { title: ":broom: revert(area): back out the change (#10)" })
    expect(revertTargets(inputOf([target, revert])).get(11)).toBe(10)
    const own = aPull(12, { title: ":broom: revert(area): back it out (#12)", body: "Reverts #10" })
    expect(revertTargets(inputOf([target, own])).get(12)).toBe(10)
  })

  test("a mention of a number in a pull request not typed revert is not a revert", () => {
    const mention = aPull(11, { title: ":tada: feat: build on #10" })
    expect(revertTargets(inputOf([target, mention])).size).toBe(0)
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

  test("the rows carry the revert target", () => {
    const rows = buildRows(
      inputOf([target, aPull(11, { title: ":broom: revert: back out (#10)", mergedAt: at(2) })]),
    )
    expect(rows.map((row) => row.revertOf)).toEqual([null, 10])
  })
})

describe("aggregate", () => {
  test("recomputing from the rows and Intents gives the same aggregates", () => {
    const baseline = aBaseline([aRow(1), aRow(2, { mergedAt: at(12) })], [anIntent("i1")])
    expect(
      aggregate({
        rows: baseline.rows,
        intents: baseline.intents,
        window: baseline.window,
        definitions: baseline.definitions,
        collectedAt: baseline.collectedAt,
      }),
    ).toEqual(baseline.aggregates)
  })
})
