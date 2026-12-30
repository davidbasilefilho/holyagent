import { lstat, readdir, readFile, rm } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import { writeFileAtomic } from "../setup/atomic-file.ts"
import { CorruptRecord, StateIo } from "./errors.ts"

/** Runs a file operation, reporting a failure as StateIo for the path. */
export const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new StateIo({ path, cause }) })

/** True when the cause is a system error with the given code. */
export const hasCode = (cause: unknown, code: string): boolean =>
  typeof cause === "object" && cause !== null && "code" in cause && cause.code === code

/** Reads a file as text; a missing file reads as undefined. */
export const readText = (path: string) =>
  io(path, () => readFile(path, "utf8")).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(undefined),
    ),
  )

const strict = { onExcessProperty: "error" } as const

/**
 * Reads and strictly decodes a JSON file. A missing file reads as undefined. A file that is not
 * valid JSON for the schema is reported as CorruptRecord with its path, so the user is pointed at
 * the file and not at the command.
 */
export const readJson = <S extends Schema.Decoder<unknown>>(schema: S, path: string) =>
  readText(path).pipe(
    Effect.flatMap((text) =>
      text === undefined
        ? Effect.succeed(undefined)
        : Schema.decodeUnknownEffect(
            Schema.fromJsonString(schema),
            strict,
          )(text).pipe(
            Effect.mapError((error) => new CorruptRecord({ path, reason: error.message })),
          ),
    ),
  )

/**
 * Encodes a value as the text of its file: two-space indent, a trailing newline and keys in the
 * schema's field order, so the same record is always the same bytes.
 */
export const encodeJson = <S extends Schema.Codec<unknown, unknown, never, never>>(
  schema: S,
  value: S["Type"],
) =>
  Schema.encodeEffect(schema)(value).pipe(
    Effect.map((encoded) => `${JSON.stringify(encoded, null, 2)}\n`),
  )

/**
 * Writes a state file whole (see {@link writeFileAtomic}), reporting a failure as StateIo for the
 * path. The readers of the state skip `.tmp` files, so one that a killed process left is ignored.
 */
export const commitFile = (path: string, content: string) =>
  writeFileAtomic(path, content, { suffix: ".tmp" }).pipe(
    Effect.mapError(({ cause }) => new StateIo({ path, cause })),
  )

/** A file ready to be written: its path and its encoded text. */
export interface File {
  readonly path: string
  readonly content: string
}

/** Whether something is at `path`, a broken link included. */
export const exists = (path: string) =>
  io(path, () => lstat(path)).pipe(
    Effect.as(true),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(false),
    ),
  )

/** The files of `folder` whose name matches, read by {@link readJson}; none when there is no folder. */
export const readJsonFiles = <S extends Schema.Decoder<unknown>>(
  schema: S,
  folder: string,
  name: RegExp,
) =>
  Effect.gen(function* () {
    const names = yield* io(folder, () => readdir(folder)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([]),
      ),
    )
    const read = yield* Effect.forEach(
      names.filter((entry) => name.test(entry)),
      (entry) => readJson(schema, join(folder, entry)),
    )
    return read.filter((value) => value !== undefined)
  })

/** Removes a file; false when there is none. */
export const removeFile = (path: string) =>
  io(path, () => rm(path)).pipe(
    Effect.as(true),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(false),
    ),
  )
