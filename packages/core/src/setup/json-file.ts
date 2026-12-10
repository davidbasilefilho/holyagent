import { basename, dirname, join } from "node:path"

import { Effect, Equal, Schema } from "effect"

import { fileSystem } from "../ports/filesystem.ts"
import { SetupFailure } from "./errors.ts"

/** A JSON object whose values are left untouched; used for files the user also edits by hand. */
export type JsonObject = { readonly [key: string]: unknown }

const JsonObjectText = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown), {
  space: 2,
})

const strict = { onExcessProperty: "error" } as const

const empty: JsonObject = {}

/** Runs a file operation, turning a rejection into a SetupFailure that names the path. */
export const fileOperation = <A>(path: string, what: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) =>
      new SetupFailure({
        message: `cannot ${what} ${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
      }),
  })

/** Whether decoded JSON is a plain object (not an array, null or a scalar). */
export const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Whether a file exists; any failure to find out counts as not existing. */
export const fileExists = (path: string) =>
  fileSystem.pipe(
    Effect.flatMap((fs) =>
      Effect.tryPromise(() =>
        fs.stat(path).then(
          () => true,
          (error: NodeJS.ErrnoException) =>
            error.code === "ENOENT" ? false : Promise.reject(error),
        ),
      ),
    ),
    Effect.orElseSucceed(() => false),
  )

/**
 * Reads a JSON object file. A missing file, and a file that is empty or only whitespace, is an
 * empty object; a file that is not a JSON object fails with a message naming the file, so a
 * hand-edited file is never overwritten.
 */
export const readJsonObject = (path: string) =>
  readJsonObjectSnapshot(path).pipe(Effect.map((snapshot) => snapshot.value))

/** A JSON object file as read: the object, and the text it came from (`undefined` when missing). */
export interface JsonSnapshot {
  readonly value: JsonObject
  readonly text: string | undefined
}

/**
 * Reads a JSON object file like {@link readJsonObject} and also returns its text, so a later write
 * can check that the file did not change in between (see {@link writeJsonObjectIfUnchanged}).
 */
export const readJsonObjectSnapshot = (path: string) =>
  Effect.gen(function* () {
    const text = yield* readJsonText(path)
    if (text === undefined) return { value: empty, text } satisfies JsonSnapshot
    return { value: yield* decodeJsonObject(path, text), text } satisfies JsonSnapshot
  })

/** Reads a file's text, or `undefined` when it does not exist. */
export const readJsonText = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    if (
      !(yield* fileOperation(path, "read", () =>
        fs.stat(path).then(
          () => true,
          (error: NodeJS.ErrnoException) =>
            error.code === "ENOENT" ? false : Promise.reject(error),
        ),
      ))
    )
      return undefined
    return yield* fileOperation(path, "read", () => fs.readFile(path, "utf8"))
  })

/**
 * Decodes the text of a JSON object file: empty or whitespace is an empty object; anything that is
 * not a JSON object fails with a message naming `path`.
 */
export const decodeJsonObject = (path: string, text: string) =>
  text.trim() === ""
    ? Effect.succeed(empty)
    : Schema.decodeUnknownEffect(JsonObjectText)(text, strict).pipe(
        Effect.mapError(
          (error) =>
            new SetupFailure({ message: `${path} is not a JSON object: ${error.message}` }),
        ),
      )

/**
 * Removes a file only while it still has the text `unchangedSince` (`undefined` for a file read as
 * missing), and returns whether the file is now gone by this call or was gone already. The text is
 * compared just before the removal.
 */
export const removeFileIfUnchanged = (path: string, unchangedSince: string | undefined) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    const text = yield* readJsonText(path)
    if (text === undefined) return unchangedSince === undefined
    if (text !== unchangedSince) return false
    yield* fileOperation(path, "remove", () => fs.rm(path, { force: true }))
    return true
  })

/**
 * Writes a JSON object with two-space indentation and a final newline. The text goes to a temporary
 * file next to the target, created exclusively with the final mode, and is renamed over it, so
 * readers never see a partial file. A symlink is written through to its real file, and an existing
 * file keeps its permissions unless `mode` is set. A temporary file left over from an earlier run
 * makes the write fail rather than be overwritten.
 */
export const writeJsonObject = (
  path: string,
  value: JsonObject,
  options?: { readonly mode?: number },
) => replaceJsonObject(path, value, options).pipe(Effect.asVoid)

/**
 * Like {@link writeJsonObject}, but writes only when the file still has the text `unchangedSince`
 * (from {@link readJsonObjectSnapshot}, `undefined` for a missing file); the check runs just before
 * the rename, so the window in which another program's update could be lost is the rename itself.
 * Returns whether it wrote.
 */
export const writeJsonObjectIfUnchanged = (
  path: string,
  value: JsonObject,
  unchangedSince: string | undefined,
  options?: { readonly mode?: number },
) => replaceJsonObject(path, value, options, { text: unchangedSince })

const replaceJsonObject = (
  path: string,
  value: JsonObject,
  options?: { readonly mode?: number },
  snapshot?: { readonly text: string | undefined },
) =>
  Effect.gen(function* () {
    const fs = yield* fileSystem
    const exists = yield* fileOperation(path, "write", () =>
      fs.stat(path).then(
        () => true,
        (error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? false : Promise.reject(error)),
      ),
    )
    const target = exists ? yield* fileOperation(path, "write", () => fs.realpath(path)) : path
    const mode =
      options?.mode ??
      (exists
        ? (yield* fileOperation(target, "write", () => fs.stat(target))).mode & 0o777
        : undefined)
    const text =
      (yield* Schema.encodeEffect(JsonObjectText)(value, strict).pipe(
        Effect.mapError(
          (error) => new SetupFailure({ message: `cannot encode ${path}: ${error.message}` }),
        ),
      )) + "\n"
    const temporary = join(dirname(target), `.${basename(target)}.${process.pid}.tmp`)
    yield* fileOperation(dirname(target), "write", () =>
      fs.mkdir(dirname(target), { recursive: true }),
    )
    // Exclusive creation (`wx`) fails on any existing entry, a stale file or a symlink included, so
    // one is never followed or overwritten. With a known mode it is set at creation, so the file is
    // not readable with default permissions, not even briefly.
    yield* Effect.tryPromise({
      try: () =>
        fs.writeFile(temporary, text, { flag: "wx", ...(mode === undefined ? {} : { mode }) }),
      catch: (cause) => cause as NodeJS.ErrnoException,
    }).pipe(
      Effect.catch((error) =>
        // `EEXIST` means the entry was there before and is not ours to remove; any other failure
        // (a full disk, an I/O error) may have left our own partial file, which would block the
        // next run with the same process id.
        (error.code === "EEXIST"
          ? Effect.void
          : Effect.ignore(
              fileOperation(temporary, "remove", () => fs.rm(temporary, { force: true })),
            )
        ).pipe(
          Effect.andThen(
            Effect.fail(
              new SetupFailure({
                message: `cannot write ${temporary}: ${error instanceof Error ? error.message : String(error)}`,
              }),
            ),
          ),
        ),
      ),
    )
    return yield* Effect.gen(function* () {
      // Creation applies the umask; chmod sets the exact mode.
      if (mode !== undefined)
        yield* fileOperation(temporary, "write", () => fs.chmod(temporary, mode))
      if (snapshot !== undefined && (yield* readJsonText(target)) !== snapshot.text) {
        yield* fileOperation(temporary, "remove", () => fs.rm(temporary, { force: true }))
        return false
      }
      yield* fileOperation(target, "write", () => fs.rename(temporary, target))
      return true
    }).pipe(
      Effect.onError(() =>
        Effect.ignore(fileOperation(temporary, "remove", () => fs.rm(temporary, { force: true }))),
      ),
    )
  })

/** A value that should exist at a key path, reported at the depth of the path. */
export interface Default {
  readonly path: readonly [string, ...Array<string>]
  readonly value: unknown
  /**
   * Replace a different existing value instead of keeping it; false when absent. Only for a key
   * whose default an explicit setup run reapplies, since every other key stays the user's.
   */
  readonly overwrite?: boolean
}

/**
 * One planned key: `added` when missing, `present` when already equal, `kept` when it differs, and
 * `replaced` when it differed and the default overwrites it (see {@link Default.overwrite}).
 */
export interface Entry {
  readonly path: string
  readonly status: "added" | "present" | "kept" | "replaced"
  /** The value now in the file (the existing one for `present` and `kept`). */
  readonly value: unknown
  readonly wanted: unknown
  /** The value a `replaced` entry took the place of. */
  readonly previous?: unknown
}

const place = (
  node: JsonObject,
  path: readonly [string, ...Array<string>],
  depth: number,
  wanted: unknown,
  overwrite: boolean,
): readonly [JsonObject, Entry] => {
  const key = path[depth] as string
  const reported = path.slice(0, depth + 1).join(".")
  const current = node[key]
  if (depth === path.length - 1) {
    if (current === undefined) {
      return [
        { ...node, [key]: wanted },
        { path: reported, status: "added", value: wanted, wanted },
      ]
    }
    if (Equal.equals(current, wanted))
      return [node, { path: reported, status: "present", value: current, wanted }]
    if (overwrite)
      return [
        { ...node, [key]: wanted },
        { path: reported, status: "replaced", value: wanted, wanted, previous: current },
      ]
    return [node, { path: reported, status: "kept", value: current, wanted }]
  }
  // A scalar or array where an object is needed is the user's choice; leave it alone.
  if (current !== undefined && !isJsonObject(current)) {
    return [node, { path: reported, status: "kept", value: current, wanted }]
  }
  const [child, entry] = place(current ?? {}, path, depth + 1, wanted, overwrite)
  return [child === current ? node : { ...node, [key]: child }, entry]
}

/**
 * Adds each default that is missing and leaves every existing value as it is, except that a default
 * with `overwrite` replaces a different value. Returns the merged object, which is the input itself
 * when nothing changed, and one entry per distinct key path.
 */
export const applyDefaults = (
  existing: JsonObject,
  defaults: ReadonlyArray<Default>,
): { readonly merged: JsonObject; readonly entries: ReadonlyArray<Entry> } => {
  let merged = existing
  const entries = new Map<string, Entry>()
  for (const { path, value, overwrite } of defaults) {
    const [next, entry] = place(merged, path, 0, value, overwrite === true)
    merged = next
    if (!entries.has(entry.path)) entries.set(entry.path, entry)
  }
  return { merged, entries: [...entries.values()] }
}
