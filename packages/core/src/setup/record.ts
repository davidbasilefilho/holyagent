import { isAbsolute, join, resolve } from "node:path"

import { Effect, Schema } from "effect"

import { type Env, userFiles } from "./environment.ts"
import { SetupFailure } from "./errors.ts"
import { type JsonObject, readJsonObject, writeJsonObject } from "./json-file.ts"

/** One key setup added to a settings file: its path and the value it wrote there. */
export interface Recorded {
  readonly path: readonly [string, ...Array<string>]
  /** What setup wrote; for a list such as `permissions.deny`, the entries it added. */
  readonly value: unknown
}

/**
 * The answers `--git-instructions` accepts: `apply` writes `includeGitInstructions: false`, `keep`
 * leaves Claude Code's own git instructions in force, as they are without an answer. Setup no
 * longer asks; an answer is for a user who gives one, and a recorded answer still decodes.
 */
export const GIT_ANSWERS = ["apply", "keep"] as const

/** An answer of {@link GIT_ANSWERS}. */
export type GitAnswer = (typeof GIT_ANSWERS)[number]

/**
 * The answers to the compaction question of the project's shared settings: `apply` writes
 * HolyAgent's compaction keys there, `keep` leaves the file without them.
 */
export const COMPACTION_ANSWERS = ["apply", "keep"] as const

/** An answer of {@link COMPACTION_ANSWERS}. */
export type CompactionAnswer = (typeof COMPACTION_ANSWERS)[number]

const RecordedKey = Schema.Struct({
  path: Schema.NonEmptyArray(Schema.String),
  value: Schema.Unknown,
})

// What `pi install` is given as a source: `npm:<name>[@<specifier>]` for a registry package, or the
// absolute directory of the installed HolyAgent package. `pi remove` later receives the entry as an
// argument, so a record that holds anything else (an option such as `--approve`, say) is refused
// when it is read, never run.
const NPM_PACKAGE_SOURCE = /^npm:(?:@[A-Za-z0-9][\w.~-]*\/)?[A-Za-z0-9][\w.~-]*(?:@[\w.^~+-]+)?$/

/** Whether a recorded Pi package entry is a source setup could have installed. */
const isPackageSource = (source: string): boolean =>
  !source.startsWith("-") && (NPM_PACKAGE_SOURCE.test(source) || isAbsolute(source))

const PackageSource = Schema.String.check(
  Schema.makeFilter((source: string) =>
    isPackageSource(source)
      ? undefined
      : "a package must be npm:<name>[@<specifier>] or an absolute path",
  ),
)

const RecordFile = Schema.Struct({
  files: Schema.Record(
    Schema.String,
    Schema.Struct({
      keys: Schema.Array(RecordedKey),
      gitInstructions: Schema.optionalKey(Schema.Literals(GIT_ANSWERS)),
      compaction: Schema.optionalKey(Schema.Literals(COMPACTION_ANSWERS)),
      packages: Schema.optionalKey(Schema.Array(PackageSource)),
    }),
  ),
})

/** What the record holds for one settings file. */
interface FileRecord {
  readonly keys: ReadonlyArray<Recorded>
  /** The answer given with `--git-instructions`, once given. */
  readonly gitInstructions?: GitAnswer
  /** The answer to the compaction question of the project's shared settings, once given. */
  readonly compaction?: CompactionAnswer
  /**
   * The package sources `pi install` added to a Pi settings file: what turning Pi off removes with
   * `pi remove`. Kept apart from `keys`, because a package is taken out by Pi's own command, never
   * by editing the file, and `--undo` leaves the packages installed.
   */
  readonly packages?: ReadonlyArray<string>
}

/**
 * Where setup keeps what it added and what the user answered, one record for all settings files:
 * `holyagent/setup-records.json` in the user's Claude Code folder (`CLAUDE_CONFIG_DIR`, else
 * `~/.claude`). It lives outside the project, so a repository cannot forge it to steer `--undo`.
 */
export const recordPath = (env: Env) =>
  join(userFiles(env).claudeDir, "holyagent", "setup-records.json")

/** The settings file as the record names it: an absolute path. */
const keyOf = (file: string) => resolve(file)

type Records = Readonly<Record<string, FileRecord>>

const load = (env: Env): Effect.Effect<Records, SetupFailure> =>
  Effect.gen(function* () {
    const path = recordPath(env)
    const raw = yield* readJsonObject(path)
    if (Object.keys(raw).length === 0) return {}
    const decoded = yield* Schema.decodeUnknownEffect(RecordFile)(raw, {
      onExcessProperty: "error",
    }).pipe(
      Effect.mapError(
        (error) =>
          new SetupFailure({
            message: `${path} is not a setup record: ${error.message}; fix or delete it`,
          }),
      ),
    )
    return decoded.files
  })

const save = (env: Env, files: Records) => {
  const body: JsonObject = {
    files: Object.fromEntries(
      Object.entries(files).map(([file, { keys, gitInstructions, compaction, packages }]) => [
        file,
        {
          keys: keys.map((key) => ({ ...key })),
          ...(gitInstructions === undefined ? {} : { gitInstructions }),
          ...(compaction === undefined ? {} : { compaction }),
          ...(packages === undefined ? {} : { packages: [...packages] }),
        },
      ]),
    ),
  }
  // It names absolute project paths: readable by the user alone.
  return writeJsonObject(recordPath(env), body, { mode: 0o600 })
}

/**
 * What setup recorded as added to the settings file `file`; nothing when it recorded none. Fails
 * with SetupFailure when the record exists but cannot be decoded.
 */
export const readRecorded = Effect.fn("readRecorded")(function* (env: Env, file: string) {
  return (yield* load(env))[keyOf(file)]?.keys ?? ([] as ReadonlyArray<Recorded>)
})

/**
 * The answer recorded for the compaction question of the settings file `file`, or undefined while
 * it is unanswered. Fails with SetupFailure when the record exists but cannot be decoded.
 */
export const readCompactionAnswer = Effect.fn("readCompactionAnswer")(function* (
  env: Env,
  file: string,
) {
  return (yield* load(env))[keyOf(file)]?.compaction
})

/**
 * Records `answer` as the `--git-instructions` answer of the settings file `file`, keeping the keys
 * recorded for it. Fails with SetupFailure when the record cannot be decoded or written.
 */
export const recordGitAnswer = Effect.fn("recordGitAnswer")(function* (
  env: Env,
  file: string,
  answer: GitAnswer,
) {
  const files = yield* load(env)
  const key = keyOf(file)
  yield* save(env, {
    ...files,
    [key]: { ...files[key], keys: files[key]?.keys ?? [], gitInstructions: answer },
  })
})

/**
 * Records `answer` as the answer to the compaction question of the settings file `file`, keeping
 * the keys and the git answer recorded for it. Fails with SetupFailure when the record cannot be
 * decoded or written.
 */
export const recordCompactionAnswer = Effect.fn("recordCompactionAnswer")(function* (
  env: Env,
  file: string,
  answer: CompactionAnswer,
) {
  const files = yield* load(env)
  const key = keyOf(file)
  yield* save(env, {
    ...files,
    [key]: { ...files[key], keys: files[key]?.keys ?? [], compaction: answer },
  })
})

/**
 * Adds `added` to the record of `file`, merging with earlier records: a key recorded again replaces
 * its older entry. Fails with SetupFailure when the record cannot be decoded or written.
 */
export const addRecorded = Effect.fn("addRecorded")(function* (
  env: Env,
  file: string,
  added: ReadonlyArray<Recorded>,
) {
  if (added.length === 0) return
  const files = yield* load(env)
  const key = keyOf(file)
  const names = new Set(added.map((item) => item.path.join("\0")))
  const earlier = (files[key]?.keys ?? []).filter((item) => !names.has(item.path.join("\0")))
  yield* save(env, { ...files, [key]: { ...files[key], keys: [...earlier, ...added] } })
})

/**
 * Forgets the record of `file`, answers included, after `--undo` handled it: a key that stayed is
 * the user's now. The packages recorded for the file stay, since `--undo` leaves them installed and
 * only turning Pi off removes them ({@link removeRecordedPackages}). Fails with SetupFailure when
 * the record cannot be decoded or written.
 */
export const clearRecorded = Effect.fn("clearRecorded")(function* (env: Env, file: string) {
  const files = yield* load(env)
  const key = keyOf(file)
  if (!(key in files)) return
  const packages = files[key]?.packages ?? []
  const others = Object.entries(files).filter(([name]) => name !== key)
  yield* save(
    env,
    Object.fromEntries(packages.length === 0 ? others : [...others, [key, { keys: [], packages }]]),
  )
})

/**
 * The package sources setup recorded as installed by `pi install`, with the Pi settings file each
 * went into; files with none are left out. Fails with SetupFailure when the record cannot be
 * decoded.
 */
export const listRecordedPackages = Effect.fn("listRecordedPackages")(function* (env: Env) {
  return Object.entries(yield* load(env)).flatMap(([file, { packages = [] }]) =>
    packages.length === 0 ? [] : [{ file, packages }],
  )
})

/**
 * Records that setup installed the package `source` into the Pi settings file `file`, so turning Pi
 * off can take it back out; a source already recorded stays once. Fails with SetupFailure when the
 * source is not one the record accepts (`npm:<name>[@<specifier>]` or an absolute path), or when
 * the record cannot be decoded or written.
 */
export const addRecordedPackage = Effect.fn("addRecordedPackage")(function* (
  env: Env,
  file: string,
  source: string,
) {
  if (!isPackageSource(source))
    return yield* new SetupFailure({
      message: `${JSON.stringify(source)} is not npm:<name>[@<specifier>] or an absolute path`,
    })
  const files = yield* load(env)
  const key = keyOf(file)
  const earlier = files[key]?.packages ?? []
  if (earlier.includes(source)) return
  yield* save(env, {
    ...files,
    [key]: { ...files[key], keys: files[key]?.keys ?? [], packages: [...earlier, source] },
  })
})

/**
 * Forgets recorded packages of `file` after turning Pi off handled them (removed, or found changed
 * and kept: what stays is the user's now); the file's entry goes when nothing else is left. Fails
 * with SetupFailure when the record cannot be decoded or written.
 */
export const removeRecordedPackages = Effect.fn("removeRecordedPackages")(function* (
  env: Env,
  file: string,
  removed: ReadonlyArray<string>,
) {
  if (removed.length === 0) return
  const files = yield* load(env)
  const key = keyOf(file)
  const current = files[key]
  const left = (current?.packages ?? []).filter((source) => !removed.includes(source))
  if (current === undefined || left.length === (current.packages ?? []).length) return
  const { packages: _gone, ...rest } = current
  const others = Object.entries(files).filter(([name]) => name !== key)
  const emptied =
    left.length === 0 &&
    current.keys.length === 0 &&
    current.gitInstructions === undefined &&
    current.compaction === undefined
  yield* save(
    env,
    Object.fromEntries(
      emptied ? others : [...others, [key, left.length === 0 ? rest : { ...rest, packages: left }]],
    ),
  )
})

/**
 * Forgets some keys of the record of `file`, after a revert handled them, and keeps the others and
 * the answers; the file's entry goes when nothing is left. Fails with SetupFailure when the record
 * cannot be decoded or written.
 */
export const removeRecorded = Effect.fn("removeRecorded")(function* (
  env: Env,
  file: string,
  removed: ReadonlyArray<Recorded["path"]>,
) {
  if (removed.length === 0) return
  const files = yield* load(env)
  const key = keyOf(file)
  const names = new Set(removed.map((path) => path.join("\0")))
  const current = files[key]
  const left = (current?.keys ?? []).filter((item) => !names.has(item.path.join("\0")))
  if (current === undefined || left.length === current.keys.length) return
  const others = Object.entries(files).filter(([name]) => name !== key)
  const emptied =
    left.length === 0 &&
    current.gitInstructions === undefined &&
    current.compaction === undefined &&
    (current.packages ?? []).length === 0
  yield* save(
    env,
    Object.fromEntries(emptied ? others : [...others, [key, { ...current, keys: left }]]),
  )
})
