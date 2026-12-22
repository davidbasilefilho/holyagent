import { Data } from "effect"

/** The command line is wrong: a missing or unknown flag, or a value that does not fit. */
export class BenchmarkUsage extends Data.TaggedError("BenchmarkUsage")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A file or folder of a round could not be read, written or removed. */
export class BenchmarkFile extends Data.TaggedError("BenchmarkFile")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`
  }
}

/** A manifest or capture report does not decode; `detail` says which field is wrong. */
export class RecordInvalid extends Data.TaggedError("RecordInvalid")<{
  readonly path: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path}: ${this.detail}`
  }
}

/** A finished run already has this record; finished runs are never rewritten. */
export class RecordExists extends Data.TaggedError("RecordExists")<{ readonly path: string }> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path} exists: a finished run is never rewritten`
  }
}

/** An input of a round could not be prepared: the starter, the HolyAgent commit or the skill. */
export class AssetFailed extends Data.TaggedError("AssetFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The harness could not be started or its session could not be read. */
export class HarnessFailed extends Data.TaggedError("HarnessFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The fresh copy of the starter could not be made or its dependencies could not be installed. */
export class WorkspaceFailed extends Data.TaggedError("WorkspaceFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** Capture could not run: no browser, or the built app could not be served. */
export class CaptureFailed extends Data.TaggedError("CaptureFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/**
 * The round folder already holds runs of another artifact type. A round holds one type, because its
 * evaluation has one category, so a run of a different type goes in a round of its own.
 */
export class RoundTypeMismatch extends Data.TaggedError("RoundTypeMismatch")<{
  readonly round: string
  /** The type the call would add runs of. */
  readonly type: string
  /** The types of the runs the round already holds. */
  readonly existing: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `round ${this.round} already holds ${this.existing.join(", ")} runs, and a round holds one type: use a new --round name for ${this.type} runs`
  }
}

/**
 * The preflight found that a round would be invalid, so the round was not started. `problems` names
 * each cause and what to change.
 */
export class PreflightFailed extends Data.TaggedError("PreflightFailed")<{
  readonly condition: string
  readonly problems: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `preflight failed for the ${this.condition} condition, so the round was not started:\n${this.problems.map((problem) => `- ${problem}`).join("\n")}\nFix this and run the same command again; --skip-preflight starts the round anyway.`
  }
}

/**
 * A vision brief set could not be read, checked or written: it does not decode, it changed after it
 * was pinned, the neutral session broke its isolation or wrote no usable briefs. `detail` says
 * which.
 */
export class BriefsFailed extends Data.TaggedError("BriefsFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/**
 * A new brief set was asked for under the name of a published one. A published set is what earlier
 * rounds were given, so it is never rewritten; a new set takes a new version.
 */
export class BriefsPublished extends Data.TaggedError("BriefsPublished")<{
  readonly version: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `the brief set ${this.version} is published and is never overwritten: write a new version (for example the next visions-v<n>) and point the types' specs at it`
  }
}

/**
 * The judge's browser tooling is missing or too old: `uv`, Python 3.11 or newer, or browser-use at
 * the range of `pypi-packages.json`. `fix` is the command that installs it.
 */
export class JudgeToolInvalid extends Data.TaggedError("JudgeToolInvalid")<{
  readonly detail: string
  readonly fix: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.detail}; install it isolated with: ${this.fix}`
  }
}

/** A file the judge report is composed from is missing or empty, so the report was not written. */
export class ReportInputMissing extends Data.TaggedError("ReportInputMissing")<{
  readonly path: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.path} is missing or empty`
  }
}

/** The judge kit could not start: a round with no sites to serve, or a browser that would not start. */
export class JudgeKitFailed extends Data.TaggedError("JudgeKitFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}
