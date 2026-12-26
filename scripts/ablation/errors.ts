import { Data } from "effect"

/** The command line is wrong: a missing or unknown flag, or a value that does not fit. */
export class AblationUsage extends Data.TaggedError("AblationUsage")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A file or folder could not be read, written, copied or removed. */
export class AblationFile extends Data.TaggedError("AblationFile")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** An arm could not be built: the ref names no commit, it commits no plugin, or the plugin is odd. */
export class ArmFailed extends Data.TaggedError("ArmFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A registration, key, score file or eval result does not decode; `detail` says which field. */
export class RecordInvalid extends Data.TaggedError("RecordInvalid")<{
  readonly path: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.detail}`
  }
}

/** The registration does not hold: each problem names what differs and what to do. */
export class VerifyFailed extends Data.TaggedError("VerifyFailed")<{
  readonly problems: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `the registration does not hold:\n${this.problems.map((problem) => `- ${problem}`).join("\n")}`
  }
}

/** The sealed arm key was asked for before the scores exist, or it is not the registered one. */
export class KeyRefused extends Data.TaggedError("KeyRefused")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The eval tool stopped or its result could not be used; finished arms are not kept as results. */
export class RunFailed extends Data.TaggedError("RunFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}
