import { Data } from "effect"

/** The command line is wrong: a missing or unknown flag, or a value that does not fit. */
export class HistoryUsage extends Data.TaggedError("HistoryUsage")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A source could not be read: `git` or `gh` failed, or its answer did not decode. */
export class SourceFailed extends Data.TaggedError("SourceFailed")<{
  /** What was being read, for example `gh api repos/o/r/pulls` or `git ls-tree`. */
  readonly source: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

/** A baseline file does not decode, or breaks a rule its schema cannot state. */
export class BaselineInvalid extends Data.TaggedError("BaselineInvalid")<{
  readonly path: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.detail}`
  }
}

/** A file could not be read, written or listed. */
export class HistoryFile extends Data.TaggedError("HistoryFile")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A baseline of this date exists, and a finished baseline is never rewritten. */
export class BaselineExists extends Data.TaggedError("BaselineExists")<{
  readonly path: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path} exists: a committed baseline is never rewritten, so collect on another day or remove the file first`
  }
}
