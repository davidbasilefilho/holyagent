// Node supplies atomic replacement and Windows long-path writes, which Bun.write does not support.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

import { Data, Effect } from "effect"

/** A file could not be written whole. */
export class AtomicWriteFailed extends Data.TaggedError("AtomicWriteFailed")<{
  readonly path: string
  readonly detail: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `cannot write ${this.path}: ${this.detail}`
  }
}

/** How {@link writeFileAtomic} makes the file and the folder around it. */
export interface AtomicWriteOptions {
  /**
   * The mode of the file. The process's umask still removes bits, so this is the most the file has.
   * Left out, the file has the process's default mode.
   */
  readonly mode?: number
  /** The mode of every folder this call makes; a folder that exists keeps its own. */
  readonly folderMode?: number
  /** Ends the temporary file's name, for a folder whose readers skip such names; empty if left out. */
  readonly suffix?: string
}

/**
 * Writes `text` to `file` whole: under a temporary name beside it, then put in place in one step,
 * so a process that reads the file meanwhile sees the old one or the new one, never half of one.
 * The folder is made when missing. The temporary file is made new (it never opens a path that
 * exists, and so never follows a link there) and removed whatever happens, so a write that fails (a
 * directory where the file should be, a full disk) leaves nothing behind. The final step replaces
 * the name itself, so a symbolic link at `file` is replaced and the file it pointed to is left
 * alone.
 */
export const writeFileAtomic = (
  file: string,
  text: string | Uint8Array,
  options: AtomicWriteOptions = {},
): Effect.Effect<void, AtomicWriteFailed> => {
  const temporary = `${file}.${process.pid}.${crypto.randomUUID().slice(0, 8)}${options.suffix ?? ""}`
  const step = (run: () => void) =>
    Effect.try({
      try: run,
      catch: (cause) =>
        new AtomicWriteFailed({
          path: file,
          detail: cause instanceof Error ? cause.message : String(cause),
          cause,
        }),
    })
  return step(() => {
    mkdirSync(dirname(file), {
      recursive: true,
      ...(options.folderMode === undefined ? {} : { mode: options.folderMode }),
    })
    writeFileSync(temporary, text, {
      flag: "wx",
      ...(options.mode === undefined ? {} : { mode: options.mode }),
    })
  }).pipe(
    Effect.andThen(step(() => renameSync(temporary, file))),
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
  )
}
