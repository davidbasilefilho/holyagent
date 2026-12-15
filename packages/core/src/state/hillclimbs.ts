import { rm } from "node:fs/promises"
import { join } from "node:path"

import { Clock, Effect, Schema } from "effect"

import { sha256 } from "../domain/hillclimb-skill.ts"
import { Hillclimb, HillclimbName } from "../domain/hillclimb.ts"
import { toPosix } from "../domain/paths.ts"
import { Text, Timestamp } from "../domain/primitives.ts"
import { CorruptRecord } from "./errors.ts"
import { commitFile, encodeJson, hasCode, io, readJson, readText } from "./files.ts"
import { hillclimbFile, localFile } from "./layout.ts"
import { ensureLocalDirectory } from "./local.ts"
import { type Patience, STATE_PATIENCE, withStateLock } from "./lock.ts"
import { scanMatching } from "./scan.ts"
import { commitState, type Environment, type Resolved } from "./tree.ts"

// Saved hillclimbs live in `hillclimbs/<name>.json` of the state folder, so they travel with the
// state in every mode: committed on the state branch, with the work, or kept out of git. Whether
// this clone has approved a record is per-clone and lives in `local/hillclimb-approvals.json`.

/**
 * A saved hillclimb as read from disk, with the hash of the bytes of its file. The hash is what an
 * approval binds to: the same bytes on another clone have the same hash, and any change to the file
 * is a different one, which is pending again.
 */
export interface StoredHillclimb {
  readonly record: Hillclimb
  readonly hash: string
}

/** How a clone came to approve a record: it saved it here, or the user approved it. */
const Approval = Schema.Struct({
  hash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  how: Schema.Literals(["saved", "approved"]),
  at: Timestamp,
  /** The user's own words, kept when they approved a record from elsewhere. */
  answer: Schema.optionalKey(Text),
})
/** One approval of a record on this clone. */
export type Approval = typeof Approval.Type

const ApprovalsFile = Schema.Struct({ approved: Schema.Record(HillclimbName, Approval) })

/** The approvals of this clone, by hillclimb name. */
export type Approvals = Readonly<Record<string, Approval>>

const approvalsFile = (directory: string) => localFile(directory, "hillclimb-approvals.json")

/** Reads this clone's approvals; a clone that approved nothing reads as empty. */
export const readApprovals = (directory: string) =>
  readJson(ApprovalsFile, approvalsFile(directory)).pipe(
    Effect.map((file): Approvals => file?.approved ?? {}),
  )

/**
 * Reads every saved hillclimb, by name. Each file decodes strictly and sits at the name it holds; a
 * file that does not is reported with its path. A project with none reads as empty.
 */
export const readHillclimbs = (directory: string) =>
  Effect.gen(function* () {
    const files = yield* io(directory, () => scanMatching(directory, "hillclimbs/*.json")).pipe(
      Effect.map((paths) => paths.map((path) => toPosix(path))),
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([] as ReadonlyArray<string>),
      ),
    )
    const read = yield* Effect.forEach(
      files,
      (file) =>
        Effect.gen(function* () {
          const path = join(directory, file)
          const text = yield* readText(path)
          if (text === undefined) return []
          const record = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Hillclimb), {
            onExcessProperty: "error",
          })(text).pipe(
            Effect.mapError((error) => new CorruptRecord({ path, reason: error.message })),
          )
          if (path !== hillclimbFile(directory, record.name))
            return yield* new CorruptRecord({
              path,
              reason: `the record belongs in ${hillclimbFile(directory, record.name)}`,
            })
          return [{ record, hash: sha256(text) } satisfies StoredHillclimb]
        }),
      { concurrency: 8 },
    )
    return read.flat().toSorted((a, b) => a.record.name.localeCompare(b.record.name))
  })

/** What a hillclimb transaction reads: every record and this clone's approvals. */
export interface HillclimbState {
  readonly hillclimbs: ReadonlyArray<StoredHillclimb>
  readonly approvals: Approvals
}

/**
 * What a transition changes: records to write (each approved on this clone as the new bytes, saved
 * or approved by the user), approvals to add for records already stored, and names to remove.
 */
export interface HillclimbChange {
  readonly write?: ReadonlyArray<{
    readonly record: Hillclimb
    readonly approval: Pick<Approval, "how" | "answer">
  }>
  readonly approve?: ReadonlyArray<{
    readonly name: string
    readonly approval: Pick<Approval, "how" | "answer">
  }>
  readonly remove?: ReadonlyArray<string>
}

const MAX_LISTED = 3

/** The subject of the state commit for a change. */
const describe = (change: HillclimbChange): string => {
  const names = [
    ...(change.write ?? []).map(({ record }) => `hillclimb ${record.name}`),
    ...(change.remove ?? []).map((name) => `remove hillclimb ${name}`),
  ]
  return `chore(state): record ${names.length === 0 ? "hillclimbs" : names.slice(0, MAX_LISTED).join(", ")}`
}

/**
 * Applies a transition to the saved hillclimbs under the state lock, like `updateState` does for
 * Intents: lock, read, run the transition, write only what it changed, and commit the changed
 * records on the state branch (nothing is committed in the other modes). The approvals file is
 * per-clone and never committed. Everything is encoded before the first file is written. `resolved`
 * is what `resolveState` found; `authorize` is checked before the lock and every write.
 */
export const updateHillclimbs = <A extends HillclimbChange, E, F = never>(
  directory: string,
  transition: (state: HillclimbState) => Effect.Effect<A, E>,
  env: Environment = {},
  patience: Patience = STATE_PATIENCE,
  resolved?: Resolved,
  authorize: Effect.Effect<void, F> = Effect.void,
) =>
  withStateLock(
    directory,
    Effect.gen(function* () {
      const hillclimbs = yield* readHillclimbs(directory)
      const approvals = yield* readApprovals(directory)
      const change = yield* transition({ hillclimbs, approvals })
      const files: Array<{ readonly path: string; readonly content: string }> = []
      const approved: Record<string, Approval> = { ...approvals }
      for (const { record, approval } of change.write ?? []) {
        const content = yield* encodeJson(Hillclimb, record)
        files.push({ path: hillclimbFile(directory, record.name), content })
        approved[record.name] = { hash: sha256(content), at: record.updatedAt, ...approval }
      }
      const at = new Date(yield* Clock.currentTimeMillis).toISOString()
      for (const { name, approval } of change.approve ?? []) {
        const stored = hillclimbs.find((item) => item.record.name === name)
        if (stored !== undefined) approved[name] = { hash: stored.hash, at, ...approval }
      }
      for (const name of change.remove ?? []) delete approved[name]
      const changesApprovals =
        (change.write?.length ?? 0) + (change.approve?.length ?? 0) + (change.remove?.length ?? 0) >
        0
      const approvalsContent = yield* encodeJson(ApprovalsFile, { approved })
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          yield* authorize
          for (const file of files) yield* commitFile(file.path, file.content)
          for (const name of change.remove ?? [])
            yield* io(hillclimbFile(directory, name), () =>
              rm(hillclimbFile(directory, name), { force: true }),
            )
          if (changesApprovals) {
            yield* ensureLocalDirectory(directory)
            yield* commitFile(approvalsFile(directory), approvalsContent)
          }
          if ((change.write?.length ?? 0) + (change.remove?.length ?? 0) > 0)
            yield* commitState(directory, env, describe(change), [], resolved)
        }),
      )
      return change
    }),
    patience,
    authorize,
  )
