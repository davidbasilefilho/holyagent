import { aggregate } from "./aggregate.ts"
import { DEFINITIONS } from "./schema.ts"
import type { Baseline, IntentRecord, Row } from "./schema.ts"

/** A UTC time in December 2026 to the second: `at(3, 14)` is `2026-12-03T14:00:00Z`. */
export const at = (day: number, hour = 12) =>
  `2026-12-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`

/** A feat pull request merged into `dev` on 1 December, an hour and a half after its first commit. */
export const aRow = (number: number, overrides: Partial<Row> = {}): Row => ({
  number,
  title: `:tada: feat(area): change ${number}`,
  titleType: "feat",
  createdAt: at(1, 10),
  firstCommitAt: at(1, 10),
  mergedAt: at(1, 12),
  base: "dev",
  stacked: false,
  mergeCommit: number.toString(16).padStart(40, "0"),
  commits: 1,
  mergeCommits: 0,
  changedFiles: 1,
  additions: 1,
  deletions: 0,
  files: [`src/file-${number}.ts`],
  ciRuns: 1,
  ciFailed: 0,
  reviews: 0,
  reviewComments: 0,
  intentId: null,
  revertOf: null,
  fixOf: null,
  ...overrides,
})

/** An Intent of the state branch. */
export const anIntent = (id: string, overrides: Partial<IntentRecord> = {}): IntentRecord => ({
  id,
  createdAt: at(1, 9),
  recordedPulls: 0,
  reviewerAssignments: 0,
  ...overrides,
})

/**
 * A baseline over `rows` with its aggregates computed the way a collection computes them: the
 * window opens on 26 November, the cut falls on 10 December and the collection on 31 December.
 */
export const aBaseline = (
  rows: ReadonlyArray<Row>,
  intents: ReadonlyArray<IntentRecord> | null = null,
): Baseline => {
  const window = { since: "2026-11-26T00:00:00Z", base: "dev", cut: at(10, 0) }
  const collectedAt = "2026-12-31T00:00:00Z"
  return {
    schemaVersion: 1,
    repo: "owner/name",
    collectedAt,
    source: {
      state: intents === null ? null : { ref: "origin/holyagent/state", commit: "a".repeat(40) },
      base: { ref: "origin/dev", commit: "b".repeat(40) },
    },
    window,
    definitions: DEFINITIONS,
    excluded: { main: 2 },
    rows,
    intents,
    aggregates: aggregate({ rows, intents, window, definitions: DEFINITIONS, collectedAt }),
  }
}
