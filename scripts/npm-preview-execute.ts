import { Effect } from "effect"

import {
  planPreview,
  PreviewBlocked,
  type PreviewChange,
  type PreviewEvidence,
  type PreviewPackage,
  PreviewSourceMoved,
  samePreviewTags,
  verifyPreviewTransition,
  withPreviewTag,
} from "./npm-preview.ts"

/** The exact protected source and one operation derived from fresh validation. */
export type PreviewOperation =
  | {
      readonly op: "stage"
      readonly source: string
      readonly package: PreviewPackage
      readonly number: number
      readonly head: string
    }
  | { readonly op: "tag"; readonly source: string; readonly change: PreviewChange }

/** These ports must run under a trusted caller. There is deliberately no live adapter here. */
export interface PreviewExecution {
  readonly evidence: () => Effect.Effect<PreviewEvidence, PreviewBlocked>
  readonly pack: (
    name: PreviewPackage,
    number: number,
    head: string,
    utc: string,
  ) => Effect.Effect<{ readonly version: string; readonly archive: Uint8Array }, PreviewBlocked>
  readonly publish: (
    name: PreviewPackage,
    version: string,
    archive: Uint8Array,
    stagingTag: string,
  ) => Effect.Effect<void, PreviewBlocked>
  readonly tag: (change: PreviewChange) => Effect.Effect<void, PreviewBlocked>
}

const deny = (detail: string) => new PreviewBlocked({ detail })
const signature = (archive: Uint8Array) =>
  `sha512-${new Bun.CryptoHasher("sha512").update(archive).digest("base64")}`

/**
 * Execute one validated operation. Staging one package's immutable bytes never promotes a
 * user-facing tag.
 */
export const executePreview = Effect.fn("executeOneValidatedPreview")(function* (
  operation: PreviewOperation,
  io: PreviewExecution,
) {
  const first = yield* io.evidence()
  const plan = yield* planPreview(first)
  if (plan.sourceSha !== operation.source)
    return yield* new PreviewSourceMoved({ detail: "The protected preview source moved" })
  if (operation.op === "tag") {
    // No mutable parameters or caller-provided authorization can escape the current plan.
    if (!plan.changes.some((change) => JSON.stringify(change) === JSON.stringify(operation.change)))
      return yield* deny("The tag operation no longer matches current preview evidence")
    yield* io.tag(operation.change)
    const readback = yield* io.evidence()
    yield* verifyPreviewTransition(first, readback, operation.change)
    return "tag-verified" as const
  }

  const exact = plan.candidates.find(
    ({ number, sha }) => number === operation.number && sha === operation.head,
  )
  const evidence = first.candidates.find(
    ({ number, sha }) => number === operation.number && sha === operation.head,
  )
  const name = operation.package
  const identity = evidence?.artifact
  const expectedIntegrity = identity?.packages[name].expectedIntegrity
  if (
    exact?.version == null ||
    evidence === undefined ||
    identity?.sha !== operation.head ||
    expectedIntegrity === undefined ||
    (exact.status !== "waiting-artifact" && exact.status !== "ready")
  )
    return yield* deny("The exact PR head is not exactly validated for staging")
  if (!exact.missing.includes(name)) return "already-staged" as const

  const archive = yield* io.pack(name, operation.number, operation.head, evidence.committerUtc)
  if (archive.version !== exact.version || signature(archive.archive) !== expectedIntegrity)
    return yield* deny("The staged archive is not the validated immutable package")

  const before = yield* io.evidence()
  const fresh = yield* planPreview(before)
  const current = before.candidates.find(({ number }) => number === operation.number)
  const staging = `pr-staged-${operation.number}-${operation.head}`
  if (
    fresh.sourceSha !== plan.sourceSha ||
    JSON.stringify(fresh.candidates) !== JSON.stringify(plan.candidates) ||
    current?.artifact?.packages[name].expectedIntegrity !== expectedIntegrity ||
    !samePreviewTags(first.tags, before.tags) ||
    Object.hasOwn(before.tags[name], staging)
  )
    return yield* deny("Preview evidence moved while staging the archive")

  yield* io.publish(name, exact.version, archive.archive, staging)
  const after = yield* io.evidence()
  const observed = yield* planPreview(after)
  const expected = fresh.candidates.map((candidate) => {
    if (candidate.number !== exact.number) return candidate
    const missing = candidate.missing.filter((other) => other !== name)
    return { ...candidate, status: missing.length === 0 ? "ready" : "waiting-artifact", missing }
  })
  if (
    observed.sourceSha !== fresh.sourceSha ||
    JSON.stringify(observed.candidates) !== JSON.stringify(expected) ||
    after.candidates.find(({ number }) => number === exact.number)?.artifact?.packages[name]
      .registryIntegrity !== expectedIntegrity ||
    !samePreviewTags(withPreviewTag(before.tags, name, staging, exact.version), after.tags)
  )
    return yield* deny(
      "Preview staging readback disagreed. Inspect registry state before any retry.",
    )
  return "stage-verified" as const
})
