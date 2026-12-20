import { Console, Data, Effect, Schema } from "effect"

/** The public npm packages that get preview channels, always together and at one version. */
export const previewPackages = ["holyagent", "pi-holyagent-skills"] as const

/** The name of a public package with preview channels. */
export type PreviewPackage = (typeof previewPackages)[number]

const Sha = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/))
const Version = Schema.String.check(Schema.isPattern(/^0\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/))
const PrNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
const Timestamp = Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/))
const Integrity = Schema.String.check(Schema.isPattern(/^sha512-[A-Za-z0-9+/]{86}==$/))
const PackageBytes = Schema.Struct({
  expectedIntegrity: Integrity,
  registryIntegrity: Schema.NullOr(Integrity),
})
const Tags = Schema.Record(Schema.String, Schema.NonEmptyString)
const Candidate = Schema.Struct({
  number: PrNumber,
  open: Schema.Boolean,
  draft: Schema.Boolean,
  base: Schema.String,
  head: Schema.String,
  sameRepository: Schema.Boolean,
  sha: Sha,
  committerUtc: Timestamp,
  baseVersion: Schema.optionalKey(Version),
  controls: Schema.optionalKey(Schema.Struct({ source: Sha, sha: Sha, unchanged: Schema.Boolean })),
  validation: Schema.Struct({
    sha: Sha,
    state: Schema.Literals(["success", "pending", "failure"]),
  }),
  artifact: Schema.optionalKey(
    Schema.Struct({
      sha: Sha,
      packages: Schema.Struct({
        holyagent: PackageBytes,
        "pi-holyagent-skills": PackageBytes,
      }),
    }),
  ),
})
const Snapshot = Schema.Struct({
  repository: Schema.Literal("davidbasilefilho/holyagent"),
  source: Schema.Struct({ sha: Sha, checkout: Sha, protected: Schema.Boolean }),
  complete: Schema.Boolean,
  candidates: Schema.Array(Candidate),
  tags: Schema.Struct({ holyagent: Tags, "pi-holyagent-skills": Tags }),
})

/** Schema-checked input to preview planning, with the exact commit, time and artifact digest. */
export type PreviewEvidence = typeof Snapshot.Type

/** The dist-tags of every preview package, as read from the registry. */
export type PreviewTags = PreviewEvidence["tags"]

type Pull = PreviewEvidence["candidates"][number]

/** One allowed tag mutation on one package, never a stable or dev channel. */
export type PreviewChange =
  | {
      readonly op: "add"
      readonly package: PreviewPackage
      readonly tag: string
      readonly version: string
    }
  | {
      readonly op: "remove"
      readonly package: PreviewPackage
      readonly tag: string
      readonly previous: string
    }

const sameTagSet = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => a[key] === b[key])

/** Whether two dist-tag snapshots agree on every tag of every preview package. */
export const samePreviewTags = (a: PreviewTags, b: PreviewTags): boolean =>
  previewPackages.every((name) => sameTagSet(a[name], b[name]))

/** A copy of the snapshot with one tag of one package set to `version`, or removed when undefined. */
export const withPreviewTag = (
  tags: PreviewTags,
  name: PreviewPackage,
  tag: string,
  version: string | undefined,
): PreviewTags => {
  const next = { ...tags[name] }
  if (version === undefined) delete next[tag]
  else next[tag] = version
  return { ...tags, [name]: next }
}

/** Reconciliation for one complete, already authenticated evidence snapshot. */
export interface PreviewPlan {
  readonly sourceSha: string
  readonly candidates: readonly {
    readonly number: number
    readonly sha: string
    readonly version: string | null
    readonly status: "ineligible" | "ready" | "waiting-validation" | "waiting-artifact"
    /** The packages whose exact bytes are not yet in the registry; empty once `ready`. */
    readonly missing: readonly PreviewPackage[]
  }[]
  readonly changes: readonly PreviewChange[]
}

/** Evidence is incomplete, ambiguous, drifting, or inconsistent with immutable npm content. */
export class PreviewBlocked extends Data.TaggedError("PreviewBlocked")<{
  readonly detail: string
}> {}

/**
 * The protected dev branch no longer points at the commit this run checked out. Nothing is wrong
 * with the evidence: the push that moved dev started a run of its own, which reconciles from the
 * new head, so this run ends without writing anything more. It is still a PreviewBlocked for every
 * caller that does not tell the two apart.
 */
export class PreviewSourceMoved extends PreviewBlocked {
  /** Tells a moved source from the other blocks, which the class shape alone does not. */
  readonly moved = true as const
}

const refused = (detail: string) => new PreviewBlocked({ detail })

/** Validate the evidence shape; use the planner to check the authorization and consistency rules. */
export const parsePreviewEvidence = (
  input: unknown,
): Effect.Effect<PreviewEvidence, PreviewBlocked> =>
  Schema.decodeUnknownEffect(Snapshot, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => refused("Malformed preview evidence")),
  )
// The bare `pr` is the retired floating tag. It stays in the namespace so a stray one is cleared
// like any other tag no current PR owns, but it is never planned for writing.
const ownedTag = /^pr(?:-([1-9]\d*))?$/
const ownedVersion =
  /^0\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-pr\.([1-9]\d*)\.\d{4}-\d\d-\d\d\.\d\d-\d\d-\d\d\.g[a-f0-9]{40}$/

const eligible = (pull: Pull, source: string) =>
  (pull.base === "main" || pull.base === "dev") &&
  !pull.draft &&
  pull.sameRepository &&
  pull.head !== pull.base &&
  pull.controls?.source === source &&
  pull.controls.sha === pull.sha &&
  pull.controls.unchanged

/** Version identity is bound to a PR number, canonical committer UTC, and the full HEAD SHA. */
export const previewVersion = (
  base: string,
  number: number,
  committerUtc: string,
  sha: string,
): string =>
  `${base}-pr.${number}.${committerUtc.slice(0, 10)}.${committerUtc.slice(11, 19).replaceAll(":", "-")}.g${sha}`

const canonicalDate = (input: string) => {
  const ms = Date.parse(input)
  return Number.isFinite(ms) && new Date(ms).toISOString().replace(".000Z", "Z") === input
}

const rank = (a: Pull, b: Pull) =>
  a.committerUtc < b.committerUtc ? 1 : a.committerUtc > b.committerUtc ? -1 : b.number - a.number

/** Decode and plan without credentials, I/O, or trusting tags as proof. */
export const planPreview = (input: unknown): Effect.Effect<PreviewPlan, PreviewBlocked> =>
  Effect.gen(function* () {
    const s = yield* parsePreviewEvidence(input)
    if (!s.complete || !s.source.protected || s.source.sha !== s.source.checkout)
      return yield* refused("Require a complete snapshot and the current protected dev checkout")
    const ids = new Set<number>()
    for (const pull of s.candidates) {
      if (ids.has(pull.number) || !canonicalDate(pull.committerUtc))
        return yield* refused("Duplicate PR or invalid commit UTC")
      ids.add(pull.number)
    }

    const desired = new Map<string, string>()
    // Newest head first, so the newest PRs are staged first; every eligible PR gets its own tag.
    const selection = s.candidates.filter(({ open }) => open).toSorted(rank)
    const candidates: PreviewPlan["candidates"][number][] = []
    for (const pull of selection) {
      if (!eligible(pull, s.source.sha)) {
        candidates.push({
          number: pull.number,
          sha: pull.sha,
          version: null,
          status: "ineligible",
          missing: [],
        })
        continue
      }
      if (pull.validation.sha !== pull.sha || pull.validation.state !== "success") {
        candidates.push({
          number: pull.number,
          sha: pull.sha,
          version: null,
          status: "waiting-validation",
          missing: [],
        })
        continue
      }
      if (!pull.baseVersion) return yield* refused("Missing base version for an eligible PR")
      const version = previewVersion(pull.baseVersion, pull.number, pull.committerUtc, pull.sha)
      const artifact = pull.artifact?.sha === pull.sha ? pull.artifact : undefined
      for (const name of previewPackages) {
        const bytes = artifact?.packages[name]
        if (
          bytes !== undefined &&
          bytes.registryIntegrity !== null &&
          bytes.registryIntegrity !== bytes.expectedIntegrity
        )
          return yield* refused(`Immutable npm bytes conflict for ${name}@${version}`)
      }
      // A channel moves only once every package of the candidate holds its exact bytes.
      const missing = previewPackages.filter(
        (name) => artifact?.packages[name].registryIntegrity == null,
      )
      const ready = missing.length === 0
      candidates.push({
        number: pull.number,
        sha: pull.sha,
        version,
        status: ready ? "ready" : "waiting-artifact",
        missing,
      })
      if (ready) desired.set(`pr-${pull.number}`, version)
    }

    const changes: PreviewChange[] = []
    for (const name of previewPackages) {
      const tags = s.tags[name]
      for (const [tag, version] of Object.entries(tags).sort(([a], [b]) => a.localeCompare(b))) {
        const named = ownedTag.exec(tag)
        if (!named) continue
        const owned = ownedVersion.exec(version)
        if (!owned || (named[1] !== undefined && named[1] !== owned[1]))
          return yield* refused(`Cannot establish ownership of existing tag ${tag} of ${name}`)
        if (!desired.has(tag)) changes.push({ op: "remove", package: name, tag, previous: version })
      }
      for (const [tag, version] of desired)
        if (tags[tag] !== version) changes.push({ op: "add", package: name, tag, version })
    }
    return { sourceSha: s.source.sha, candidates, changes }
  })

const read = (path: string) =>
  Effect.tryPromise({
    try: async (): Promise<unknown> => JSON.parse(await Bun.file(path).text()),
    catch: () => refused("Could not read the preview snapshot"),
  })

/** Compare trusted previews just before applying one operation and verify observed tag readback. */
export const verifyPreviewTransition = (
  before: unknown,
  after: unknown,
  operation: PreviewChange,
): Effect.Effect<void, PreviewBlocked> =>
  Effect.gen(function* () {
    const plan = yield* planPreview(before)
    const observed = yield* planPreview(after)
    const decode = Schema.decodeUnknownSync(Snapshot, { onExcessProperty: "error" })
    const old = decode(before)
    const next = decode(after)
    if (
      plan.sourceSha !== observed.sourceSha ||
      JSON.stringify(plan.candidates) !== JSON.stringify(observed.candidates) ||
      !plan.changes.some((change) => JSON.stringify(change) === JSON.stringify(operation))
    )
      return yield* refused(
        "Promotion evidence moved or the requested tag operation was not planned",
      )
    const expected = withPreviewTag(
      old.tags,
      operation.package,
      operation.tag,
      operation.op === "add" ? operation.version : undefined,
    )
    if (!samePreviewTags(expected, next.tags))
      return yield* refused("Registry readback changed a different tag or did not complete")
  })

// This entry point only prints a plan. It must not be installed as a publisher.
if (import.meta.main) {
  const path = Bun.argv[2]
  await Effect.runPromise(
    (path && Bun.argv.length === 3
      ? read(path).pipe(Effect.flatMap(planPreview))
      : Effect.fail(refused("Usage: bun scripts/npm-preview.ts <complete-evidence.json>"))
    ).pipe(
      Effect.andThen((plan) => Console.log(JSON.stringify(plan, null, 2))),
      Effect.catch((error) =>
        Console.error(error.detail).pipe(
          Effect.andThen(
            Effect.sync(() => {
              process.exitCode = 1
            }),
          ),
        ),
      ),
    ),
  )
}
