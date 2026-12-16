import { Data } from "effect"

/** Why the single write check refused a request; each has its own HTTP status. */
export type WriteRefusal = "cross-origin" | "auth-not-configured" | "signed-out" | "not-maintainer"

/** A write was refused by the one write check (`guard.ts`). */
export class WriteRefused extends Data.TaggedError("WriteRefused")<{
  readonly reason: WriteRefusal
  readonly status: 401 | 403
  readonly detail: string
}> {}

/** A request body, path or query did not match the schema the route decodes it with. */
export class BadRequest extends Data.TaggedError("BadRequest")<{ readonly detail: string }> {}

/** The record a write names does not exist. */
export class NotFound extends Data.TaggedError("NotFound")<{ readonly detail: string }> {}

/** The database or an auth call failed in a way the caller cannot fix. */
export class ServerFailure extends Data.TaggedError("ServerFailure")<{
  readonly detail: string
  readonly cause?: unknown
}> {}
