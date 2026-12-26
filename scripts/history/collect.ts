import { $ } from "bun"
import { Effect, Schema } from "effect"

import { aggregate, buildRows } from "./aggregate.ts"
import type { KnownPull, PullLink, RawPull } from "./aggregate.ts"
import { SourceFailed } from "./errors.ts"
import { DEFINITIONS } from "./schema.ts"
import type { Baseline, IntentRecord } from "./schema.ts"

// The sources are other components' records: GitHub's responses and the state branch's files. Each
// decode below names only the fields this module reads and ignores the rest, because refusing an
// unknown field there would break the collector whenever GitHub or the state schema adds one. The
// baseline file this module writes is the strict boundary (schema.ts).

/** What the collector asks GitHub: a read-only REST call, and a paginated list of items. */
export interface Gh {
  /** The JSON of one `gh api` call. */
  readonly get: (path: string) => Effect.Effect<unknown, SourceFailed>
  /** Every item of a paginated call; `key` names the array inside each page when pages are objects. */
  readonly list: (path: string, key?: string) => Effect.Effect<ReadonlyArray<unknown>, SourceFailed>
}

const fail = (source: string) => (cause: unknown) =>
  new SourceFailed({
    source,
    detail:
      cause instanceof $.ShellError
        ? cause.stderr.toString().trim() || cause.message
        : cause instanceof Error
          ? cause.message
          : String(cause),
  })

const retrying = <A>(effect: Effect.Effect<A, SourceFailed>) =>
  effect.pipe(Effect.retry({ times: 2 }))

/** The real GitHub reader: `gh api`, which authenticates as the person running the collector. */
export const realGh: Gh = {
  get: (path) =>
    retrying(
      Effect.tryPromise({
        try: async () => (await $`gh api ${path}`.quiet().json()) as unknown,
        catch: fail(`gh api ${path}`),
      }),
    ),
  list: (path, key) =>
    retrying(
      Effect.tryPromise({
        try: async () => {
          const pages = (await $`gh api --paginate --slurp ${path}`.quiet().json()) as unknown[]
          return pages.flatMap((page) =>
            key === undefined
              ? (page as unknown[])
              : ((page as Record<string, unknown[]>)[key] ?? []),
          )
        },
        catch: fail(`gh api ${path}`),
      }),
    ),
}

const git = (repository: string, args: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async () => (await $`git -C ${repository} ${args}`.quiet().text()) as string,
    catch: fail(`git ${args.join(" ")}`),
  })

const decode =
  <A>(source: string, schema: Schema.Decoder<A>) =>
  (value: unknown) =>
    Schema.decodeUnknownEffect(schema)(value).pipe(
      Effect.mapError((error) => new SourceFailed({ source, detail: error.message })),
    )

/** A time to the second in UTC, the form every record of a baseline has. */
export const toSeconds = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z")

const ListedPull = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  body: Schema.NullOr(Schema.String),
  created_at: Schema.String,
  merged_at: Schema.NullOr(Schema.String),
  merge_commit_sha: Schema.NullOr(Schema.String),
  base: Schema.Struct({ ref: Schema.String }),
  head: Schema.Struct({ ref: Schema.String }),
})

const PullDetail = Schema.Struct({
  commits: Schema.Int,
  changed_files: Schema.Int,
  additions: Schema.Int,
  deletions: Schema.Int,
})

const CommitItem = Schema.Struct({
  sha: Schema.String,
  parents: Schema.Array(Schema.Unknown),
  commit: Schema.Struct({
    author: Schema.Struct({ date: Schema.String }),
    message: Schema.String,
  }),
})

const FileItem = Schema.Struct({ filename: Schema.String })

const RunItem = Schema.Struct({
  name: Schema.String,
  conclusion: Schema.NullOr(Schema.String),
  created_at: Schema.String,
})

const decodeAll =
  <A>(source: string, schema: Schema.Decoder<A>) =>
  (items: ReadonlyArray<unknown>) =>
    Effect.forEach(items, decode(source, schema))

/** What the state branch records, reduced to what a baseline counts. */
export interface StateData {
  readonly commit: string
  readonly intents: ReadonlyArray<{ readonly id: string; readonly createdAt: string }>
  readonly links: ReadonlyArray<PullLink>
  /** The Assignments whose role starts with `Reviewer`, by Intent id. */
  readonly reviewers: ReadonlyMap<string, number>
}

const IntentFile = Schema.Struct({ id: Schema.String, createdAt: Schema.String })
const PullFile = Schema.Struct({
  intentId: Schema.String,
  number: Schema.Int,
  branch: Schema.String,
  recordedAt: Schema.String,
})
const AssignmentFile = Schema.Struct({ intentId: Schema.String, roleTask: Schema.String })

/** The blobs `git cat-file --batch` prints for the object names, in order. */
const readBlobs = (repository: string, objects: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async () => {
      const bytes = new Uint8Array(
        await $`git -C ${repository} cat-file --batch < ${new Response(objects.join("\n") + "\n")}`
          .quiet()
          .arrayBuffer(),
      )
      const decoder = new TextDecoder()
      const blobs: string[] = []
      let at = 0
      while (at < bytes.length) {
        const end = bytes.indexOf(10, at)
        const [, type, size] = decoder.decode(bytes.subarray(at, end)).split(" ")
        if (type !== "blob") throw new Error(`object ${blobs.length} is not a blob`)
        const length = Number(size)
        blobs.push(decoder.decode(bytes.subarray(end + 1, end + 1 + length)))
        at = end + 1 + length + 1
      }
      return blobs
    },
    catch: fail("git cat-file --batch"),
  })

/**
 * Reads the Intents, pull records and Reviewer Assignments of a state branch ref with `git` alone:
 * one `ls-tree` and one `cat-file --batch`, however many records there are. The working tree is
 * never touched.
 */
export const readState = (repository: string, stateRef: string) =>
  Effect.gen(function* () {
    const commit = (yield* git(repository, [
      "rev-parse",
      "--verify",
      `${stateRef}^{commit}`,
    ])).trim()
    const tree = yield* git(repository, ["ls-tree", "-r", commit, "--", ".holyagent/intents"])
    const entries = tree
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [meta = "", path = ""] = line.split("\t")
        return { oid: meta.split(" ")[2] ?? "", path }
      })
    const kind = (path: string) =>
      /^\.holyagent\/intents\/[^/]+\/intent\.json$/.test(path)
        ? "intent"
        : /^\.holyagent\/intents\/[^/]+\/pulls\/[^/]+\.json$/.test(path)
          ? "pull"
          : /^\.holyagent\/intents\/[^/]+\/assignments\/[^/]+\.json$/.test(path)
            ? "assignment"
            : undefined
    const wanted = entries.flatMap((entry) => {
      const found = kind(entry.path)
      return found === undefined ? [] : [{ ...entry, kind: found }]
    })
    const blobs = yield* readBlobs(
      repository,
      wanted.map((entry) => entry.oid),
    )
    const parsed = wanted.map((entry, index) => ({ ...entry, text: blobs[index] ?? "" }))
    const records = <A>(name: string, schema: Schema.Decoder<A>) =>
      Effect.forEach(
        parsed.filter((entry) => entry.kind === name),
        (entry) =>
          Effect.try({
            try: () => JSON.parse(entry.text) as unknown,
            catch: fail(`${stateRef}:${entry.path}`),
          }).pipe(Effect.flatMap(decode(`${stateRef}:${entry.path}`, schema))),
      )
    const intents = yield* records("intent", IntentFile)
    const pulls = yield* records("pull", PullFile)
    const assignments = yield* records("assignment", AssignmentFile)
    const reviewers = new Map<string, number>()
    for (const assignment of assignments)
      if (assignment.roleTask.startsWith("Reviewer"))
        reviewers.set(assignment.intentId, (reviewers.get(assignment.intentId) ?? 0) + 1)
    return {
      commit,
      intents: intents.map((intent) => ({ id: intent.id, createdAt: toSeconds(intent.createdAt) })),
      links: pulls.map((pull) => ({
        intentId: pull.intentId,
        number: pull.number,
        branch: pull.branch,
        recordedAt: toSeconds(pull.recordedAt),
      })),
      reviewers,
    } satisfies StateData
  })

/** The commits of the base's history since a time: sha and full message. */
export const readBaseCommits = (repository: string, baseRef: string, since: string) =>
  git(repository, ["log", baseRef, `--since=${since}`, "--format=%H%x00%B%x1e"]).pipe(
    Effect.map((text) =>
      text
        .split("\x1e")
        .map((entry) => entry.replace(/^\n/, ""))
        .filter((entry) => entry !== "")
        .map((entry) => {
          const [sha = "", message = ""] = entry.split("\0")
          return { sha, message }
        }),
    ),
  )

/** What a collection reads and where. */
export interface CollectOptions {
  /** `owner/name` on GitHub. */
  readonly repo: string
  /** A git work tree of the repository, for the base history and the state branch. */
  readonly repository: string
  readonly since: string
  readonly base: string
  readonly cut: string
  /** The git ref of the base branch, for example `origin/dev`. */
  readonly baseRef: string
  /** The git ref of the state branch; a ref that does not resolve leaves Intents unrecorded. */
  readonly stateRef: string
  readonly now: Date
}

const pullFor = (gh: Gh, repo: string, listed: typeof ListedPull.Type) =>
  Effect.gen(function* () {
    const at = `repos/${repo}/pulls/${listed.number}`
    const source = `pull #${listed.number}`
    const [detail, commits, files, reviews, comments, runs] = yield* Effect.all(
      [
        gh.get(at).pipe(Effect.flatMap(decode(source, PullDetail))),
        gh.list(`${at}/commits?per_page=100`).pipe(Effect.flatMap(decodeAll(source, CommitItem))),
        gh.list(`${at}/files?per_page=100`).pipe(Effect.flatMap(decodeAll(source, FileItem))),
        gh.list(`${at}/reviews?per_page=100`),
        gh.list(`${at}/comments?per_page=100`),
        gh
          .list(
            `repos/${repo}/actions/runs?event=pull_request&per_page=100&branch=${encodeURIComponent(listed.head.ref)}`,
            "workflow_runs",
          )
          .pipe(Effect.flatMap(decodeAll(source, RunItem))),
      ],
      { concurrency: 6 },
    )
    return {
      number: listed.number,
      title: listed.title,
      body: listed.body ?? "",
      base: listed.base.ref,
      head: listed.head.ref,
      createdAt: toSeconds(listed.created_at),
      mergedAt: toSeconds(listed.merged_at ?? listed.created_at),
      mergeCommit: listed.merge_commit_sha ?? "",
      commits: detail.commits,
      changedFiles: detail.changed_files,
      additions: detail.additions,
      deletions: detail.deletions,
      commitList: commits.map((item) => ({
        sha: item.sha,
        authorDate: toSeconds(item.commit.author.date),
        parents: item.parents.length,
        message: item.commit.message,
      })),
      fileList: files.map((file) => file.filename),
      runs: runs.map((run) => ({
        name: run.name,
        conclusion: run.conclusion,
        createdAt: toSeconds(run.created_at),
      })),
      reviews: reviews.length,
      reviewComments: comments.length,
    } satisfies RawPull
  })

/**
 * Collects a baseline: the pull requests merged into `base` since a date, with the facts GitHub and
 * the state branch give for each, the Intents beside them, and the aggregates.
 */
export const collect = (options: CollectOptions, gh: Gh) =>
  Effect.gen(function* () {
    const { repo, repository, since, base, cut, baseRef, stateRef } = options
    const baseCommit = (yield* git(repository, [
      "rev-parse",
      "--verify",
      `${baseRef}^{commit}`,
    ])).trim()
    // Only a state ref that does not resolve leaves the Intents unrecorded; a record that fails to
    // read or decode stops the collection, since a partial join would be silently wrong.
    const stateKnown = yield* git(repository, [
      "rev-parse",
      "--verify",
      `${stateRef}^{commit}`,
    ]).pipe(Effect.option)
    const state: StateData | null =
      stateKnown._tag === "None" ? null : yield* readState(repository, stateRef)
    const listed = yield* gh
      .list(`repos/${repo}/pulls?state=all&per_page=100`)
      .pipe(Effect.flatMap(decodeAll("pull list", ListedPull)))
    const known: KnownPull[] = listed.map((pull) => ({
      number: pull.number,
      base: pull.base.ref,
      head: pull.head.ref,
      mergeCommit: pull.merge_commit_sha,
    }))
    const merged = listed.filter(
      (pull) => pull.merged_at !== null && toSeconds(pull.merged_at) >= since,
    )
    const excluded: Record<string, number> = {}
    for (const pull of merged)
      if (pull.base.ref !== base) {
        const name = pull.base.ref.startsWith("release/") ? "release/*" : pull.base.ref
        excluded[name] = (excluded[name] ?? 0) + 1
      }
    const pulls = yield* Effect.forEach(
      merged.filter((pull) => pull.base.ref === base),
      (pull) => pullFor(gh, repo, pull),
      { concurrency: 4 },
    )
    const baseCommits = yield* readBaseCommits(repository, baseRef, since)
    const intentIds = new Set(state?.intents.map((intent) => intent.id))
    const links = (state?.links ?? []).filter((link) => intentIds.has(link.intentId))
    const rows = buildRows({ pulls, known, baseCommits, links, definitions: DEFINITIONS })
    const referenced = new Set(rows.flatMap((row) => (row.intentId === null ? [] : [row.intentId])))
    const intents: IntentRecord[] | null =
      state === null
        ? null
        : state.intents
            .filter((intent) => intent.createdAt >= since || referenced.has(intent.id))
            .map((intent) => ({
              id: intent.id,
              createdAt: intent.createdAt,
              recordedPulls: new Set(
                links.filter((link) => link.intentId === intent.id).map((link) => link.number),
              ).size,
              reviewerAssignments: state.reviewers.get(intent.id) ?? 0,
            }))
            .toSorted((a, b) =>
              a.createdAt === b.createdAt
                ? a.id < b.id
                  ? -1
                  : 1
                : a.createdAt < b.createdAt
                  ? -1
                  : 1,
            )
    const collectedAt = toSeconds(options.now.toISOString())
    const window = { since, base, cut }
    return {
      schemaVersion: 1,
      repo,
      collectedAt,
      source: {
        state: state === null ? null : { ref: stateRef, commit: state.commit },
        base: { ref: baseRef, commit: baseCommit },
      },
      window,
      definitions: DEFINITIONS,
      excluded,
      rows,
      intents,
      aggregates: aggregate({ rows, intents, window, definitions: DEFINITIONS, collectedAt }),
    } satisfies Baseline
  })
