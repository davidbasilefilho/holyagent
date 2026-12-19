import type { Baseline, Row } from "./schema.ts"

const DAY_MS = 24 * 60 * 60 * 1000

/** A pull request that reverts another, or is typed `revert` without naming what it reverts. */
export interface RevertCandidate {
  readonly revert: Row
  /** The pull request it reverts; `null` when the sources do not name it. */
  readonly targetNumber: number | null
  /** The target's row, when the target is inside the baseline's window. */
  readonly target: Row | undefined
  /** Days from the target's merge to the revert; `null` without the target's row. */
  readonly daysAfter: number | null
}

/** A fix pull request and the earlier pull request it is attributed to. */
export interface MissedBugCandidate {
  readonly fix: Row
  readonly earlier: Row
  readonly sharedFiles: ReadonlyArray<string>
  readonly daysBefore: number
}

/** The cases a baseline offers an eval: what shipped, was reverted or needed a quick fix. */
export interface Candidates {
  readonly reverts: ReadonlyArray<RevertCandidate>
  readonly missedBugs: ReadonlyArray<MissedBugCandidate>
}

const days = (from: string, to: string) =>
  Math.round(((Date.parse(to) - Date.parse(from)) / DAY_MS) * 10) / 10

/**
 * The revert and missed-bug candidates of a baseline, read from its rows alone. A candidate is a
 * lead for a person to read the pull request, not a verdict: a fix that touches a file an earlier
 * pull request touched may fix something else.
 */
export const candidatesOf = (baseline: Baseline): Candidates => {
  const byNumber = new Map(baseline.rows.map((row) => [row.number, row]))
  const reverts = baseline.rows
    .filter((row) => row.revertOf !== null || row.titleType === "revert")
    .map((revert): RevertCandidate => {
      const target = revert.revertOf === null ? undefined : byNumber.get(revert.revertOf)
      return {
        revert,
        targetNumber: revert.revertOf,
        target,
        daysAfter: target === undefined ? null : days(target.mergedAt, revert.mergedAt),
      }
    })
  const missedBugs = baseline.rows.flatMap((fix): MissedBugCandidate[] => {
    const row = fix.fixOf === null ? undefined : byNumber.get(fix.fixOf)
    if (row === undefined) return []
    const touched = new Set(fix.files ?? [])
    return [
      {
        fix,
        earlier: row,
        sharedFiles: (row.files ?? []).filter((file) => touched.has(file)),
        daysBefore: days(row.mergedAt, fix.mergedAt),
      },
    ]
  })
  return { reverts, missedBugs }
}

/** The candidates as text for a person: one block per pull request, newest last. */
export const renderCandidates = (candidates: Candidates, kind: "all" | "revert" | "missed-bug") => {
  const lines: string[] = []
  if (kind !== "missed-bug") {
    lines.push(`Revert candidates: ${candidates.reverts.length}`)
    for (const { revert, targetNumber, target, daysAfter } of candidates.reverts) {
      lines.push(`#${revert.number} ${revert.title} (merged ${revert.mergedAt})`)
      lines.push(
        targetNumber === null
          ? "  reverts: not recorded (the sources name no target)"
          : `  reverts #${targetNumber}${target === undefined ? " (outside the window)" : ` ${target.title}, ${daysAfter} days earlier`}`,
      )
    }
  }
  if (kind !== "revert") {
    lines.push(`Missed-bug candidates: ${candidates.missedBugs.length}`)
    for (const { fix, earlier, sharedFiles, daysBefore } of candidates.missedBugs) {
      lines.push(`#${fix.number} ${fix.title} (merged ${fix.mergedAt})`)
      lines.push(
        `  follows #${earlier.number} ${earlier.title}, ${daysBefore} days earlier, sharing ${sharedFiles.length} ${sharedFiles.length === 1 ? "file" : "files"}: ${sharedFiles.slice(0, 5).join(", ")}${sharedFiles.length > 5 ? ", ..." : ""}`,
      )
    }
  }
  return `${lines.join("\n")}\n`
}
