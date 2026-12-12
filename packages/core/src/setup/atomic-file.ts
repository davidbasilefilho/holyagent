import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

import { Data, Effect } from "effect"

/** A file could not be written whole. */
export class AtomicWriteFailed extends Data.TaggedError("AtomicWriteFailed")<{
  readonly path: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `cannot write ${this.path}: ${this.detail}`
  }
}

/**
 * Writes `text` to `file` whole: under a temporary name beside it, then put in place in one step,
 * so a process that reads the file meanwhile sees the old one or the new one, never half of one.
 * The folder is made when missing. The temporary file is removed whatever happens, so a write that
 * fails (a directory where the file should be, a full disk) leaves nothing behind.
 */
export const writeFileAtomic = (
  file: string,
  text: string,
): Effect.Effect<void, AtomicWriteFailed> => {
  const temporary = `${file}.${process.pid}.${crypto.randomUUID().slice(0, 8)}`
  const step = (run: () => void) =>
    Effect.try({
      try: run,
      catch: (cause) =>
        new AtomicWriteFailed({
          path: file,
          detail: cause instanceof Error ? cause.message : String(cause),
        }),
    })
  return step(() => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(temporary, text)
  }).pipe(
    Effect.andThen(step(() => renameSync(temporary, file))),
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
  )
}
