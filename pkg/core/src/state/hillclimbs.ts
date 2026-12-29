import { rm } from "node:fs/promises"
import { join } from "node:path"

import { Clock, Effect, Schema } from "effect"

import { sha256 } from "../domain/hillclimb-skill.ts"
import { Hillclimb, HillclimbName } from "../domain/hillclimb.ts"
import { Text, Timestamp } from "../domain/primitives.ts"
import { CorruptRecord } from "./errors.ts"
import { commitFile, encodeJson, hasCode, io, readJson, readText } from "./files.ts"
import { hillclimbFile, hillclimbsFolder, localFile } from "./layout.ts"
import { ensureLocalDirectory, requireRealDirectory } from "./local.ts"
import { type Patience, STATE_PATIENCE, withFileLock, withStateLock } from "./lock.ts"
import { personHere, requireImpersonal } from "./person.ts"
import { scanMatching } from "./scan.ts"
import { cloneFolder, commitState, type Environment, type Resolved } from "./tree.ts"

// Saved hillclimbs live in `hillclimbs/<name>.json` of the state folder, so they travel with the
// state in every mode: committed on the state branch, with the work, or kept out of git. Whether
// this clone has approved a record is the clone's own decision, so the approvals are kept where no
// checkout, fetched branch or commit can supply them: `holyagent/hillclimb-approvals.json` in the
// git common directory. (A state folder, even its `local/`, can arrive tracked from a remote.)

/** The file name of this clone's approvals. */
const APPROVALS = "hillclimb-approvals.json"

/** Where a command works: the work tree, the state folder and the environment git runs in. */
export interface HillclimbPlace {
  /** The top-level folder of the work tree, whose clone holds the approvals. */
  readonly root: string
  /** The state folder, which holds the records. */
  readonly directory: string
  /** The environment git runs in. */
  readonly env: Environment
}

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

const JsonValue = Schema.fromJsonString(Schema.Unknown)

/** An object without some of its keys; anything else as it is, for the decode to judge. */
const without = (value: unknown, keys: ReadonlyArray<string>): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
    : value

/**
 * A record saved up to 0.5.1 could hold the target and the stretch of a run. They are left out when
 * it is read, since each run sets its own; the file and its approval stay as they are until the
 * next save.
 */
const withoutGoals = (value: unknown): unknown => {
  if (typeof value !== "object" || value === null) return value
  const { criteria, stop } = value as { readonly criteria?: unknown; readonly stop?: unknown }
  return {
    ...value,
    ...(Array.isArray(criteria)
      ? { criteria: criteria.map((criterion) => without(criterion, ["threshold", "stretch"])) }
      : {}),
    ...(stop === undefined ? {} : { stop: without(stop, ["target"]) }),
  }
}

/** The approvals of this clone, by hillclimb name. */
export type Approvals = Readonly<Record<string, Approval>>

/**
 * The file of this clone's approvals: in the git common directory, so only a command on this clone
 * writes it. Outside a git repository there is no transport to guard against, and the file sits in
 * the state folder's `local/`.
 */
const approvalsFile = (place: HillclimbPlace) =>
  cloneFolder(place.root, place.env).pipe(
    Effect.map((folder) =>
      folder === undefined ? localFile(place.directory, APPROVALS) : join(folder, APPROVALS),
    ),
  )

/** Reads this clone's approvals; a clone that approved nothing reads as empty. */
export const readApprovals = (place: HillclimbPlace) =>
  approvalsFile(place).pipe(
    Effect.flatMap((path) => readJson(ApprovalsFile, path)),
    Effect.map((file): Approvals => file?.approved ?? {}),
  )

/**
 * Reads every saved hillclimb, by name. Each file decodes strictly and sits at the name it holds; a
 * file that does not is reported with its path. A project with none reads as empty. A `hillclimbs/`
 * that is a link or a file is refused: the state worktree can come from a remote, and every write
 * into a link would leave it.
 */
export const readHillclimbs = (directory: string) =>
  Effect.gen(function* () {
    yield* requireRealDirectory(
      hillclimbsFolder(directory),
      "the saved hillclimbs folder must be a real directory, not a link or a file, because writes into it would leave the state worktree; remove it",
    )
    const files = yield* io(directory, () => scanMatching(directory, "hillclimbs/*.json")).pipe(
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
          const record = yield* Schema.decodeUnknownEffect(JsonValue, {
            onExcessProperty: "error",
          })(text).pipe(
            Effect.map(withoutGoals),
            Effect.flatMap(Schema.decodeUnknownEffect(Hillclimb, { onExcessProperty: "error" })),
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
 * Runs `use` under a lock on the clone's approvals file, which every work tree of the clone shares
 * (the state lock is per state folder). Outside a git repository the state lock is the only lock.
 */
const withApprovalsLock = <A, E, R, F>(
  place: HillclimbPlace,
  use: Effect.Effect<A, E, R>,
  patience: Patience,
  authorize: Effect.Effect<void, F>,
) =>
  cloneFolder(place.root, place.env).pipe(
    Effect.flatMap((folder) =>
      folder === undefined
        ? use
        : withFileLock(join(folder, "hillclimb-approvals.lock"), use, patience, authorize),
    ),
  )

/**
 * Applies a transition to the saved hillclimbs under the state lock, like `updateState` does for
 * Intents: lock, read, run the transition, write only what it changed, and commit the changed
 * records on the state branch (nothing is committed in the other modes). The approvals file is the
 * clone's own (see {@link HillclimbPlace}) and never committed; it is written under its own lock
 * after the records. Everything is encoded before the first file is written. `resolved` is what
 * `resolveState` found; `authorize` is checked before the locks and every write.
 */
export const updateHillclimbs = <A extends HillclimbChange, E, F = never>(
  place: HillclimbPlace,
  transition: (state: HillclimbState) => Effect.Effect<A, E>,
  options: {
    readonly patience?: Patience
    readonly resolved?: Resolved | undefined
    readonly authorize?: Effect.Effect<void, F>
  } = {},
) => {
  const { directory, env } = place
  const patience = options.patience ?? STATE_PATIENCE
  const authorize = options.authorize ?? (Effect.void as Effect.Effect<void, F>)
  return withStateLock(
    directory,
    withApprovalsLock(
      place,
      Effect.gen(function* () {
        const hillclimbs = yield* readHillclimbs(directory)
        const approvals = yield* readApprovals(place)
        const change = yield* transition({ hillclimbs, approvals })
        const files: Array<{ readonly path: string; readonly content: string }> = []
        const approved: Record<string, Approval> = { ...approvals }
        const person = yield* personHere(directory, env, options.resolved)
        for (const { record, approval } of change.write ?? []) {
          const earlier = hillclimbs.find((item) => item.record.name === record.name)
          yield* requireImpersonal(person, earlier?.record, record)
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
          (change.write?.length ?? 0) +
            (change.approve?.length ?? 0) +
            (change.remove?.length ?? 0) >
          0
        const approvalsContent = yield* encodeJson(ApprovalsFile, { approved })
        const approvalsPath = yield* approvalsFile(place)
        yield* Effect.uninterruptible(
          Effect.gen(function* () {
            yield* authorize
            for (const file of files) yield* commitFile(file.path, file.content)
            for (const name of change.remove ?? [])
              yield* io(hillclimbFile(directory, name), () =>
                rm(hillclimbFile(directory, name), { force: true }),
              )
            if (changesApprovals) {
              // The state folder's `local/` holds the file only outside a git repository.
              if (approvalsPath === localFile(directory, APPROVALS))
                yield* ensureLocalDirectory(directory)
              yield* commitFile(approvalsPath, approvalsContent)
            }
            if ((change.write?.length ?? 0) + (change.remove?.length ?? 0) > 0)
              yield* commitState(directory, env, describe(change), [], options.resolved)
          }),
        )
        return change
      }),
      patience,
      authorize,
    ),
    patience,
    authorize,
  )
}
