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

/** A credential publish needs is not set; nothing was sent to Cloudflare. */
export class CredentialMissing extends Data.TaggedError("CredentialMissing")<{
  /** The environment variable (or flag) that is missing. */
  readonly name: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.name} is not set, so nothing was published or changed`
  }
}

/** Cloudflare refused a credential: the token is invalid, expired or lacks a permission. */
export class CredentialRejected extends Data.TaggedError("CredentialRejected")<{
  /** The environment variable that holds the refused credential. */
  readonly name: string
  /** What Cloudflare said, with the credential itself removed. */
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.name} was rejected by Cloudflare: ${this.detail}`
  }
}

/** A Cloudflare request failed for a reason other than a refused credential. */
export class CloudflareFailed extends Data.TaggedError("CloudflareFailed")<{
  /** What publish was doing, for example `upload object pages/r1/a.html`. */
  readonly operation: string
  /** The HTTP status, or 0 when no response came. */
  readonly status: number
  /** What Cloudflare said, with the credential removed. */
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Cloudflare failed to ${this.operation} (HTTP ${this.status}): ${this.detail}`
  }
}

/** Publish could not start: nothing to publish, a damaged round file or the Worker did not bundle. */
export class PublishFailed extends Data.TaggedError("PublishFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The export of a run or round into the repository could not be completed. */
export class ExportFailed extends Data.TaggedError("ExportFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}
