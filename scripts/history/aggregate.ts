import type { Aggregates, Definitions, IntentRecord, IntentsApart, Row, Side } from "./schema.ts"
import { byMerge } from "./schema.ts"

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

const time = (timestamp: string) => Date.parse(timestamp)

/** Rounds to two decimals, the precision every stored aggregate has. */
export const round2 = (value: number) => Math.round(value * 100) / 100

/** The median of the values, or `null` for none; two middle values average. */
export const median = (values: ReadonlyArray<number>) => {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const low = sorted[middle - 1] ?? 0
  const high = sorted[middle] ?? 0
  return round2(sorted.length % 2 === 1 ? high : (low + high) / 2)
}

/** The mean of the values, or `null` for none. */
export const mean = (values: ReadonlyArray<number>) =>
  values.length === 0 ? null : round2(values.reduce((sum, value) => sum + value, 0) / values.length)

/** The nearest-rank percentile (`fraction` of 0.9 is the 90th) of the values, or `null` for none. */
export const percentile = (values: ReadonlyArray<number>, fraction: number) => {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  return round2(sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] ?? 0)
}

const TITLE_TYPE =
  /^(?:(?::[a-z0-9_+-]+:|\p{Extended_Pictographic}\uFE0F?)\s+)?([a-z]+)(?:\([^)]*\))?!?:\s/u

/**
 * The Conventional Commits type of a pull request title (`:tada: feat(scope): summary` is `feat`),
 * or `null` when the title has none. GitHub's own `Revert "..."` title reads as `revert`.
 *
 * @example
 *   titleTypeOf(":wrench: fix(setup): keep the recorded answers") // "fix"
 */
export const titleTypeOf = (title: string) =>
  /^Revert\b/.test(title) ? "revert" : (TITLE_TYPE.exec(title)?.[1] ?? null)

/** Whether a path is generated or locked, so a "same files" check skips it. */
export const isIgnoredPath = (path: string, definitions: Definitions) =>
  definitions.ignoredPaths.some((pattern) => new RegExp(pattern).test(path))

/**
 * A path as the committed baselines name it: what was in `packages/` is in `pkg/` since 0.5.3, and
 * a file is the same file on both sides of the move.
 */
const registeredPath = (path: string) => path.replace(/^pkg\//, "packages/")

/** One commit of a pull request as GitHub lists it. */
export interface RawCommit {
  readonly sha: string
  readonly authorDate: string
  readonly parents: number
  readonly message: string
}

/** One run of a workflow on a pull request's branch. */
export interface RawRun {
  readonly name: string
  readonly conclusion: string | null
  readonly createdAt: string
}

/** What GitHub says of one pull request merged into the base, before any derived field. */
export interface RawPull {
  readonly number: number
  readonly title: string
  readonly body: string
  readonly base: string
  readonly head: string
  readonly createdAt: string
  readonly mergedAt: string
  readonly mergeCommit: string
  readonly commits: number
  readonly changedFiles: number
  readonly additions: number
  readonly deletions: number
  readonly commitList: ReadonlyArray<RawCommit>
  readonly fileList: ReadonlyArray<string>
  readonly runs: ReadonlyArray<RawRun>
  readonly reviews: number
  readonly reviewComments: number
}

/** A pull request of any state or base: enough to know who stacked on whom and what a sha was. */
export interface KnownPull {
  readonly number: number
  readonly base: string
  readonly head: string
  readonly mergeCommit: string | null
}

/** A pull request an Intent recorded on the state branch. */
export interface PullLink {
  readonly intentId: string
  readonly number: number
  readonly branch: string
  readonly recordedAt: string
}

/** Everything {@link buildRows} derives the rows from. */
export interface RowInput {
  readonly pulls: ReadonlyArray<RawPull>
  readonly known: ReadonlyArray<KnownPull>
  /** The commits of the base's history, as `git log` prints them. */
  readonly baseCommits: ReadonlyArray<{ readonly sha: string; readonly message: string }>
  /** The pull records of the state branch; empty when it is not read. */
  readonly links: ReadonlyArray<PullLink>
  readonly definitions: Definitions
}

const REVERT_TRAILER = /This reverts commit ([0-9a-f]{7,40})/gi

const trailerShas = (message: string) =>
  [...message.matchAll(REVERT_TRAILER)].map((m) => m[1] ?? "")

/** The number of the pull request a title or body of a revert names, such as `(#12)`. */
const namedNumber = (text: string, own: number) =>
  [...text.matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])).find((number) => number !== own) ?? null

/**
 * The pull request each revert reverts, from three sources: a `This reverts commit <sha>` trailer
 * in the pull request's own commits or in the base's commit that merged it, resolved to the pull
 * request that owns the sha; and, for a pull request typed `revert`, the number its title or body
 * names. A pull request that reverts nothing the sources name is absent.
 */
export const revertTargets = (input: RowInput) => {
  const owners = new Map<string, number>()
  for (const known of input.known)
    if (known.mergeCommit !== null) owners.set(known.mergeCommit, known.number)
  for (const pull of input.pulls)
    for (const commit of pull.commitList) owners.set(commit.sha, pull.number)
  const ownerOf = (sha: string) => {
    const exact = owners.get(sha)
    if (exact !== undefined) return exact
    if (sha.length < 7) return undefined
    for (const [key, number] of owners) if (key.startsWith(sha)) return number
    return undefined
  }
  const baseMessage = new Map(input.baseCommits.map((commit) => [commit.sha, commit.message]))
  const targets = new Map<number, number>()
  for (const pull of input.pulls) {
    const messages = pull.commitList.map((commit) => commit.message)
    const merged = baseMessage.get(pull.mergeCommit)
    if (merged !== undefined) messages.push(merged)
    const fromTrailer = messages
      .flatMap(trailerShas)
      .map(ownerOf)
      .find((owner) => owner !== undefined && owner !== pull.number)
    const named =
      titleTypeOf(pull.title) === "revert"
        ? (namedNumber(pull.title, pull.number) ?? namedNumber(pull.body, pull.number))
        : null
    const target = fromTrailer ?? named
    if (target !== null && target !== undefined) targets.set(pull.number, target)
  }
  return targets
}

/**
 * The pull request each fix follows: for a pull request typed `fix` (and not a revert), the earlier
 * merged pull request, within `definitions.fixWindowDays` before it, that shares the most of its
 * files, the latest of them on a tie. One target keeps a broadly touched file from making every
 * pull request of a fortnight "followed". A fix with no such pull request, and any other pull
 * request, is absent; a fix whose files are not known is absent too, and its row says `files:
 * null`.
 */
export const fixTargets = (
  rows: ReadonlyArray<Pick<Row, "number" | "titleType" | "mergedAt" | "files" | "revertOf">>,
  definitions: Definitions,
) => {
  const window = definitions.fixWindowDays * DAY_MS
  const targets = new Map<number, number>()
  for (const fix of rows) {
    if (fix.titleType !== "fix" || fix.revertOf !== null || fix.files === null) continue
    const touched = new Set(fix.files)
    const shared = rows
      .flatMap((row) => {
        const age = time(fix.mergedAt) - time(row.mergedAt)
        const overlap = (row.files ?? []).filter((file) => touched.has(file)).length
        const before = age > 0 || (age === 0 && row.number < fix.number)
        return before && age <= window && overlap > 0 ? [{ row, overlap }] : []
      })
      .toSorted((a, b) => b.overlap - a.overlap || -byMerge(a.row, b.row))
    const target = shared[0]
    if (target !== undefined) targets.set(fix.number, target.row.number)
  }
  return targets
}

const ciCounts = (pull: RawPull, definitions: Definitions) => {
  const runs = pull.runs.filter(
    (run) =>
      run.name === definitions.ciWorkflow &&
      run.createdAt >= pull.createdAt &&
      run.createdAt <= pull.mergedAt,
  )
  if (runs.length === 0) return { ciRuns: null, ciFailed: null }
  const done = runs.filter((run) => run.conclusion === "success" || run.conclusion === "failure")
  return {
    ciRuns: done.length,
    ciFailed: done.filter((run) => run.conclusion === "failure").length,
  }
}

/**
 * The rows of a baseline, sorted by merge time, from what the sources say. Revert and fix targets
 * are derived last, because both look across the whole row set.
 */
export const buildRows = (input: RowInput): ReadonlyArray<Row> => {
  const reverts = revertTargets(input)
  const stackedOn = new Set(input.known.map((known) => known.base))
  const latest = new Map<number, PullLink>()
  for (const link of input.links.toSorted((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1)))
    latest.set(link.number, link)
  const byBranch = new Map<string, PullLink>()
  for (const link of latest.values()) byBranch.set(link.branch, link)
  const withoutFixes = input.pulls.toSorted(byMerge).map((pull): Row => {
    const files =
      pull.fileList.length === pull.changedFiles ? pull.fileList.map(registeredPath) : null
    const authored = pull.commitList.map((commit) => commit.authorDate).toSorted()
    return {
      number: pull.number,
      title: pull.title,
      titleType: titleTypeOf(pull.title),
      createdAt: pull.createdAt,
      firstCommitAt: authored[0] ?? null,
      mergedAt: pull.mergedAt,
      base: pull.base,
      stacked: stackedOn.has(pull.head),
      mergeCommit: pull.mergeCommit,
      commits: pull.commits,
      mergeCommits:
        pull.commitList.length === pull.commits
          ? pull.commitList.filter((commit) => commit.parents >= 2).length
          : null,
      changedFiles: pull.changedFiles,
      additions: pull.additions,
      deletions: pull.deletions,
      files:
        files === null
          ? null
          : files.filter((file) => !isIgnoredPath(file, input.definitions)).toSorted(),
      ...ciCounts(pull, input.definitions),
      reviews: pull.reviews,
      reviewComments: pull.reviewComments,
      intentId: (latest.get(pull.number) ?? byBranch.get(pull.head))?.intentId ?? null,
      revertOf: reverts.get(pull.number) ?? null,
      fixOf: null,
    }
  })
  const fixes = fixTargets(withoutFixes, input.definitions)
  return withoutFixes.map((row) => ({ ...row, fixOf: fixes.get(row.number) ?? null }))
}

/** A share to four decimals (a revert rate of 1 in 200 is 0.005), or `null` when nothing counts. */
const rateOf = (events: number, matured: number) =>
  matured === 0 ? null : Math.round((events / matured) * 10000) / 10000

const statOf = (values: ReadonlyArray<number>) => ({
  n: values.length,
  median: median(values),
  mean: mean(values),
})

/**
 * The aggregates of a baseline, from its rows and Intents alone: the same call on the committed
 * rows must reproduce the committed aggregates, which a test checks.
 */
export const aggregate = (input: {
  readonly rows: ReadonlyArray<Row>
  readonly intents: ReadonlyArray<IntentRecord> | null
  readonly window: { readonly since: string; readonly cut: string }
  readonly definitions: Definitions
  readonly collectedAt: string
}): Aggregates => {
  const { rows, intents, window, definitions, collectedAt } = input
  const matureBefore = time(collectedAt) - definitions.revertWindowDays * DAY_MS
  const reverted = new Set(
    rows.flatMap((row) => {
      const target = rows.find((candidate) => candidate.number === row.revertOf)
      const late = target === undefined ? undefined : time(row.mergedAt) - time(target.mergedAt)
      return target !== undefined &&
        late !== undefined &&
        late >= 0 &&
        late <= definitions.revertWindowDays * DAY_MS
        ? [target.number]
        : []
    }),
  )
  const followed = new Set(rows.flatMap((row) => (row.fixOf === null ? [] : [row.fixOf])))
  const sideOf = (row: Row) => (row.mergedAt < window.cut ? "before" : "after")
  const rowsByIntent = Map.groupBy(
    rows.filter((row) => row.intentId !== null),
    (row) => row.intentId ?? "",
  )
  const intentSide = new Map(
    [...rowsByIntent].map(([id, own]) => {
      const last = own.toSorted(byMerge).at(-1)
      return [id, last === undefined ? "after" : sideOf(last)] as const
    }),
  )

  const side = (name: "before" | "after"): Side => {
    const own = rows.filter((row) => sideOf(row) === name)
    const speeds = own.flatMap((row) =>
      row.firstCommitAt === null ? [] : [(time(row.mergedAt) - time(row.firstCommitAt)) / HOUR_MS],
    )
    const matured = own.filter((row) => time(row.mergedAt) <= matureBefore)
    const rate = (events: ReadonlySet<number>) => {
      const hit = matured.filter((row) => events.has(row.number)).length
      return {
        matured: matured.length,
        immature: own.length - matured.length,
        events: hit,
        rate: rateOf(hit, matured.length),
      }
    }
    const stacked = own.filter((row) => row.stacked).length
    const ids = [...intentSide].filter(([, where]) => where === name).map(([id]) => id)
    const recorded = ids.flatMap((id) => {
      const intent = intents?.find((candidate) => candidate.id === id)
      return intent === undefined ? [] : [intent]
    })
    return {
      prs: own.length,
      speed: { n: speeds.length, medianHours: median(speeds), p90Hours: percentile(speeds, 0.9) },
      revert: rate(reverted),
      fixFollowUp: rate(followed),
      withIntent: own.filter((row) => row.intentId !== null).length,
      stacked: { stacked, rate: rateOf(stacked, own.length) },
      mergeCommitsPerPr: statOf(
        own.flatMap((row) => (row.mergeCommits === null ? [] : [row.mergeCommits])),
      ),
      prsPerIntent: statOf(recorded.map((intent) => rowsByIntent.get(intent.id)?.length ?? 0)),
      reviewerAssignmentsPerIntent: statOf(recorded.map((intent) => intent.reviewerAssignments)),
    }
  }

  const after = side("after")
  return {
    before: side("before"),
    after,
    afterReadable: after.prs >= definitions.minAfterPrs,
    intents: intents === null ? null : intentsApart(intents, rowsByIntent, window.since),
  }
}

const intentsApart = (
  intents: ReadonlyArray<IntentRecord>,
  rowsByIntent: ReadonlyMap<string, ReadonlyArray<Row>>,
  since: string,
): IntentsApart => {
  const created = intents.filter((intent) => intent.createdAt >= since)
  const withRows = created.filter((intent) => rowsByIntent.has(intent.id))
  const without = created.filter((intent) => !rowsByIntent.has(intent.id))
  return {
    created: created.length,
    withRows: withRows.length,
    withoutRecordedPr: without.filter((intent) => intent.recordedPulls === 0).length,
    withPrsOutsideRows: without.filter((intent) => intent.recordedPulls > 0).length,
  }
}
